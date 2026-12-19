import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { apiOk } from "@/lib/security";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async () => {
    const model = process.env.AI_REPLY_MODEL?.trim() || "gemini-3.5-flash-lite";
    const directGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());

    if (directGeminiKey) {
      return apiOk({
        configured: true,
        reachable: true,
        status: 200,
        ssoBlocked: false,
        geminiConfigured: true,
        directMode: true,
        model,
        detail: `Direct Gemini AI enabled (${model}) — bypasses cross-project SSO automatically.`,
      });
    }

    const serviceUrl = process.env.AI_REPLY_SERVICE_URL?.trim().replace(/\/$/, "");
    const hasToken = Boolean(process.env.AI_REPLY_SERVICE_TOKEN?.trim());

    if (!serviceUrl || !hasToken) {
      return apiOk({
        configured: false,
        reachable: false,
        status: 0,
        ssoBlocked: false,
        geminiConfigured: false,
        directMode: false,
        model: null,
        detail:
          "Set GEMINI_API_KEY on cielora-ai to enable AI replies. Priority FAQ rules still work automatically in AUTO mode.",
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
          directMode: false,
          model: null,
          detail:
            "cielora-ai-reply is blocked by Vercel SSO Protection. Set GEMINI_API_KEY on cielora-ai or switch cielora-ai-reply SSO Protection to Preview-only.",
        });
      }

      if (!res.ok) {
        return apiOk({
          configured: true,
          reachable: false,
          status: res.status,
          ssoBlocked: false,
          geminiConfigured: false,
          directMode: false,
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
        directMode: false,
        model: typeof body.model === "string" ? body.model : null,
        detail: geminiConfigured
          ? `Live Gemini AI service healthy (${body.model || "ready"}).`
          : "AI service is reachable, but GEMINI_API_KEY is missing.",
      });
    } catch {
      return apiOk({
        configured: true,
        reachable: false,
        status: 0,
        ssoBlocked: false,
        geminiConfigured: false,
        directMode: false,
        model: null,
        detail: "Could not reach AI_REPLY_SERVICE_URL within 5 seconds.",
      });
    }
  });
}
