import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { apiOk } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async () => {
    const serviceUrl = process.env.AI_REPLY_SERVICE_URL?.trim().replace(/\/$/, "");
    const hasToken = Boolean(process.env.AI_REPLY_SERVICE_TOKEN?.trim());

    if (!serviceUrl || !hasToken) {
      return apiOk({
        configured: false,
        reachable: false,
        status: 0,
        ssoBlocked: false,
        geminiConfigured: false,
        model: null,
        detail:
          "AI_REPLY_SERVICE_URL or AI_REPLY_SERVICE_TOKEN is not set. Priority FAQ rules still work automatically in AUTO mode.",
      });
    }

    try {
      const res = await fetch(`${serviceUrl}/health`, {
        method: "GET",
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });

      const contentType = res.headers.get("content-type") ?? "";
      const isSsoRedirect =
        res.status === 401 ||
        res.status === 403 ||
        (res.status >= 300 && res.status < 400) ||
        (res.ok && !contentType.includes("application/json"));

      if (isSsoRedirect) {
        return apiOk({
          configured: true,
          reachable: false,
          status: res.status,
          ssoBlocked: true,
          geminiConfigured: false,
          model: null,
          detail:
            "cielora-ai-reply is blocked by Vercel Authentication (SSO Protection). Set SSO Protection on cielora-ai-reply to Preview-only so the daemon can call /v1/reply.",
        });
      }

      if (!res.ok) {
        return apiOk({
          configured: true,
          reachable: false,
          status: res.status,
          ssoBlocked: false,
          geminiConfigured: false,
          model: null,
          detail: `AI reply service returned HTTP ${res.status}.`,
        });
      }

      const body = (await res.json().catch(() => ({}))) as {
        status?: string;
        gemini_configured?: boolean;
        model?: string;
      };
      const geminiConfigured = Boolean(body.gemini_configured);
      return apiOk({
        configured: true,
        reachable: true,
        status: res.status,
        ssoBlocked: false,
        geminiConfigured,
        model: typeof body.model === "string" ? body.model : null,
        detail: geminiConfigured
          ? `Live Gemini AI service healthy (${body.model || "ready"}).`
          : "AI service is reachable, but GEMINI_API_KEY is missing on cielora-ai-reply. Priority FAQ rules still auto-reply in AUTO mode.",
      });
    } catch {
      return apiOk({
        configured: true,
        reachable: false,
        status: 0,
        ssoBlocked: false,
        geminiConfigured: false,
        model: null,
        detail: "Could not reach AI_REPLY_SERVICE_URL within 5 seconds.",
      });
    }
  });
}
