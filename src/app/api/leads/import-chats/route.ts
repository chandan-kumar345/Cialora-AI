import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiOk } from "@/lib/security";

export const runtime = "nodejs";

const AD_KEYWORD_RE =
  /\b(from (?:your |the |an )?ad|saw (?:your |this )?ad|facebook ad|instagram ad|meta ad|google ad|ad dekha|ad se|advertisement|enquir(?:y|e)|inquir(?:y|e))\b/i;

function digitsOnly(raw: string | null | undefined): string {
  return String(raw || "").replace(/\D/g, "");
}

function normalizePhone(raw: string | null | undefined): string | null {
  const digits = digitsOnly(raw);
  if (digits.length < 7 || digits.length > 15) return null;
  return `+${digits}`;
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const [chats, existingLeads] = await Promise.all([
      prisma.whatsAppChat.findMany({
        where: { userId: user.id },
        orderBy: { lastMessageAt: "desc" },
        take: 150,
      }),
      prisma.lead.findMany({
        where: { userId: user.id },
        select: { phone: true, tags: true },
      }),
    ]);

    const seenPhones = new Set<string>();
    const seenTags = new Set<string>();
    for (const l of existingLeads) {
      const d = digitsOnly(l.phone);
      if (d.length >= 7) {
        seenPhones.add(d);
        if (d.length >= 10) seenPhones.add(d.slice(-10));
      }
      for (const t of String(l.tags || "").split(",")) {
        const clean = t.trim().toLowerCase();
        if (clean.startsWith("wa:")) seenTags.add(clean);
      }
    }

    let imported = 0;
    let skipped = 0;

    for (const chat of chats) {
      const phone =
        normalizePhone(chat.contactPhone) ??
        (!chat.remoteJid.endsWith("@lid")
          ? normalizePhone(chat.remoteJid.split("@")[0]?.split(":")[0])
          : null);
      const digits = digitsOnly(phone);
      const jidTag = `wa:${chat.remoteJid.slice(0, 60)}`.toLowerCase();

      if (
        (digits.length >= 7 &&
          (seenPhones.has(digits) ||
            (digits.length >= 10 && seenPhones.has(digits.slice(-10))))) ||
        seenTags.has(jidTag)
      ) {
        skipped += 1;
        continue;
      }

      const isAdEnquiry = AD_KEYWORD_RE.test(chat.lastMessageText || "");
      const displayName =
        (chat.contactName && chat.contactName.trim()) ||
        phone ||
        "WhatsApp Lead";

      await prisma.lead.create({
        data: {
          userId: user.id,
          fullName: displayName.slice(0, 120),
          phone,
          sourceChannel: isAdEnquiry ? "META_ADS" : "WHATSAPP",
          stage: "NEW",
          estimatedValueCents: 0,
          tags: [
            "whatsapp",
            ...(isAdEnquiry ? ["ad-enquiry"] : []),
            "imported",
            jidTag,
          ]
            .join(",")
            .slice(0, 240),
          notes: chat.lastMessageText
            ? `Last WhatsApp message: ${chat.lastMessageText.slice(0, 500)}`
            : "Imported from connected WhatsApp chat.",
        },
      });

      if (digits.length >= 7) {
        seenPhones.add(digits);
        if (digits.length >= 10) seenPhones.add(digits.slice(-10));
      }
      seenTags.add(jidTag);
      imported += 1;
    }

    return apiOk({ imported, skipped });
  });
}
