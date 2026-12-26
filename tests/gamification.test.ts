import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_FORM_FIELDS,
  DEFAULT_WHEEL_SLICES,
  WHEEL_PRESETS,
  decodeSpinConfig,
  encodeSpinConfig,
  formatFamilyDetailsSummary,
  generateCouponCode,
  getRewardRedemptionStatus,
  getSpinCampaignAvailability,
  getUpcomingSpecialDates,
  parseTermsBullets,
  pickWeightedSlice,
  renderGamificationMessage,
  sanitizePublicCtaUrl,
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
      gameType: "JELLY_POP",
      jellyGoalScore: 15,
      jellyDurationSec: 20,
      businessName: "Cielora Cafe",
      headline: "Spin to Save!",
      subtitle: "Win instant deals",
      buttonLabel: "SPIN",
      oneTimePerPhone: true,
      cooldownHours: 48,
      expiresDays: 14,
      startsAt: "2026-12-01T00:00:00.000Z",
      endsAt: "2026-12-31T23:59:00.000Z",
      maxTotalSpins: 250,
      termsText: "One coupon per visit.",
      soundEnabled: false,
      autoSendWhatsApp: true,
      ctaLabel: "Follow us",
      ctaUrl: "https://instagram.com/cielora",
      formFields: { ...DEFAULT_FORM_FIELDS, showEmail: true },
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
    assert.equal(decoded.gameType, "JELLY_POP");
    assert.equal(decoded.jellyGoalScore, 15);
    assert.equal(decoded.jellyDurationSec, 20);
    assert.equal(decoded.oneTimePerPhone, true);
    assert.equal(decoded.cooldownHours, 48);
    assert.equal(decoded.expiresDays, 14);
    assert.equal(decoded.maxTotalSpins, 250);
    assert.equal(decoded.soundEnabled, false);
    assert.equal(decoded.ctaUrl, "https://instagram.com/cielora");
    assert.equal(decoded.formFields.showEmail, true);
    assert.equal(decoded.templateName, "spin_reward_festive");
    assert.equal(decoded.templateCategory, "UTILITY");
    assert.equal(decoded.slices.length, DEFAULT_WHEEL_SLICES.length);

    const fallback = decodeSpinConfig("corrupt", "fallback-slug");
    assert.equal(fallback.slug, "fallback-slug");
    assert.equal(fallback.gameType, "SPIN_WHEEL");
    assert.equal(fallback.jellyGoalScore, 12);
    assert.equal(fallback.jellyDurationSec, 15);
    assert.equal(fallback.soundEnabled, true);
    assert.equal(fallback.autoSendWhatsApp, true);
    assert.equal(fallback.formFields.showBirthday, true);
    assert.equal(fallback.slices.length, DEFAULT_WHEEL_SLICES.length);
  });

  it("validates public CTA URLs and evaluates campaign schedule & spin caps", () => {
    assert.equal(sanitizePublicCtaUrl("https://instagram.com/shop"), "https://instagram.com/shop");
    assert.equal(sanitizePublicCtaUrl("javascript:alert(1)"), null);
    assert.equal(sanitizePublicCtaUrl("not-a-url"), null);

    const base = {
      isActive: true,
      startsAt: "2026-12-20T00:00:00.000Z",
      endsAt: "2026-12-30T00:00:00.000Z",
      maxTotalSpins: 10,
    };
    assert.equal(
      getSpinCampaignAvailability({ ...base, isActive: false }, 0, Date.parse("2026-12-25T00:00:00Z")).status,
      "PAUSED"
    );
    assert.equal(
      getSpinCampaignAvailability(base, 0, Date.parse("2026-12-10T00:00:00Z")).status,
      "SCHEDULED"
    );
    assert.equal(
      getSpinCampaignAvailability(base, 0, Date.parse("2027-01-05T00:00:00Z")).status,
      "ENDED"
    );
    assert.equal(
      getSpinCampaignAvailability(base, 10, Date.parse("2026-12-25T00:00:00Z")).status,
      "LIMIT_REACHED"
    );
    assert.equal(
      getSpinCampaignAvailability(base, 5, Date.parse("2026-12-25T00:00:00Z")).available,
      true
    );
    assert.ok(WHEEL_PRESETS.length >= 4);
    for (const p of WHEEL_PRESETS) {
      assert.ok(p.slices.length >= 2);
      assert.ok(p.slices.reduce((sum, s) => sum + s.weight, 0) > 0);
    }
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
    assert.equal(
      formatFamilyDetailsSummary({
        members: [{ name: "Aanya", relation: "Child", occasionDate: "2020-05-12" }],
      }),
      "Child: Aanya (2020-05-12)"
    );
    assert.equal(formatFamilyDetailsSummary(null), "");
    assert.deepEqual(
      parseTermsBullets("* Min bill ₹499\n- One-time use\n• Cannot combine"),
      ["Min bill ₹499", "One-time use", "Cannot combine"]
    );
  });

  it("computes reward redemption statuses and upcoming birthdays/anniversaries", () => {
    const spunAt = "2026-12-20T10:00:00.000Z";
    assert.equal(
      getRewardRedemptionStatus({ isNoPrize: true, redeemed: false, spunAt }, 7, Date.parse("2026-12-22T00:00:00Z")).status,
      "NO_PRIZE"
    );
    assert.equal(
      getRewardRedemptionStatus({ isNoPrize: false, redeemed: true, spunAt }, 7, Date.parse("2026-12-30T00:00:00Z")).status,
      "REDEEMED"
    );
    assert.equal(
      getRewardRedemptionStatus({ isNoPrize: false, redeemed: false, spunAt }, 7, Date.parse("2026-12-22T00:00:00Z")).status,
      "ACTIVE"
    );
    assert.equal(
      getRewardRedemptionStatus({ isNoPrize: false, redeemed: false, spunAt }, 7, Date.parse("2026-12-30T00:00:00Z")).status,
      "EXPIRED"
    );

    const upcoming = getUpcomingSpecialDates(
      [
        {
          entryId: "e1",
          name: "Riya",
          phone: "+919876543210",
          birthday: "1996-12-27",
          anniversary: "2022-01-05",
          familyDetails: { spouseName: "Karan" },
        },
        {
          entryId: "e2",
          name: "Riya",
          phone: "+919876543210",
          birthday: "1996-12-27",
          anniversary: null,
          familyDetails: null,
        },
        {
          entryId: "e3",
          name: "Far Date",
          phone: "+919999999999",
          birthday: "1990-06-15",
          anniversary: null,
          familyDetails: null,
        },
      ],
      30,
      new Date("2026-12-25T00:00:00.000Z")
    );

    assert.equal(upcoming.length, 2); // Deduplicated Riya's birthday + anniversary; Far Date excluded
    assert.equal(upcoming[0].kind, "BIRTHDAY");
    assert.equal(upcoming[0].daysAway, 2);
    assert.equal(upcoming[1].kind, "ANNIVERSARY");
    assert.equal(upcoming[1].daysAway, 11);
  });
});
