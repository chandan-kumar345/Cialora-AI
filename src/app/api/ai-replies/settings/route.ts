import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute, writeAuditLog } from "@/lib/auth";
import {
  buildChannelLabelMap,
  channelKeyFromEventPhoneId,
  CLOUD_CHANNEL_PREFIX,
  inferChannelType,
  LINKED_CHANNEL_PREFIX,
  listUserWhatsAppChannels,
  normalizeChannelKeyParam,
  phoneIdFilterForChannelKey,
  resolveAiReplyContext,
  WORKSPACE_DEFAULT_CHANNEL_KEY,
} from "@/lib/ai-reply-channels";
import { isAiReplySchemaReady, prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";
import {
  isBridgeConfigured,
  isQrLinkingSupported,
  MAX_LINKED_DEVICES,
  serializeLinkSession,
  syncExpiredQrSessions,
} from "@/lib/whatsapp-link";

const safeMediaUrlSchema = z
  .string()
  .trim()
  .max(1_300_000, "Media file is too large (keep images under 700 KB and voice notes under 850 KB).")
  .refine(
    (val) =>
      val === "" ||
      /^https:\/\/[^\s]+$/i.test(val) ||
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val) ||
      /^data:audio\/(ogg|webm|mp4|mpeg|wav|x-m4a|mp3)(?:;\s*codecs=[A-Za-z0-9.,_-]+)?;base64,[A-Za-z0-9+/=]+$/i.test(val),
    {
      message: "Media must be an HTTPS URL, image upload (PNG/JPG/WebP/GIF), or voice/audio recording.",
    }
  )
  .optional()
  .nullable();

const ruleItemSchema = z
  .object({
    id: z.string().trim().max(64).optional(),
    title: z.string().trim().min(2).max(100),
    terms: z.array(z.string().trim().min(1).max(100)).min(1).max(20),
    replyText: z.string().trim().max(1024).optional().default(""),
    mediaType: z.enum(["NONE", "IMAGE", "LOCATION", "VOICE"]).optional().default("NONE"),
    mediaUrl: safeMediaUrlSchema,
    mediaMimeType: z.string().trim().max(80).optional().nullable(),
    locationLat: z.number().min(-90).max(90).optional().nullable(),
    locationLng: z.number().min(-180).max(180).optional().nullable(),
    locationName: z.string().trim().max(120).optional().nullable(),
    locationAddress: z.string().trim().max(240).optional().nullable(),
    priority: z.number().int().min(1).max(1000),
    isActive: z.boolean(),
  })
  .superRefine((rule, ctx) => {
    if (rule.mediaType === "NONE" && rule.replyText.trim().length < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["replyText"],
        message: "Text FAQ rules require a reply message.",
      });
    }
    if ((rule.mediaType === "IMAGE" || rule.mediaType === "VOICE") && !rule.mediaUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["mediaUrl"],
        message:
          rule.mediaType === "IMAGE"
            ? "Attach an image or paste an HTTPS image URL."
            : "Record or upload a voice note.",
      });
    }
    if (
      rule.mediaType === "LOCATION" &&
      (typeof rule.locationLat !== "number" || typeof rule.locationLng !== "number")
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["locationLat"],
        message: "Location rules require valid latitude and longitude coordinates.",
      });
    }
  });

const settingsSchema = z.object({
  channelKey: z.string().trim().max(120).optional(),
  useWorkspaceDefault: z.boolean().optional(),
  enabled: z.boolean(),
  mode: z.enum(["REVIEW", "AUTO"]),
  confidenceThreshold: z.number().min(0.5).max(1),
  businessDescription: z.string().trim().max(3000),
  tone: z.enum(["FRIENDLY", "PROFESSIONAL", "CASUAL", "CONCISE"]),
  instructions: z.string().trim().max(2000),
  handoffKeywords: z.array(z.string().trim().min(1).max(50)).max(20),
  handoffMessage: z.string().trim().min(2).max(500),
  rules: z.array(ruleItemSchema).max(50),
  examples: z.array(z.object({
    id: z.string().trim().max(64).optional(),
    customerMessage: z.string().trim().min(2).max(1000),
    approvedReply: z.string().trim().min(2).max(1024),
    isActive: z.boolean(),
  })).max(30),
});

