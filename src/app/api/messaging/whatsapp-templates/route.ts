import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute, writeAuditLog } from "@/lib/auth";
import {
  fetchMetaMessageTemplates,
  resolveWhatsAppCloudAuth,
  slugifyMetaTemplateName,
  submitMetaMessageTemplate,
} from "@/lib/meta-templates";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";

const createTemplateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .transform((v) => slugifyMetaTemplateName(v))
    .refine((v) => /^[a-z0-9_]{2,60}$/.test(v), {
      message: "Template name must contain letters or numbers.",
    }),
  language: z.string().trim().min(2).max(15).default("en_US"),
  category: z.enum(["MARKETING", "UTILITY"]),
  bodyText: z.string().trim().min(4).max(1024),
  footerText: z.string().trim().max(60).optional().nullable(),
  headerImageUrl: z.string().trim().max(1000).optional().nullable(),
  sampleValues: z.array(z.string().trim().min(1).max(120)).max(10).optional().default([]),
  links: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(25),
        url: z.string().trim().max(1000),
      })
    )
    .max(2)
    .optional()
    .default([]),
});

export async function GET(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const auth = await resolveWhatsAppCloudAuth(user.id);
    if (!auth) {
      return apiOk({ connected: false, wabaId: null, templates: [] });
    }
    if (!auth.wabaId) {
      return apiOk({
        connected: true,
        wabaId: null,
        templates: [],
        error: "WABA ID is missing. Click Set PIN & Subscribe under Integrations to detect your WABA ID.",
      });
    }

    const res = await fetchMetaMessageTemplates(auth);
    if (!res.ok) {
      return apiOk({
        connected: true,
        wabaId: auth.wabaId,
        templates: [],
        error: res.error,
      });
    }
    return apiOk({
      connected: true,
      wabaId: auth.wabaId,
      templates: res.templates,
    });
  });
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const auth = await resolveWhatsAppCloudAuth(user.id);
    if (!auth) {
      return apiError("Connect WhatsApp Cloud API first under Integrations.", 409);
    }

    const data = createTemplateSchema.parse(await request.json());
    const submitted = await submitMetaMessageTemplate(auth, {
      name: data.name,
      language: data.language,
      category: data.category,
      bodyText: data.bodyText,
      footerText: data.footerText,
      headerImageUrl: data.headerImageUrl,
      sampleValues: data.sampleValues,
      buttons: data.links.map((l) => ({
        type: "VISIT_WEBSITE" as const,
        label: l.label,
        url: l.url,
      })),
    });

    if (!submitted.ok) {
      return apiError(submitted.error, submitted.status ?? 400);
    }

    await writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      action: "WHATSAPP_TEMPLATE_CREATED",
      entityType: "WhatsAppTemplate",
      entityId: submitted.template.id,
      metadata: {
        name: submitted.template.name,
        category: submitted.template.category,
        status: submitted.template.status,
        hasImageHeader: submitted.template.hasImageHeader,
        buttonCount: submitted.template.buttons.length,
      },
    });

    return apiOk({ template: submitted.template }, 201);
  });
}
