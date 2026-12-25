import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_WHEEL_SLICES,
  decodeSpinConfig,
  encodeSpinConfig,
  formatFamilyDetailsSummary,
  generateCouponCode,
  pickWeightedSlice,
  renderGamificationMessage,
  slugifySpinSlug,
} from "../src/lib/gamification";

describe("Spin & Win Gamification helpers", () => {
  it("slugifies wheel names safely for public /spin/[slug] URLs", () => {
    assert.equal(slugifySpinSlug("Festive Spin & Win 2026!"), "festive-spin-win-2026");
    assert.equal(slugifySpinSlug("   Diwali_Offer___ "), "diwali-offer");
  });

  it("generates uppercase prefixed coupon codes", () => {
    const code = generateCouponCode("vip 15%!");
    assert.match(code, /^VIP15-[A-Z2-9]{4}$/);
  });

  it("picks weighted slices accurately and enforces stock limits", () => {
    const slices = [
      { id: "a", label: "A", color: "#111111", weight: 20, couponPrefix: "A", stockLimit: 2 },
      { id: "b", label: "B", color: "#222222", weight: 80, couponPrefix: "B" },
      { id: "c", label: "C", color: "#333333", weight: 0, couponPrefix: "C" },
    ];
    // 0.1 of 100 -> slice A (when stock available)
    assert.equal(pickWeightedSlice(slices, {}, 0.1).slice.id, "a");
    // 0.5 of 100 -> slice B
    assert.equal(pickWeightedSlice(slices, {}, 0.5).slice.id, "b");
    // When A hits stockLimit (2), even randomUnit 0 must pick B
    assert.equal(pickWeightedSlice(slices, { a: 2 }, 0.0).slice.id, "b");
  });

  it("round-trips spin campaign config and safely falls back on corrupted JSON", () => {
    const encoded = encodeSpinConfig({
      slug: "festive-wheel",
      isActive: true,
      businessName: "Cielora Cafe",
      headline: "Spin to Save!",
      subtitle: "Win instant deals",
      buttonLabel: "SPIN",
      cooldownHours: 48,
      expiresDays: 14,
      rewardMessageTemplate: "Hi {{first_name}}! {{reward}} {{coupon}}",
      templateName: "spin_reward_festive",
      templateLanguage: "en_US",
      templateCategory: "UTILITY",
      providerMode: "CLOUD_API",
      deviceSessionId: null,
      slices: DEFAULT_WHEEL_SLICES,
    });
    const decoded = decodeSpinConfig(encoded);
    assert.equal(decoded.slug, "festive-wheel");
    assert.equal(decoded.cooldownHours, 48);
    assert.equal(decoded.expiresDays, 14);
    assert.equal(decoded.templateName, "spin_reward_festive");
    assert.equal(decoded.templateCategory, "UTILITY");
    assert.equal(decoded.slices.length, DEFAULT_WHEEL_SLICES.length);

    const fallback = decodeSpinConfig("corrupt", "fallback-slug");
    assert.equal(fallback.slug, "fallback-slug");
    assert.equal(fallback.slices.length, DEFAULT_WHEEL_SLICES.length);
  });

  it("renders WhatsApp reward message merge tags and formats family details", () => {
    const msg = renderGamificationMessage(
      "Hi {{first_name}}! From {{business}}, you won {{reward}} ({{coupon}}) valid {{validity}}d.",
      {
        name: "Aarav Mehta",
        reward: "15% VIP OFF",
        coupon: "VIP15-ABCD",
        business: "Cielora Cafe",
        validity: 7,
      }
    );
    assert.equal(
      msg,
      "Hi Aarav! From Cielora Cafe, you won 15% VIP OFF (VIP15-ABCD) valid 7d."
    );

    assert.equal(
      formatFamilyDetailsSummary({ spouseName: "Neha", kidsCount: 2, note: "Loves pizza" }),
      "Spouse: Neha · Kids: 2 · Loves pizza"
    );
    assert.equal(formatFamilyDetailsSummary(null), "");
  });
});