const DEFAULT_SETTINGS = {
  enabled: false,
  mode: "REVIEW",
  confidenceThreshold: 0.78,
  businessDescription: "",
  tone: "FRIENDLY",
  instructions: "",
  handoffKeywords: ["human", "agent", "complaint", "refund"],
  handoffMessage: "I’m bringing a team member into this conversation.",
};

function parseList(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function prismaCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object" || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}

function serializeRule(rule: {
  id: string;
  channelKey: string | null;
  title: string;
  termsJson: string;
  replyText: string;
  mediaType: string;
  mediaUrl: string | null;
  mediaMimeType: string | null;
  locationLat: number | null;
  locationLng: number | null;
  locationName: string | null;
  locationAddress: string | null;
  priority: number;
  isActive: boolean;
}) {
  return {
    id: rule.id,
    channelKey: rule.channelKey ?? null,
    title: rule.title,
    terms: parseList(rule.termsJson),
    replyText: rule.replyText,
    mediaType: (rule.mediaType || "NONE") as "NONE" | "IMAGE" | "LOCATION" | "VOICE",
    mediaUrl: rule.mediaUrl ?? null,
    mediaMimeType: rule.mediaMimeType ?? null,
    locationLat: rule.locationLat ?? null,
    locationLng: rule.locationLng ?? null,
    locationName: rule.locationName ?? null,
    locationAddress: rule.locationAddress ?? null,
    priority: rule.priority,
    isActive: rule.isActive,
  };
}

function serializeExample(example: {
  id: string;
  channelKey: string | null;
  customerMessage: string;
  approvedReply: string;
  isActive: boolean;
}) {
  return {
    id: example.id,
    channelKey: example.channelKey ?? null,
    customerMessage: example.customerMessage,
    approvedReply: example.approvedReply,
    isActive: example.isActive,
  };
}

function serializeSettingsObject(settings: {
  enabled: boolean;
  mode: string;
  confidenceThreshold: number;
  businessDescription: string;
  tone: string;
  instructions: string;
  handoffKeywordsJson: string;
  handoffMessage: string;
}) {
  return {
    enabled: settings.enabled,
    mode: settings.mode,
    confidenceThreshold: settings.confidenceThreshold,
    businessDescription: settings.businessDescription,
    tone: settings.tone,
    instructions: settings.instructions,
    handoffKeywords: parseList(settings.handoffKeywordsJson),
    handoffMessage: settings.handoffMessage,
  };
}

function fallbackEventChannelLabel(phoneNumberId: string): string {
  if (phoneNumberId === "LINKED_DEVICES") return "QR · Legacy Linked";
  if (phoneNumberId.startsWith(LINKED_CHANNEL_PREFIX)) return "QR · Disconnected";
  return `Cloud · ${phoneNumberId}`;
}

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!isAiReplySchemaReady()) {
      return apiError(
        "AI reply models are not loaded in the running server yet. Stop and restart `npm run dev` (after running `npx prisma db push && npx prisma generate`).",
        503
      );
    }

    try {
      await syncExpiredQrSessions(user.id);
      const selectedChannelKey = normalizeChannelKeyParam(
        request.nextUrl.searchParams.get("channelKey")
      );
      const isSpecific = selectedChannelKey !== WORKSPACE_DEFAULT_CHANNEL_KEY;
      const phoneFilter = phoneIdFilterForChannelKey(selectedChannelKey);

      const [
        channels,
        resolved,
        workspaceDefaultRow,
        scopedRules,
        sharedRules,
        scopedExamples,
        sharedExamples,
        events,
        connection,
        linkSessions,
      ] = await Promise.all([
        listUserWhatsAppChannels(user.id),
        resolveAiReplyContext(user.id, selectedChannelKey),
        prisma.aiReplySettings.findUnique({ where: { userId: user.id } }),
        prisma.aiReplyRule.findMany({
          where: {
            userId: user.id,
            channelKey: isSpecific ? selectedChannelKey : null,
          },
          orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
        }),
        isSpecific
          ? prisma.aiReplyRule.findMany({
              where: { userId: user.id, channelKey: null },
              orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
            })
          : Promise.resolve([]),
        prisma.aiReplyExample.findMany({
          where: {
            userId: user.id,
            channelKey: isSpecific ? selectedChannelKey : null,
          },
          orderBy: { createdAt: "desc" },
        }),
        isSpecific
          ? prisma.aiReplyExample.findMany({
              where: { userId: user.id, channelKey: null },
              orderBy: { createdAt: "desc" },
            })
          : Promise.resolve([]),
        prisma.aiReplyEvent.findMany({
          where: {
            userId: user.id,
            ...(phoneFilter ? { phoneNumberId: phoneFilter } : {}),
          },
          orderBy: { createdAt: "desc" },
          take: 40,
        }),
        prisma.integrationConnection.findFirst({
          where: { userId: user.id, provider: "WHATSAPP_CLOUD", status: "CONNECTED" },
          select: { displayName: true, providerAccountId: true, lastSyncedAt: true },
        }),
        prisma.whatsAppLinkSession.findMany({
          where: { userId: user.id, status: { in: ["CONNECTED", "PAIRING", "QR_READY"] }, revokedAt: null },
          orderBy: [{ connectedAt: "desc" }, { createdAt: "desc" }],
        }),
      ]);

      const serializedSessions = linkSessions.map((s) => serializeLinkSession(s)).filter(Boolean);
      const labelMap = buildChannelLabelMap(channels);

      const enrichedEvents = events.map((ev) => {
        const ck = channelKeyFromEventPhoneId(ev.phoneNumberId);
        return {
          ...ev,
          channelKey: ck,
          channelLabel: labelMap.get(ck) ?? fallbackEventChannelLabel(ev.phoneNumberId),
        };
      });

      return apiOk({
        selectedChannelKey,
        useWorkspaceDefault: isSpecific ? resolved.useWorkspaceDefault : true,
        channels,
        settings: serializeSettingsObject(resolved.settings),
        workspaceDefaultSettings: workspaceDefaultRow
          ? serializeSettingsObject(workspaceDefaultRow)
          : DEFAULT_SETTINGS,
        rules: scopedRules.map(serializeRule),
        sharedRules: sharedRules.map(serializeRule),
        examples: scopedExamples.map(serializeExample),
        sharedExamples: sharedExamples.map(serializeExample),
        events: enrichedEvents,
        connection,
        linkSession: serializedSessions[0] ?? null,
        linkSessions: serializedSessions,
        maxLinkedDevices: MAX_LINKED_DEVICES,
        capabilities: {
          webhookConfigured: Boolean(process.env.META_APP_SECRET?.trim() && process.env.META_WEBHOOK_VERIFY_TOKEN?.trim()),
          aiServiceConfigured: Boolean(
            process.env.GEMINI_API_KEY?.trim() ||
              (process.env.AI_REPLY_SERVICE_URL?.trim() && process.env.AI_REPLY_SERVICE_TOKEN?.trim())
          ),
          directGeminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          bridgeConfigured: isBridgeConfigured(),
          qrSupported: isQrLinkingSupported(),
        },
      });
    } catch (error) {
      const code = prismaCode(error);
      if (code === "P2021" || code === "P2022") {
        return apiError(
          "AI reply database tables are missing from the database selected by DATABASE_URL. Apply the Prisma schema to that database, then restart the app.",
          503
        );
      }
      if (error instanceof Error && error.name.includes("Initialization")) {
        return apiError(
          "The database selected by DATABASE_URL is unavailable. Check the connection string and restart the app.",
          503
        );
      }
      console.error("[AI_REPLY_SETTINGS_GET]", error);
      return apiError(
        "AI reply settings could not be loaded. Check the server log entry [AI_REPLY_SETTINGS_GET] for details.",
        500
      );
    }
  });
}

