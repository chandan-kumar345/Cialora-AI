import { NextRequest } from "next/server";
import { z } from "zod";
import {
  extractRequestMeta,
  withProtectedRoute,
  writeAuditLog,
} from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";
import {
  deleteWhatsAppCloudAccount,
  listUserWhatsAppAccounts,
  setDefaultWhatsAppCloudAccount,
} from "@/lib/whatsapp-cloud-accounts";

export const runtime = "nodejs";

const patchSchema = z.object({
  id: z.string().trim().min(1).max(64),
  action: z.enum(["set_default", "rename"]),
  displayName: z.string().trim().min(1).max(80).optional(),
});

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const accounts = await listUserWhatsAppAccounts(user.id);
    return apiOk({ accounts });
  });
}

export async function PATCH(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const body = patchSchema.parse(await request.json());

    if (body.action === "set_default") {
      const updated = await setDefaultWhatsAppCloudAccount(user.id, body.id);
      if (!updated) {
        return apiError("WhatsApp account not found.", 404);
      }
      await writeAuditLog({
        userId: user.id,
        actorEmail: user.email,
        action: "WHATSAPP_DEFAULT_ACCOUNT_CHANGED",
        entityType: "WhatsAppCloudAccount",
        entityId: updated.id,
        metadata: { phoneNumberId: updated.phoneNumberId },
        ...extractRequestMeta(request),
      });
      const accounts = await listUserWhatsAppAccounts(user.id);
      return apiOk({ account: updated, accounts });
    }

    if (!body.displayName) {
      return apiError("Enter a display label to rename this number.", 400);
    }

    const existing = await prisma.whatsAppCloudAccount.findFirst({
      where: { id: body.id, userId: user.id },
    });
    if (!existing) {
      return apiError("WhatsApp account not found.", 404);
    }

    const updated = await prisma.whatsAppCloudAccount.update({
      where: { id: existing.id },
      data: { displayName: body.displayName },
    });
    if (updated.isDefault) {
      await prisma.integrationConnection.updateMany({
        where: { userId: user.id, provider: "WHATSAPP_CLOUD" },
        data: { displayName: body.displayName },
      });
    }
    const accounts = await listUserWhatsAppAccounts(user.id);
    return apiOk({ accounts });
  });
}

export async function DELETE(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const id =
      request.nextUrl.searchParams.get("id")?.trim() ||
      (
        (await request.json().catch(() => ({}))) as { id?: string }
      ).id?.trim() ||
      "";
    if (!id) {
      return apiError("Account id is required.", 400);
    }

    const result = await deleteWhatsAppCloudAccount(user.id, id);
    if (!result.deleted) {
      return apiError("WhatsApp account not found.", 404);
    }

    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "WHATSAPP_ACCOUNT_REMOVED",
      entityType: "WhatsAppCloudAccount",
      entityId: id,
      ...extractRequestMeta(request),
    });

    return apiOk({ ok: true, accounts: result.remaining });
  });
}
