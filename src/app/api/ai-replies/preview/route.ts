import { NextRequest } from "next/server";
import { z } from "zod";
import { withProtectedRoute } from "@/lib/auth";
import { suggestReply } from "@/lib/ai-reply-engine";
import { isAiReplySchemaReady, prisma } from "@/lib/db";
import { apiError, apiOk } from "@/lib/security";

const previewSchema = z.object({
  customerMessage: z.string().trim().min(1).max(2000),
  settings: z.object({
    confidenceThreshold: z.number().min(0.5).max(1),
    businessDescription: z.string().max(3000),
    tone: z.enum(["FRIENDLY", "PROFESSIONAL", "CASUAL", "CONCISE"]),
    instructions: z.string().max(2000),
    handoffKeywords: z.array(z.string().min(1).max(50)).max(20),
    handoffMessage: z.string().min(2).max(500),
  }).optional(),
  rules: z.array(z.object({
    terms: z.array(z.string().min(1).max(100)).max(20),
    replyText: z.string().max(1024).optional().default(""),
    mediaType: z.enum(["NONE", "IMAGE", "LOCATION", "VOICE"]).optional().default("NONE"),
    mediaUrl: z.string().max(1_300_000).optional().nullable(),
    mediaMimeType: z.string().max(80).optional().nullable(),
    locationLat: z.number().min(-90).max(90).optional().nullable(),
    locationLng: z.number().min(-180).max(180).optional().nullable(),
    locationName: z.string().max(120).optional().nullable(),
    locationAddress: z.string().max(240).optional().nullable(),
    priority: z.number().int().min(1).max(1000),
    isActive: z.boolean(),
  })).max(50).optional(),
  examples: z.array(z.object({
    customerMessage: z.string().min(2).max(1000),
    approvedReply: z.string().min(2).max(1024),
    isActive: z.boolean(),
  })).max(30).optional(),
  conversationHistory: z.array(z.object({
    role: z.enum(["customer", "business"]),
    text: z.string().min(1).max(1000),
    timestampMs: z.number().finite().optional(),
  })).max(20).optional(),
});

export async function POST(request: NextRequest) {
  return withProtectedRoute(request, async ({ user }) => {
    if (!isAiReplySchemaReady()) {
      return apiError(
        "AI reply models are not loaded in the running server yet. Stop and restart `npm run dev`.",
        503
      );
    }
    const input = previewSchema.parse(await request.json());
    const [storedSettings, storedRules, storedExamples] = await Promise.all([
      prisma.aiReplySettings.findUnique({ where: { userId: user.id } }),
      prisma.aiReplyRule.findMany({ where: { userId: user.id }, orderBy: { priority: "asc" } }),
      prisma.aiReplyExample.findMany({ where: { userId: user.id, isActive: true }, orderBy: { createdAt: "desc" }, take: 12 }),
    ]);

    const result = await suggestReply({
      customerMessage: input.customerMessage,
      settings: input.settings ? {
        ...input.settings,
        mode: "REVIEW",
        handoffKeywordsJson: JSON.stringify(input.settings.handoffKeywords),
      } : storedSettings ?? {
        mode: "REVIEW",
        confidenceThreshold: 0.78,
        businessDescription: "",
        tone: "FRIENDLY",
        instructions: "",
        handoffKeywordsJson: "[\"human\",\"agent\",\"complaint\",\"refund\"]",
        handoffMessage: "I’m bringing a team member into this conversation.",
      },
      rules: input.rules
        ? input.rules.map((rule) => ({ ...rule, id: "", title: "", termsJson: JSON.stringify(rule.terms) }))
        : storedRules,
      examples: input.examples
        ? input.examples.filter((example) => example.isActive)
        : storedExamples,
      conversationHistory: input.conversationHistory,
    });
    return apiOk(result);
  });
}
