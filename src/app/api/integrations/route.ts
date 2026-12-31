import { NextRequest } from "next/server";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { withProtectedRoute } from "@/lib/auth";
import { apiOk } from "@/lib/security";
import { INTEGRATION_PROVIDERS } from "@/lib/validation";
import { listUserWhatsAppAccounts } from "@/lib/whatsapp-cloud-accounts";

const PROVIDER_CATALOG: Record<
  (typeof INTEGRATION_PROVIDERS)[number],
  { name: string; description: string; category: string }
> = {
  INSTAGRAM: {
    name: "Instagram",
    description: "Connect your Instagram Business account to schedule and automate posts.",
    category: "Social",
  },
  FACEBOOK: {
    name: "Facebook",
    description: "Connect your Facebook Page to manage and automate your posts.",
    category: "Social",
  },
  LINKEDIN: {
    name: "LinkedIn",
    description: "Connect your LinkedIn profile or Company Page to publish B2B posts & articles.",
    category: "Social",
  },
  WHATSAPP_CLOUD: {
    name: "WhatsApp Cloud API",
    description: "Official Meta Cloud API for marketing, utility & template broadcasts.",
    category: "Messaging",
  },
  META_MARKETING: {
    name: "Meta Ads Manager",
    description: "Sync Facebook & Instagram paid ad spend, impressions, and conversions.",
    category: "Paid Ads",
  },
  GOOGLE_ADS: {
    name: "Google Ads",
    description: "Connect Search, Display, and Performance Max campaign telemetry.",
    category: "Paid Ads",
  },
  SENDGRID_SMTP: {
    name: "Email (Gmail / SMTP / API)",
    description: "Connect your own email ID (Gmail, Outlook, Zoho, Hostinger SMTP) or SendGrid / Resend / Brevo to send emails and campaigns.",
    category: "Email",
  },
  TWILIO_SMS: {
    name: "Twilio Global SMS",
    description: "International E.164 SMS routing across 180+ countries.",
    category: "Messaging",
  },
  WEBHOOK: {
    name: "Custom Event Webhook",
    description: "Stream signed Cielora campaign and lead events to external endpoints.",
    category: "Developer",
  },
};

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const [saved, whatsappAccounts] = await Promise.all([
      prisma.integrationConnection.findMany({
        where: { userId: user.id },
        select: {
          id: true,
          provider: true,
          providerAccountId: true,
          displayName: true,
          status: true,
          encryptedConfig: true,
          configPreview: true,
          lastSyncedAt: true,
          updatedAt: true,
        },
      }),
      listUserWhatsAppAccounts(user.id),
    ]);

    const savedMap = new Map(saved.map((item) => [item.provider, item]));
    const defaultWa =
      whatsappAccounts.find((a) => a.isDefault) ?? whatsappAccounts[0] ?? null;
    const integrations = INTEGRATION_PROVIDERS.map((provider) => {
      const meta = PROVIDER_CATALOG[provider];
      const conn = savedMap.get(provider);
      let whatsappMeta: {
        phoneNumberId: string | null;
        wabaId: string | null;
        registeredAt: string | null;
        subscribedAt: string | null;
        webhookOverrideUrl: string | null;
      } | null = null;

      if (provider === "WHATSAPP_CLOUD" && (conn?.status === "CONNECTED" || defaultWa)) {
        let cfg: {
          accountId?: string | null;
          wabaId?: string | null;
          registeredAt?: string | null;
          subscribedAt?: string | null;
          webhookOverrideUrl?: string | null;
        } = {};
        if (conn?.encryptedConfig) {
          try {
            const parsed = JSON.parse(decryptSecret(conn.encryptedConfig)) as unknown;
            if (parsed && typeof parsed === "object") {
              cfg = parsed as typeof cfg;
            }
          } catch {
            cfg = {};
          }
        }
        whatsappMeta = {
          phoneNumberId: defaultWa?.phoneNumberId || conn?.providerAccountId || cfg.accountId || null,
          wabaId: defaultWa?.wabaId ?? (typeof cfg.wabaId === "string" ? cfg.wabaId : null),
          registeredAt:
            defaultWa?.registeredAt ??
            (typeof cfg.registeredAt === "string" ? cfg.registeredAt : null),
          subscribedAt:
            defaultWa?.subscribedAt ??
            (typeof cfg.subscribedAt === "string" ? cfg.subscribedAt : null),
          webhookOverrideUrl:
            defaultWa?.webhookOverrideUrl ??
            (typeof cfg.webhookOverrideUrl === "string" ? cfg.webhookOverrideUrl : null),
        };
      }

      return {
        provider,
        name: meta.name,
        description: meta.description,
        category: meta.category,
        status:
          provider === "WHATSAPP_CLOUD" && whatsappAccounts.length > 0
            ? "CONNECTED"
            : (conn?.status ?? "DISCONNECTED"),
        displayName:
          provider === "WHATSAPP_CLOUD" && defaultWa
            ? defaultWa.displayName
            : (conn?.displayName ?? meta.name),
        configPreview:
          provider === "WHATSAPP_CLOUD" && defaultWa
            ? defaultWa.configPreview
            : (conn?.configPreview ?? null),
        lastSyncedAt:
          provider === "WHATSAPP_CLOUD" && defaultWa
            ? defaultWa.lastSyncedAt
            : (conn?.lastSyncedAt ?? null),
        ...(whatsappMeta ? { whatsappMeta } : {}),
        ...(provider === "WHATSAPP_CLOUD" ? { whatsappAccounts } : {}),
      };
    });

    return apiOk({ integrations });
  });
}
