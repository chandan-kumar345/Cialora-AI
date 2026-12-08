import { NextRequest } from "next/server";
import { z } from "zod";
import { extractRequestMeta, withProtectedRoute, writeAuditLog } from "@/lib/auth";
import { apiError, apiOk } from "@/lib/security";

const id = z.string().regex(/^\d{1,32}$/);
const sessionEventSchema = z.object({
  event: z.enum([
    "FINISH",
    "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING",
    "FINISH_ONLY_WABA",
    "FINISH_GRANT_ONLY_API_ACCESS",
    "CANCEL",
    "ERROR",
  ]),
  data: z.object({
    businessId: id.optional(),
    wabaId: id.optional(),
    messagingAccountIds: z.array(id).max(10).optional(),
    phoneNumberId: id.optional(),
    isOnBusinessApp: z.boolean().optional(),
    currentStep: z.string().trim().max(80).optional(),
    errorCode: z.string().trim().max(80).optional(),
    sessionId: z.string().trim().max(128).optional(),
    timestamp: z.string().trim().max(32).optional(),
  }).default({}),
});

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return apiError("Expected JSON.", 415);
    }

    const { event, data } = sessionEventSchema.parse(await request.json());
    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "WHATSAPP_EMBEDDED_SIGNUP_SESSION_EVENT",
      entityType: "WhatsAppEmbeddedSignup",
      entityId: data.sessionId,
      metadata: {
        event,
        businessId: data.businessId,
        wabaId: data.wabaId,
        messagingAccountIds: data.messagingAccountIds,
        phoneNumberId: data.phoneNumberId,
        isOnBusinessApp: data.isOnBusinessApp,
        currentStep: data.currentStep,
        errorCode: data.errorCode,
        sessionTimestamp: data.timestamp,
      },
      ...extractRequestMeta(request),
    });

    return apiOk({ recorded: true });
  });
}
