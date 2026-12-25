import { NextRequest } from "next/server";
import { withProtectedRoute } from "@/lib/auth";
import { apiOk } from "@/lib/security";
import { campaignAiCopySchema } from "@/lib/validation";

export const runtime = "nodejs";

function buildFallbackCopy(input: {
  workspaceName: string;
  name: string;
  channel: string;
  type: string;
  prompt: string;
}) {
  const headline = input.name.trim() || `${input.type.charAt(0) + input.type.slice(1).toLowerCase()} Special`;
  const greeting =
    input.channel === "WHATSAPP" || input.channel === "EMAIL"
      ? "Hi {{first_name}}! "
      : "";

  if (input.channel === "SMS") {
    return {
      subject: "",
      description: `${greeting}${headline}: ${input.prompt.trim().slice(0, 95)}. Tap the link below!`,
      footerText: input.workspaceName.slice(0, 40),
      ctaLabel: "View Offer",
      source: "template",
    };
  }

  if (input.channel === "EMAIL") {
    return {
      subject: `${headline} — Exclusively from ${input.workspaceName}`,
      description: `${greeting}\n\nWe're excited to share something special with you:\n\n• ${input.prompt.trim()}\n• Limited-time availability for our valued contacts\n\nClick below to explore the details or reply directly if you have any questions.`,
      footerText: `${input.workspaceName} · Reply to unsubscribe`,
      ctaLabel: "Explore Now",
      source: "template",
    };
  }

  if (input.channel === "WHATSAPP") {
    return {
      subject: "",
      description: `*${headline} ✨*\n\n${greeting}${input.prompt.trim()}\n\n• Exclusive offer for our community\n• Quick reply for instant details`,
      footerText: input.workspaceName.slice(0, 60),
      ctaLabel: "Shop Offer",
      source: "template",
    };
  }

  return {
    subject: "",
    description: `${headline} ✨\n\n${input.prompt.trim()}\n\nTap the button below to learn more and claim yours today.`,
    footerText: input.workspaceName.slice(0, 60),
    ctaLabel: "Learn More",
    source: "template",
  };
}

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    const data = campaignAiCopySchema.parse(await request.json());

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (geminiKey) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              generationConfig: {
                responseMimeType: "application/json",
              },
              contents: [
                {
                  parts: [
                    {
                      text: [
                        `Write high-converting ${data.channel} ${data.type} campaign copy for brand "${user.workspaceName}".`,
                        `Campaign name: "${data.name || "Untitled"}"`,
                        `Goal/Offer: "${data.prompt}"`,
                        `Return strict JSON with keys: "subject" (short email subject or ""), "description" (message body; for WhatsApp use *bold* sparingly and optionally {{first_name}}; for SMS keep <= 145 chars), "footerText" (<= 50 chars), "ctaLabel" (<= 22 chars).`,
                        `Do not include unverified statistics or fake discount numbers unless the user mentioned them.`,
                      ].join("\n"),
                    },
                  ],
                },
              ],
            }),
          }
        );

        if (res.ok) {
          const json = (await res.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
          };
          const raw = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (raw) {
            const parsed = JSON.parse(raw) as {
              subject?: string;
              description?: string;
              footerText?: string;
              ctaLabel?: string;
            };
            if (parsed.description && typeof parsed.description === "string") {
              return apiOk({
                subject: typeof parsed.subject === "string" ? parsed.subject.slice(0, 200) : "",
                description: parsed.description.slice(0, 2000),
                footerText:
                  typeof parsed.footerText === "string"
                    ? parsed.footerText.slice(0, 100)
                    : user.workspaceName.slice(0, 60),
                ctaLabel:
                  typeof parsed.ctaLabel === "string"
                    ? parsed.ctaLabel.slice(0, 30)
                    : "Learn More",
                source: "gemini",
              });
            }
          }
        }
      } catch {
        // Fall through to deterministic template copy
      }
    }

    return apiOk(
      buildFallbackCopy({
        workspaceName: user.workspaceName,
        name: data.name,
        channel: data.channel,
        type: data.type,
        prompt: data.prompt,
      })
    );
  });
}