export async function PUT(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!isAiReplySchemaReady()) {
      return apiError(
        "AI reply models are not loaded in the running server yet. Stop and restart `npm run dev`.",
        503
      );
    }
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return apiError("Expected JSON.", 415);
    }
    const data = settingsSchema.parse(await request.json());

    const rawChannelKey = data.channelKey?.trim() || WORKSPACE_DEFAULT_CHANNEL_KEY;
    const targetChannelKey = normalizeChannelKeyParam(rawChannelKey);
    if (
      rawChannelKey !== WORKSPACE_DEFAULT_CHANNEL_KEY &&
      targetChannelKey === WORKSPACE_DEFAULT_CHANNEL_KEY
    ) {
      return apiError("Invalid WhatsApp channel key.", 400);
    }
    const isSpecific = targetChannelKey !== WORKSPACE_DEFAULT_CHANNEL_KEY;
    const useWorkspaceDefault = isSpecific ? Boolean(data.useWorkspaceDefault) : true;

    if (isSpecific) {
      const isCloud = targetChannelKey.startsWith(CLOUD_CHANNEL_PREFIX);
      const isQr = targetChannelKey.startsWith(LINKED_CHANNEL_PREFIX);

      let ownedConnected = false;
      let ownedAny = false;

      if (isCloud) {
        const phoneId = targetChannelKey.slice(CLOUD_CHANNEL_PREFIX.length).trim();
        if (!phoneId) return apiError("Invalid Cloud API phone number ID.", 400);
        const [acc, legacy, existingCfg] = await Promise.all([
          prisma.whatsAppCloudAccount.findFirst({
            where: { userId: user.id, phoneNumberId: phoneId },
            select: { status: true },
          }),
          prisma.integrationConnection.findFirst({
            where: { userId: user.id, provider: "WHATSAPP_CLOUD", providerAccountId: phoneId },
            select: { status: true },
          }),
          prisma.aiReplyChannelConfig.findUnique({
            where: { userId_channelKey: { userId: user.id, channelKey: targetChannelKey } },
            select: { id: true },
          }),
        ]);
        ownedConnected = acc?.status === "CONNECTED" || legacy?.status === "CONNECTED";
        ownedAny = Boolean(acc || legacy || existingCfg);
        if (
          !useWorkspaceDefault &&
          data.enabled &&
          ownedConnected &&
          (!process.env.META_APP_SECRET?.trim() || !process.env.META_WEBHOOK_VERIFY_TOKEN?.trim())
        ) {
          return apiError("Configure the Meta webhook before enabling Cloud API replies for this number.", 409);
        }
      } else if (isQr) {
        const sessionId = targetChannelKey.slice(LINKED_CHANNEL_PREFIX.length).trim();
        if (!sessionId) return apiError("Invalid Linked Device session ID.", 400);
        const [sess, existingCfg] = await Promise.all([
          prisma.whatsAppLinkSession.findFirst({
            where: { userId: user.id, id: sessionId },
            select: { status: true, revokedAt: true },
          }),
          prisma.aiReplyChannelConfig.findUnique({
            where: { userId_channelKey: { userId: user.id, channelKey: targetChannelKey } },
            select: { id: true },
          }),
        ]);
        ownedConnected = Boolean(sess && sess.status === "CONNECTED" && !sess.revokedAt);
        ownedAny = Boolean(sess || existingCfg);
      } else {
        // Legacy aggregate "LINKED_DEVICES" key
        const sess = await prisma.whatsAppLinkSession.findFirst({
          where: { userId: user.id, status: "CONNECTED", revokedAt: null },
          select: { id: true },
        });
        ownedConnected = Boolean(sess);
        ownedAny = ownedConnected;
      }

      if (!ownedAny) {
        return apiError("Selected WhatsApp number was not found in this workspace.", 404);
      }
      if (!useWorkspaceDefault && data.enabled && !ownedConnected) {
        return apiError("Reconnect this WhatsApp number before enabling AI replies on it.", 409);
      }
    } else if (data.enabled) {
      const [cloudAccountConnected, cloudConnected, linkConnected] = await Promise.all([
        prisma.whatsAppCloudAccount.findFirst({
          where: { userId: user.id, status: "CONNECTED" },
          select: { id: true },
        }),
        prisma.integrationConnection.findFirst({
          where: { userId: user.id, provider: "WHATSAPP_CLOUD", status: "CONNECTED", providerAccountId: { not: null } },
          select: { id: true },
        }),
        prisma.whatsAppLinkSession.findFirst({
          where: { userId: user.id, status: "CONNECTED", revokedAt: null },
          select: { id: true },
        }),
      ]);
      const hasCloud = Boolean(cloudAccountConnected || cloudConnected);
      if (!hasCloud && !linkConnected) {
        return apiError("Connect WhatsApp via Linked Devices QR or Meta Cloud API before enabling AI automation.", 409);
      }
      if (hasCloud && !linkConnected && (!process.env.META_APP_SECRET?.trim() || !process.env.META_WEBHOOK_VERIFY_TOKEN?.trim())) {
        return apiError("Configure the Meta webhook before enabling Cloud API replies.", 409);
      }
    }

    const scopeChannelKey = isSpecific ? targetChannelKey : null;
    const baseFields = {
      enabled: data.enabled,
      mode: data.mode,
      confidenceThreshold: data.confidenceThreshold,
      businessDescription: data.businessDescription,
      tone: data.tone,
      instructions: data.instructions,
      handoffKeywordsJson: JSON.stringify(data.handoffKeywords),
      handoffMessage: data.handoffMessage,
    };

    await prisma.$transaction(async (tx) => {
      if (isSpecific) {
        await tx.aiReplyChannelConfig.upsert({
          where: {
            userId_channelKey: { userId: user.id, channelKey: targetChannelKey },
          },
          update: {
            channelType: inferChannelType(targetChannelKey),
            useWorkspaceDefault,
            ...baseFields,
          },
          create: {
            userId: user.id,
            channelKey: targetChannelKey,
            channelType: inferChannelType(targetChannelKey),
            useWorkspaceDefault,
            ...baseFields,
          },
        });
      } else {
        await tx.aiReplySettings.upsert({
          where: { userId: user.id },
          update: baseFields,
          create: {
            userId: user.id,
            ...baseFields,
          },
        });
      }

      // Replace only the rules/examples belonging to the selected scope so other
      // connected WhatsApp numbers and shared global rules are never wiped.
      await tx.aiReplyRule.deleteMany({
        where: { userId: user.id, channelKey: scopeChannelKey },
      });
      if (data.rules.length) {
        await tx.aiReplyRule.createMany({
          data: data.rules.map((rule) => ({
            userId: user.id,
            channelKey: scopeChannelKey,
            title: rule.title,
            termsJson: JSON.stringify(rule.terms),
            replyText: rule.replyText || "",
            mediaType: rule.mediaType || "NONE",
            mediaUrl: rule.mediaUrl || null,
            mediaMimeType: rule.mediaMimeType || null,
            locationLat: rule.mediaType === "LOCATION" ? rule.locationLat ?? null : null,
            locationLng: rule.mediaType === "LOCATION" ? rule.locationLng ?? null : null,
            locationName: rule.mediaType === "LOCATION" ? rule.locationName || null : null,
            locationAddress: rule.mediaType === "LOCATION" ? rule.locationAddress || null : null,
            priority: rule.priority,
            isActive: rule.isActive,
          })),
        });
      }

      await tx.aiReplyExample.deleteMany({
        where: { userId: user.id, channelKey: scopeChannelKey },
      });
      if (data.examples.length) {
        await tx.aiReplyExample.createMany({
          data: data.examples.map((example) => ({
            userId: user.id,
            channelKey: scopeChannelKey,
            customerMessage: example.customerMessage,
            approvedReply: example.approvedReply,
            isActive: example.isActive,
          })),
        });
      }
    });

    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: data.enabled ? "AI_REPLY_AUTOMATION_UPDATED" : "AI_REPLY_AUTOMATION_DISABLED",
      entityType: isSpecific ? "AiReplyChannelConfig" : "AiReplySettings",
      metadata: {
        channelKey: targetChannelKey,
        useWorkspaceDefault,
        mode: data.mode,
        ruleCount: data.rules.length,
        exampleCount: data.examples.length,
      },
    });

    return apiOk({
      saved: true,
      channelKey: targetChannelKey,
      useWorkspaceDefault,
    });
  });
}
