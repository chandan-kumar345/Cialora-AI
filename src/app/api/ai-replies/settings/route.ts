import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute, writeAuditLog } from "@/lib/auth";
import { isAiReplySchemaReady, prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";
import {
  isBridgeConfigured,
  isQrLinkingSupported,
  serializeLinkSession,
  syncExpiredQrSessions,
} from "@/lib/whatsapp-link";

const settingsSchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(["REVIEW", "AUTO"]),
  confidenceThreshold: z.number().min(0.5).max(1),
  businessDescription: z.string().trim().max(3000),
  tone: z.enum(["FRIENDLY", "PROFESSIONAL", "CASUAL", "CONCISE"]),
  instructions: z.string().trim().max(2000),
  handoffKeywords: z.array(z.string().trim().min(1).max(50)).max(20),
  handoffMessage: z.string().trim().min(2).max(500),
  rules: z.array(z.object({
    id: z.string().trim().max(64).optional(),
    title: z.string().trim().min(2).max(100),
    terms: z.array(z.string().trim().min(1).max(100)).min(1).max(20),
    replyText: z.string().trim().min(2).max(1024),
    priority: z.number().int().min(1).max(1000),
    isActive: z.boolean(),
  })).max(50),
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
      const [settings, rules, examples, events, connection, linkSession] = await Promise.all([
        prisma.aiReplySettings.findUnique({ where: { userId: user.id } }),
        prisma.aiReplyRule.findMany({ where: { userId: user.id }, orderBy: [{ priority: "asc" }, { createdAt: "asc" }] }),
        prisma.aiReplyExample.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }),
        prisma.aiReplyEvent.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 40 }),
        prisma.integrationConnection.findFirst({
          where: { userId: user.id, provider: "WHATSAPP_CLOUD", status: "CONNECTED" },
          select: { displayName: true, providerAccountId: true, lastSyncedAt: true },
        }),
        prisma.whatsAppLinkSession.findFirst({
          where: { userId: user.id, status: { in: ["CONNECTED", "PAIRING", "QR_READY"] }, revokedAt: null },
          orderBy: { createdAt: "desc" },
        }),
      ]);

      return apiOk({
        settings: settings ? {
          enabled: settings.enabled,
          mode: settings.mode,
          confidenceThreshold: settings.confidenceThreshold,
          businessDescription: settings.businessDescription,
          tone: settings.tone,
          instructions: settings.instructions,
          handoffKeywords: parseList(settings.handoffKeywordsJson),
          handoffMessage: settings.handoffMessage,
        } : DEFAULT_SETTINGS,
        rules: rules.map((rule) => ({
          id: rule.id,
          title: rule.title,
          terms: parseList(rule.termsJson),
          replyText: rule.replyText,
          priority: rule.priority,
          isActive: rule.isActive,
        })),
        examples: examples.map((example) => ({
          id: example.id,
          customerMessage: example.customerMessage,
          approvedReply: example.approvedReply,
          isActive: example.isActive,
        })),
        events,
        connection,
        linkSession: serializeLinkSession(linkSession),
        capabilities: {
          webhookConfigured: Boolean(process.env.META_APP_SECRET?.trim() && process.env.META_WEBHOOK_VERIFY_TOKEN?.trim()),
          aiServiceConfigured: Boolean(process.env.AI_REPLY_SERVICE_URL?.trim() && process.env.AI_REPLY_SERVICE_TOKEN?.trim()),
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

    if (data.enabled) {
      const [cloudConnected, linkConnected] = await Promise.all([
        prisma.integrationConnection.findFirst({
          where: { userId: user.id, provider: "WHATSAPP_CLOUD", status: "CONNECTED", providerAccountId: { not: null } },
          select: { id: true },
        }),
        prisma.whatsAppLinkSession.findFirst({
          where: { userId: user.id, status: "CONNECTED", revokedAt: null },
          select: { id: true },
        }),
      ]);
      if (!cloudConnected && !linkConnected) {
        return apiError("Connect WhatsApp via Linked Devices QR or Meta Cloud API before enabling AI automation.", 409);
      }
      if (cloudConnected && !linkConnected && (!process.env.META_APP_SECRET?.trim() || !process.env.META_WEBHOOK_VERIFY_TOKEN?.trim())) {
        return apiError("Configure the Meta webhook before enabling Cloud API replies.", 409);
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.aiReplySettings.upsert({
        where: { userId: user.id },
        update: {
          enabled: data.enabled,
          mode: data.mode,
          confidenceThreshold: data.confidenceThreshold,
          businessDescription: data.businessDescription,
          tone: data.tone,
          instructions: data.instructions,
          handoffKeywordsJson: JSON.stringify(data.handoffKeywords),
          handoffMessage: data.handoffMessage,
        },
        create: {
          userId: user.id,
          enabled: data.enabled,
          mode: data.mode,
          confidenceThreshold: data.confidenceThreshold,
          businessDescription: data.businessDescription,
          tone: data.tone,
          instructions: data.instructions,
          handoffKeywordsJson: JSON.stringify(data.handoffKeywords),
          handoffMessage: data.handoffMessage,
        },
      });
      await tx.aiReplyRule.deleteMany({ where: { userId: user.id } });
      if (data.rules.length) {
        await tx.aiReplyRule.createMany({ data: data.rules.map((rule) => ({
          userId: user.id,
          title: rule.title,
          termsJson: JSON.stringify(rule.terms),
          replyText: rule.replyText,
          priority: rule.priority,
          isActive: rule.isActive,
        })) });
      }
      await tx.aiReplyExample.deleteMany({ where: { userId: user.id } });
      if (data.examples.length) {
        await tx.aiReplyExample.createMany({ data: data.examples.map((example) => ({
          userId: user.id,
          customerMessage: example.customerMessage,
          approvedReply: example.approvedReply,
          isActive: example.isActive,
        })) });
      }
    });

    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: data.enabled ? "AI_REPLY_AUTOMATION_UPDATED" : "AI_REPLY_AUTOMATION_DISABLED",
      entityType: "AiReplySettings",
      metadata: { mode: data.mode, ruleCount: data.rules.length, exampleCount: data.examples.length },
    });

    return apiOk({ saved: true });
  });
}
