import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import {
  renderBulkTemplate,
  resolveBulkRecipientsForUser,
} from "@/lib/bulk-messaging";
import { apiOk } from "@/lib/security";
import { BULK_AUDIENCE_FILTERS } from "@/lib/validation";

export const runtime = "nodejs";

const previewSchema = z.object({
  channel: z.enum(["WHATSAPP", "SMS", "EMAIL"]),
  audienceFilter: z.enum(BULK_AUDIENCE_FILTERS).default("ALL_LEADS"),
  tags: z.array(z.string().trim().max(40)).max(20).optional().default([]),
  leadIds: z.array(z.string().trim().max(64)).max(500).optional().default([]),
  customContactsText: z.string().max(120_000).optional().nullable(),
  skipDuplicates: z.boolean().optional().default(true),
  body: z.string().max(5000).optional().default(""),
  subject: z.string().max(200).optional().default(""),
});

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const data = previewSchema.parse(await request.json());
    const resolved = await resolveBulkRecipientsForUser({
      userId: user.id,
      channel: data.channel,
      audienceFilter: data.audienceFilter,
      tags: data.tags,
      leadIds: data.leadIds,
      customContactsText: data.customContactsText,
      skipDuplicates: data.skipDuplicates,
    });

    const samples = resolved.recipients.slice(0, 8).map((r) => ({
      name: r.name,
      target: r.target,
      company: r.company ?? null,
      renderedBody: data.body ? renderBulkTemplate(data.body, r) : "",
      renderedSubject: data.subject ? renderBulkTemplate(data.subject, r) : "",
    }));

    return apiOk({
      recipientCount: resolved.recipients.length,
      invalidCount: resolved.invalidCount,
      duplicateCount: resolved.duplicateCount,
      truncatedCount: resolved.truncatedCount,
      samples,
    });
  });
}
