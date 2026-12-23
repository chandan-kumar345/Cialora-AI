import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  analyzeClosingAcknowledgement,
  isDuplicateClosingReply,
  suggestReply,
  type ConversationTurn,
} from "../src/lib/ai-reply-engine";

const BASE_TIME = Date.parse("2026-12-23T13:26:00.000Z");

const DEFAULT_SETTINGS = {
  mode: "AUTO",
  confidenceThreshold: 0.78,
  businessDescription: "Cielora AI marketing and software agency.",
  tone: "FRIENDLY",
  instructions: "Reply naturally and concisely.",
  handoffKeywordsJson: JSON.stringify(["human", "agent", "complaint", "refund"]),
  handoffMessage: "I’m bringing a team member into this conversation.",
};

describe("AI Reply closing acknowledgement & anti-loop guards", () => {
  it("skips every closing reply in the reported WhatsApp screenshot loop", () => {
    const afterInitialWrapUp: ConversationTurn[] = [
      {
        role: "business",
        text: "Hello! Team aapke project requirements ko review kar rahi hai, aur jaise hi detail ready hoti hai, aapko email par bhej di jayegi.",
        timestampMs: BASE_TIME - 60_000,
      },
    ];
    assert.equal(
      analyzeClosingAcknowledgement({
        customerMessage: "ok",
        conversationHistory: afterInitialWrapUp,
        referenceTimeMs: BASE_TIME,
      }).shouldSkip,
      true
    );

    // Double-tapped "ok\nok" burst
    assert.equal(
      analyzeClosingAcknowledgement({
        customerMessage: "ok\nok",
        conversationHistory: afterInitialWrapUp,
        referenceTimeMs: BASE_TIME,
      }).shouldSkip,
      true
    );

    // "nhi" after bot asked "aur koi sawaal hai?"
    const afterAnythingElse: ConversationTurn[] = [
      ...afterInitialWrapUp,
      { role: "customer", text: "ok", timestampMs: BASE_TIME - 50_000 },
      {
        role: "business",
        text: "Theek hai! Aapko aur koi jankari chahiye ya koi aur sawaal hai?",
        timestampMs: BASE_TIME - 40_000,
      },
    ];
    assert.equal(
      analyzeClosingAcknowledgement({
        customerMessage: "nhi",
        conversationHistory: afterAnythingElse,
        referenceTimeMs: BASE_TIME,
      }).shouldSkip,
      true
    );

    // "ok" after "Agar baad mein koi aur sawaal ho..."
    const afterFarewell: ConversationTurn[] = [
      ...afterAnythingElse,
      { role: "customer", text: "nhi", timestampMs: BASE_TIME - 30_000 },
      {
        role: "business",
        text: "Theek hai! Agar baad mein koi aur sawaal ho ya madad chahiye ho, toh zaroor bataiyega.",
        timestampMs: BASE_TIME - 20_000,
      },
    ];
    assert.equal(
      analyzeClosingAcknowledgement({
        customerMessage: "ok",
        conversationHistory: afterFarewell,
        referenceTimeMs: BASE_TIME,
      }).shouldSkip,
      true
    );

    // "thik ha" after "Aapka din accha ho..."
    const afterGoodDay: ConversationTurn[] = [
      ...afterFarewell,
      { role: "customer", text: "ok", timestampMs: BASE_TIME - 10_000 },
      {
        role: "business",
        text: "Theek hai! Aapka din accha ho, agar koi aur zaroorat ho toh zaroor bataiyega.",
        timestampMs: BASE_TIME - 5_000,
      },
    ];
    assert.equal(
      analyzeClosingAcknowledgement({
        customerMessage: "thik ha",
        conversationHistory: afterGoodDay,
        referenceTimeMs: BASE_TIME,
      }).shouldSkip,
      true
    );
  });

  it("skips common English, Hinglish, Devanagari, and emoji acknowledgements after wrap-up", () => {
    const history: ConversationTurn[] = [
      {
        role: "business",
        text: "Theek hai! Aapka din accha ho, koi aur zaroorat ho toh zaroor bataiyega.",
        timestampMs: BASE_TIME - 10_000,
      },
    ];
    for (const msg of [
      "ok",
      "okk",
      "okkk",
      "okayy!!",
      "k",
      "kk",
      "theek hai",
      "thik hai",
      "thik haa",
      "thk h",
      "accha ji",
      "achha",
      "achhaa",
      "hmm",
      "hmmm",
      "thanks",
      "thanksss",
      "thank you so much",
      "all good",
      "shukriya",
      "dhanyawad",
      "bye",
      "byeee",
      "ok bye",
      "got it",
      "noted",
      "ok thanks",
      "thik hai bye",
      "ठीक है",
      "धन्यवाद",
      "👍",
      "👌🙏",
      "ok 👍",
    ]) {
      assert.equal(
        analyzeClosingAcknowledgement({
          customerMessage: msg,
          conversationHistory: history,
          referenceTimeMs: BASE_TIME,
        }).shouldSkip,
        true,
        `Expected skip for: ${msg}`
      );
    }
  });

  it("triggers loop-breaker on repeated acknowledgements even without closing phrases", () => {
    const history: ConversationTurn[] = [
      { role: "customer", text: "ok", timestampMs: BASE_TIME - 20_000 },
      { role: "business", text: "We received your message.", timestampMs: BASE_TIME - 10_000 },
    ];
    assert.equal(
      analyzeClosingAcknowledgement({
        customerMessage: "thik ha",
        conversationHistory: history,
        referenceTimeMs: BASE_TIME,
      }).shouldSkip,
      true
    );
  });

  it("never skips real questions, requests, greetings, cold starts, or answers to active questions", () => {
    const wrapUp: ConversationTurn[] = [
      {
        role: "business",
        text: "Hello! Team aapke project requirements ko review kar rahi hai, email par bhej di jayegi.",
        timestampMs: BASE_TIME - 10_000,
      },
    ];
    for (const msg of [
      "ok kab tak milega?",
      "ok price kitna hai?",
      "nhi mujhe software nhi bnana",
      "call karo",
      "hi",
      "sir",
      "ha",
      "ok\ncall me",
      "ok?",
      "price?",
    ]) {
      assert.equal(
        analyzeClosingAcknowledgement({
          customerMessage: msg,
          conversationHistory: wrapUp,
          referenceTimeMs: BASE_TIME,
        }).shouldSkip,
        false,
        `Must NOT skip: ${msg}`
      );
    }

    // Active question from business
    const activeQuestion: ConversationTurn[] = [
      {
        role: "business",
        text: "Kya aap website ya mobile app banwana chahte hain?",
        timestampMs: BASE_TIME - 10_000,
      },
    ];
    assert.equal(
      analyzeClosingAcknowledgement({
        customerMessage: "ok",
        conversationHistory: activeQuestion,
        referenceTimeMs: BASE_TIME,
      }).shouldSkip,
      false
    );
    assert.equal(
      analyzeClosingAcknowledgement({
        customerMessage: "nhi",
        conversationHistory: activeQuestion,
        referenceTimeMs: BASE_TIME,
      }).shouldSkip,
      false
    );

    // Action request without question mark
    const actionRequest: ConversationTurn[] = [
      {
        role: "business",
        text: "Please share your email id and budget.",
        timestampMs: BASE_TIME - 10_000,
      },
    ];
    assert.equal(
      analyzeClosingAcknowledgement({
        customerMessage: "ok",
        conversationHistory: actionRequest,
        referenceTimeMs: BASE_TIME,
      }).shouldSkip,
      false
    );

    // Cold start (no prior business message)
    assert.equal(
      analyzeClosingAcknowledgement({
        customerMessage: "ok",
        conversationHistory: [],
        referenceTimeMs: BASE_TIME,
      }).shouldSkip,
      false
    );

    // Stale wrap-up (>24h ago)
    assert.equal(
      analyzeClosingAcknowledgement({
        customerMessage: "ok",
        conversationHistory: [
          {
            role: "business",
            text: "Aapka din accha ho, zaroor bataiyega.",
            timestampMs: BASE_TIME - 25 * 60 * 60 * 1000,
          },
        ],
        referenceTimeMs: BASE_TIME,
      }).shouldSkip,
      false
    );
  });

  it("suppresses near-duplicate closing replies via Layer 3 safety check", () => {
    const history: ConversationTurn[] = [
      {
        role: "business",
        text: "Theek hai! Aapka din accha ho, agar koi aur zaroorat ho toh zaroor bataiyega.",
        timestampMs: BASE_TIME - 60_000,
      },
    ];
    assert.equal(
      isDuplicateClosingReply({
        customerMessage: "thik ha",
        reply: "Theek hai! Aapka din accha ho. Koi aur zaroorat ho toh batayiyega.",
        conversationHistory: history,
        referenceTimeMs: BASE_TIME,
      }),
      true
    );
    assert.equal(
      isDuplicateClosingReply({
        customerMessage: "price kitna hai?",
        reply: "Theek hai! Aapka din accha ho. Koi aur zaroorat ho toh batayiyega.",
        conversationHistory: history,
        referenceTimeMs: BASE_TIME,
      }),
      false
    );
  });

  it("suggestReply skips immediately without calling Gemini/service and preserves FAQ & handoff priority", async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    const prevUrl = process.env.AI_REPLY_SERVICE_URL;
    const prevToken = process.env.AI_REPLY_SERVICE_TOKEN;
    try {
      delete process.env.GEMINI_API_KEY;
      delete process.env.AI_REPLY_SERVICE_URL;
      delete process.env.AI_REPLY_SERVICE_TOKEN;

      const wrapUp: ConversationTurn[] = [
        {
          role: "business",
          text: "Team aapke project requirements ko review kar rahi hai, aapko email par bhej di jayegi.",
          timestampMs: BASE_TIME - 5_000,
        },
      ];

      // Zero-LLM skip
      const skipped = await suggestReply({
        customerMessage: "ok",
        settings: DEFAULT_SETTINGS,
        rules: [],
        examples: [],
        conversationHistory: wrapUp,
        referenceTimeMs: BASE_TIME,
      });
      assert.equal(skipped.shouldReply, false);
      assert.equal(skipped.needsReview, false);
      assert.equal(skipped.reply, "");

      // Explicit handoff keyword still wins
      const handoff = await suggestReply({
        customerMessage: "refund",
        settings: DEFAULT_SETTINGS,
        rules: [],
        examples: [],
        conversationHistory: wrapUp,
        referenceTimeMs: BASE_TIME,
      });
      assert.equal(handoff.source, "HANDOFF");
      assert.equal(handoff.shouldReply, true);

      // Explicit FAQ rule still wins
      const faq = await suggestReply({
        customerMessage: "price",
        settings: DEFAULT_SETTINGS,
        rules: [
          {
            id: "r1",
            title: "Pricing",
            termsJson: JSON.stringify(["price"]),
            replyText: "Starts at ₹15,000.",
            priority: 1,
            isActive: true,
          },
        ],
        examples: [],
        conversationHistory: wrapUp,
        referenceTimeMs: BASE_TIME,
      });
      assert.equal(faq.source, "FAQ");
      assert.equal(faq.shouldReply, true);
      assert.equal(faq.reply, "Starts at ₹15,000.");
    } finally {
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
      if (prevUrl === undefined) delete process.env.AI_REPLY_SERVICE_URL;
      else process.env.AI_REPLY_SERVICE_URL = prevUrl;
      if (prevToken === undefined) delete process.env.AI_REPLY_SERVICE_TOKEN;
      else process.env.AI_REPLY_SERVICE_TOKEN = prevToken;
    }
  });
});
