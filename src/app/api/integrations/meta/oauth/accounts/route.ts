import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import {
  getMetaOAuthConfig,
  toSafeAdAccountView,
  toSafePageView,
  type MetaDiscoveredAdAccount,
  type MetaDiscoveredPage,
} from "@/lib/meta-oauth";
import { apiOk } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const config = getMetaOAuthConfig(request.url);
    const session = await prisma.metaOAuthSession.findFirst({
      where: {
        userId: user.id,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!session) {
      return apiOk({
        oauthConfigured: Boolean(config),
        sessionId: null,
        pages: [],
        adAccounts: [],
      });
    }

    try {
      const parsed = JSON.parse(decryptSecret(session.encryptedPayload)) as {
        pages?: MetaDiscoveredPage[];
        adAccounts?: MetaDiscoveredAdAccount[];
      };
      const pages = Array.isArray(parsed.pages)
        ? parsed.pages.map(toSafePageView)
        : [];
      const adAccounts = Array.isArray(parsed.adAccounts)
        ? parsed.adAccounts.map(toSafeAdAccountView)
        : [];
      return apiOk({
        oauthConfigured: Boolean(config),
        sessionId: session.id,
        expiresAt: session.expiresAt.toISOString(),
        pages,
        adAccounts,
      });
    } catch {
      await prisma.metaOAuthSession.deleteMany({ where: { id: session.id } });
      return apiOk({
        oauthConfigured: Boolean(config),
        sessionId: null,
        pages: [],
        adAccounts: [],
      });
    }
  });
}
