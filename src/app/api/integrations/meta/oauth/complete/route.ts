import { NextRequest } from "next/server";
import { z } from "zod";
import {
  extractRequestMeta,
  withProtectedRoute,
  writeAuditLog,
} from "@/lib/auth";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import {
  readMetaGraphError,
  type MetaDiscoveredAdAccount,
  type MetaDiscoveredPage,
  type MetaDiscoveredWhatsAppNumber,
} from "@/lib/meta-oauth";
import { apiError, apiOk } from "@/lib/security";
import { upsertWhatsAppCloudAccount } from "@/lib/whatsapp-cloud-accounts";

export const runtime = "nodejs";

const completeSchema = z.object({
  sessionId: z.string().trim().min(4).max(80),
  facebookPageId: z.string().trim().min(1).max(64).optional().nullable(),
  instagramPageId: z.string().trim().min(1).max(64).optional().nullable(),
  metaAdAccountId: z.string().trim().min(1).max(64).optional().nullable(),
  whatsappPhoneNumberId: z.string().trim().min(1).max(64).optional().nullable(),
  whatsappPhoneNumberIds: z.array(z.string().trim().min(1).max(64)).max(25).optional(),
});

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = completeSchema.parse(await request.json());
    const selectedWaIds = Array.from(
      new Set([
        ...(body.whatsappPhoneNumberIds ?? []),
        ...(body.whatsappPhoneNumberId ? [body.whatsappPhoneNumberId] : []),
      ])
    );

    if (
      !body.facebookPageId &&
      !body.instagramPageId &&
      !body.metaAdAccountId &&
      selectedWaIds.length === 0
    ) {
      return apiError(
        "Select at least one Facebook Page, Instagram Business account, Meta Ad Account, or WhatsApp number.",
        400
      );
    }

    const session = await prisma.metaOAuthSession.findFirst({
      where: {
        id: body.sessionId,
        userId: user.id,
        expiresAt: { gt: new Date() },
      },
    });
    if (!session) {
      return apiError(
        "Your Meta login session expired. Click Continue with Facebook again.",
        410
      );
    }

    let pages: MetaDiscoveredPage[] = [];
    let adAccounts: MetaDiscoveredAdAccount[] = [];
    let whatsappNumbers: MetaDiscoveredWhatsAppNumber[] = [];
    try {
      const parsed = JSON.parse(decryptSecret(session.encryptedPayload)) as {
        pages?: MetaDiscoveredPage[];
        adAccounts?: MetaDiscoveredAdAccount[];
        whatsappNumbers?: MetaDiscoveredWhatsAppNumber[];
      };
      pages = Array.isArray(parsed.pages) ? parsed.pages : [];
      adAccounts = Array.isArray(parsed.adAccounts) ? parsed.adAccounts : [];
      whatsappNumbers = Array.isArray(parsed.whatsappNumbers)
        ? parsed.whatsappNumbers
        : [];
    } catch {
      await prisma.metaOAuthSession.deleteMany({ where: { id: session.id } });
      return apiError("Invalid Meta OAuth session. Please sign in again.", 400);
    }

    const now = new Date();
    const meta = extractRequestMeta(request);
    const connectedProviders: string[] = [];

    if (body.facebookPageId) {
      const fbPage = pages.find((p) => p.id === body.facebookPageId);
      if (!fbPage) {
        return apiError("Selected Facebook Page was not returned by Meta.", 400);
      }

      const claimedByOther = await prisma.integrationConnection.findFirst({
        where: {
          provider: "FACEBOOK",
          providerAccountId: fbPage.id,
          NOT: { userId: user.id },
        },
        select: { id: true },
      });
      if (claimedByOther) {
        return apiError(
          "This Facebook Page is already connected to another workspace.",
          409
        );
      }

      await prisma.integrationConnection.upsert({
        where: {
          userId_provider: { userId: user.id, provider: "FACEBOOK" },
        },
        update: {
          providerAccountId: fbPage.id,
          displayName: fbPage.name,
          status: "CONNECTED",
          encryptedConfig: encryptSecret(
            JSON.stringify({
              apiKey: fbPage.accessToken,
              accountId: fbPage.id,
              source: "META_OAUTH",
            })
          ),
          configPreview: maskSecret(fbPage.accessToken),
          lastSyncedAt: now,
        },
        create: {
          userId: user.id,
          provider: "FACEBOOK",
          providerAccountId: fbPage.id,
          displayName: fbPage.name,
          status: "CONNECTED",
          encryptedConfig: encryptSecret(
            JSON.stringify({
              apiKey: fbPage.accessToken,
              accountId: fbPage.id,
              source: "META_OAUTH",
            })
          ),
          configPreview: maskSecret(fbPage.accessToken),
          lastSyncedAt: now,
        },
      });
      connectedProviders.push("FACEBOOK");
    }

    if (body.instagramPageId) {
      const igOwnerPage = pages.find(
        (p) => p.id === body.instagramPageId && p.instagram?.id
      );
      if (!igOwnerPage || !igOwnerPage.instagram) {
        return apiError(
          "Selected Instagram Business account is not linked to that Facebook Page.",
          400
        );
      }
      const ig = igOwnerPage.instagram;

      const claimedByOther = await prisma.integrationConnection.findFirst({
        where: {
          provider: "INSTAGRAM",
          providerAccountId: ig.id,
          NOT: { userId: user.id },
        },
        select: { id: true },
      });
      if (claimedByOther) {
        return apiError(
          "This Instagram account is already connected to another workspace.",
          409
        );
      }

      const displayName = ig.username
        ? `@${ig.username.replace(/^@/, "")}`
        : ig.name || `IG ${ig.id}`;

      await prisma.integrationConnection.upsert({
        where: {
          userId_provider: { userId: user.id, provider: "INSTAGRAM" },
        },
        update: {
          providerAccountId: ig.id,
          displayName,
          status: "CONNECTED",
          encryptedConfig: encryptSecret(
            JSON.stringify({
              apiKey: igOwnerPage.accessToken,
              accountId: ig.id,
              pageId: igOwnerPage.id,
              source: "META_OAUTH",
            })
          ),
          configPreview: maskSecret(igOwnerPage.accessToken),
          lastSyncedAt: now,
        },
        create: {
          userId: user.id,
          provider: "INSTAGRAM",
          providerAccountId: ig.id,
          displayName,
          status: "CONNECTED",
          encryptedConfig: encryptSecret(
            JSON.stringify({
              apiKey: igOwnerPage.accessToken,
              accountId: ig.id,
              pageId: igOwnerPage.id,
              source: "META_OAUTH",
            })
          ),
          configPreview: maskSecret(igOwnerPage.accessToken),
          lastSyncedAt: now,
        },
      });
      connectedProviders.push("INSTAGRAM");
    }

    if (body.metaAdAccountId) {
      const adAcc = adAccounts.find(
        (a) =>
          a.id === body.metaAdAccountId ||
          a.accountId === body.metaAdAccountId
      );
      if (!adAcc) {
        return apiError(
          "Selected Meta Ad Account was not returned by Meta.",
          400
        );
      }

      const claimedByOther = await prisma.integrationConnection.findFirst({
        where: {
          provider: "META_MARKETING",
          providerAccountId: adAcc.id,
          NOT: { userId: user.id },
        },
        select: { id: true },
      });
      if (claimedByOther) {
        return apiError(
          "This Meta Ad Account is already connected to another workspace.",
          409
        );
      }

      const selectedIgOwner = body.instagramPageId
        ? pages.find((p) => p.id === body.instagramPageId && p.instagram?.id)
        : null;
      const existingSocial = await prisma.integrationConnection.findMany({
        where: {
          userId: user.id,
          provider: { in: ["FACEBOOK", "INSTAGRAM"] },
          status: "CONNECTED",
        },
        select: { provider: true, providerAccountId: true },
      });
      const resolvedPageId =
        body.facebookPageId ||
        existingSocial.find((r) => r.provider === "FACEBOOK")
          ?.providerAccountId ||
        null;
      const resolvedIgId =
        selectedIgOwner?.instagram?.id ||
        existingSocial.find((r) => r.provider === "INSTAGRAM")
          ?.providerAccountId ||
        null;

      await prisma.integrationConnection.upsert({
        where: {
          userId_provider: { userId: user.id, provider: "META_MARKETING" },
        },
        update: {
          providerAccountId: adAcc.id,
          displayName: `${adAcc.name} (${adAcc.id})`,
          status: "CONNECTED",
          encryptedConfig: encryptSecret(
            JSON.stringify({
              apiKey: adAcc.accessToken,
              accountId: adAcc.id,
              pageId: resolvedPageId,
              instagramActorId: resolvedIgId,
              currency: adAcc.currency,
              source: "META_OAUTH",
            })
          ),
          configPreview: maskSecret(adAcc.accessToken),
          lastSyncedAt: now,
        },
        create: {
          userId: user.id,
          provider: "META_MARKETING",
          providerAccountId: adAcc.id,
          displayName: `${adAcc.name} (${adAcc.id})`,
          status: "CONNECTED",
          encryptedConfig: encryptSecret(
            JSON.stringify({
              apiKey: adAcc.accessToken,
              accountId: adAcc.id,
              pageId: resolvedPageId,
              instagramActorId: resolvedIgId,
              currency: adAcc.currency,
              source: "META_OAUTH",
            })
          ),
          configPreview: maskSecret(adAcc.accessToken),
          lastSyncedAt: now,
        },
      });
      connectedProviders.push("META_MARKETING");
    }

    if (selectedWaIds.length > 0) {
      const versionRaw = process.env.META_GRAPH_VERSION?.trim() || "v27.0";
      const version = /^v\d+\.\d+$/.test(versionRaw) ? versionRaw : "v27.0";
      const subscribedWabas = new Set<string>();

      for (const phoneId of selectedWaIds) {
        const waNum = whatsappNumbers.find((n) => n.phoneNumberId === phoneId);
        if (!waNum) {
          return apiError(
            "One of the selected WhatsApp phone numbers was not returned by Meta.",
            400
          );
        }

        if (!subscribedWabas.has(waNum.wabaId)) {
          const subscribe = await fetch(
            `https://graph.facebook.com/${version}/${waNum.wabaId}/subscribed_apps`,
            {
              method: "POST",
              headers: { Authorization: `Bearer ${waNum.accessToken}` },
              cache: "no-store",
              signal: AbortSignal.timeout(15_000),
            }
          );
          if (!subscribe.ok) {
            const detail = await readMetaGraphError(subscribe, waNum.accessToken);
            return apiError(
              `Meta could not subscribe WhatsApp account ${waNum.wabaId} to webhooks${detail ? ` (${detail})` : ""}.`,
              502
            );
          }
          subscribedWabas.add(waNum.wabaId);
        }

        const saved = await upsertWhatsAppCloudAccount({
          userId: user.id,
          phoneNumberId: waNum.phoneNumberId,
          wabaId: waNum.wabaId,
          displayName: waNum.displayLabel,
          encryptedConfig: encryptSecret(
            JSON.stringify({
              apiKey: waNum.accessToken,
              accountId: waNum.phoneNumberId,
              wabaId: waNum.wabaId,
              subscribedAt: now.toISOString(),
              source: "META_OAUTH_REDIRECT",
            })
          ),
          configPreview: maskSecret(waNum.accessToken),
          subscribedAt: now,
        });
        if (!saved.ok) {
          return apiError(saved.error, saved.status);
        }
      }
      connectedProviders.push("WHATSAPP_CLOUD");
    }

    await prisma.metaOAuthSession.deleteMany({ where: { id: session.id } });

    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "INTEGRATION_CONNECTED",
      entityType: "IntegrationConnection",
      entityId: connectedProviders.join(","),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { source: "META_OAUTH" },
    });

    return apiOk({ connected: connectedProviders });
  });
}
