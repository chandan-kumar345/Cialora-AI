import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeBulkStatus,
  decodeBulkMeta,
  encodeBulkMeta,
  formatBulkTextWithLinksAndFooter,
  normalizeBulkEmail,
  normalizeBulkPhone,
  parseCustomRecipientsText,
  renderBulkTemplate,
  validateWhatsAppMediaUrl,
} from "../src/lib/bulk-messaging";

describe("Bulk Messaging helpers & state logic", () => {
  it("normalizes global phone numbers and emails and rejects invalid inputs", () => {
    assert.equal(normalizeBulkPhone("+91 98765-43210"), "+919876543210");
    assert.equal(normalizeBulkPhone("1 (415) 555-0123"), "+14155550123");
    assert.equal(normalizeBulkPhone("12345"), null);
    assert.equal(normalizeBulkPhone("0000000000"), null);
    assert.equal(normalizeBulkPhone("not-a-number"), null);

    assert.equal(normalizeBulkEmail("  Alice@Acme.COM "), "alice@acme.com");
    assert.equal(normalizeBulkEmail("bad-email"), null);
    assert.equal(normalizeBulkEmail(""), null);
  });

  it("parses CSV and bare contacts, skips headers/invalid rows, and deduplicates", () => {
    const waCsv = [
      "Name,Phone,Company",
      "Aarav Mehta,+91 98765-43210,Acme",
      "Duplicate Person,919876543210,Other",
      "+14155550199",
      "bad row without phone",
    ].join("\n");
    const parsedWa = parseCustomRecipientsText(waCsv, "WHATSAPP");
    assert.equal(parsedWa.valid.length, 2);
    assert.equal(parsedWa.duplicateCount, 1);
    assert.equal(parsedWa.invalidCount, 1);
    assert.equal(parsedWa.valid[0].name, "Aarav Mehta");
    assert.equal(parsedWa.valid[0].company, "Acme");
    assert.equal(parsedWa.valid[0].target, "+919876543210");
    assert.equal(parsedWa.valid[1].target, "+14155550199");

    const emailCsv = [
      "Name,Email,Company",
      "Priya,priya@example.com,Studio",
      "Dup,PRIYA@example.com,Studio",
      "invalid-email",
    ].join("\n");
    const parsedEmail = parseCustomRecipientsText(emailCsv, "EMAIL");
    assert.equal(parsedEmail.valid.length, 1);
    assert.equal(parsedEmail.duplicateCount, 1);
    assert.equal(parsedEmail.invalidCount, 1);
    assert.equal(parsedEmail.valid[0].target, "priya@example.com");

    // Single-line comma/semicolon lists should keep every valid contact
    const inlineEmails = parseCustomRecipientsText(
      "alice@acme.com, bob@acme.com; ALICE@acme.com",
      "EMAIL"
    );
    assert.equal(inlineEmails.valid.length, 2);
    assert.equal(inlineEmails.duplicateCount, 1);
    assert.deepEqual(
      inlineEmails.valid.map((v) => v.target),
      ["alice@acme.com", "bob@acme.com"]
    );

    const inlinePhones = parseCustomRecipientsText(
      "+91 9876543210, +1 415 555 0199; 919876543210",
      "WHATSAPP"
    );
    assert.equal(inlinePhones.valid.length, 2);
    assert.equal(inlinePhones.duplicateCount, 1);
    assert.deepEqual(
      inlinePhones.valid.map((v) => v.target),
      ["+919876543210", "+14155550199"]
    );
  });

  it("renders merge tags with safe fallbacks for missing or phone-like names", () => {
    assert.equal(
      renderBulkTemplate("Hi {{first_name}} at {{company}} ({{phone}})!", {
        name: "Aarav Mehta",
        company: "Acme Corp",
        phone: "+919876543210",
      }),
      "Hi Aarav at Acme Corp (+919876543210)!"
    );
    assert.equal(
      renderBulkTemplate("Hello {{first_name}} from {{company}}!", {
        name: "+919876543210",
        company: null,
      }),
      "Hello there from your team!"
    );
  });

  it("encodes/decodes structured metadata and remains compatible with legacy plain strings", () => {
    const encoded = encodeBulkMeta({
      filter: "TAG_FILTER",
      tags: ["vip", "lead"],
      providerMode: "QR_DEVICE",
      deviceSessionId: "sess_1",
      templateName: null,
      delayMs: 2500,
      skipDuplicates: true,
      recipients: [
        {
          key: "919876543210:u",
          name: "Aarav",
          target: "+919876543210",
          status: "PENDING",
        },
      ],
    });
    const decoded = decodeBulkMeta(encoded);
    assert.equal(decoded.filter, "TAG_FILTER");
    assert.deepEqual(decoded.tags, ["vip", "lead"]);
    assert.equal(decoded.providerMode, "QR_DEVICE");
    assert.equal(decoded.deviceSessionId, "sess_1");
    assert.equal(decoded.delayMs, 2500);
    assert.equal(decoded.recipients.length, 1);

    const legacy = decodeBulkMeta("QUALIFIED_LEADS");
    assert.equal(legacy.filter, "QUALIFIED_LEADS");
    assert.equal(legacy.providerMode, "AUTO");
    assert.equal(legacy.recipients.length, 0);
  });

  it("validates WhatsApp media URLs strictly as HTTPS", () => {
    assert.equal(
      validateWhatsAppMediaUrl("https://cdn.example.com/offer.jpg"),
      "https://cdn.example.com/offer.jpg"
    );
    assert.equal(validateWhatsAppMediaUrl("http://cdn.example.com/offer.jpg"), null);
    assert.equal(validateWhatsAppMediaUrl("javascript:alert(1)"), null);
    assert.equal(validateWhatsAppMediaUrl("data:image/png;base64,abc"), null);
  });

  it("computes accurate broadcast statuses across pending/partial/sent/failed", () => {
    assert.equal(computeBulkStatus({ sent: 10, failed: 0, pending: 0 }), "SENT");
    assert.equal(computeBulkStatus({ sent: 7, failed: 3, pending: 0 }), "PARTIAL");
    assert.equal(computeBulkStatus({ sent: 0, failed: 5, pending: 0 }), "FAILED");
    assert.equal(
      computeBulkStatus({ sent: 2, failed: 0, pending: 8, pausedByUser: true }),
      "PAUSED"
    );
    assert.equal(
      computeBulkStatus({ sent: 2, failed: 0, pending: 8, pausedByUser: false }),
      "SCHEDULED"
    );
  });

  it("formats HTTPS action links and footer text while dropping unsafe links", () => {
    const out = formatBulkTextWithLinksAndFooter(
      "Flash sale live!",
      [
        { label: "Shop Now", url: "https://example.com/sale" },
        { label: "Bad Link", url: "javascript:alert(1)" },
      ],
      "Reply STOP to opt out"
    );
    assert.equal(
      out,
      "Flash sale live!\n\n🔗 Shop Now: https://example.com/sale\n\nReply STOP to opt out"
    );
  });

  it("round-trips messageCategory, links, footerText, and templateHeaderHasImage", () => {
    const encoded = encodeBulkMeta({
      filter: "ALL_LEADS",
      messageCategory: "UTILITY",
      footerText: "Order Alert",
      links: [{ label: "Track Order", url: "https://example.com/track" }],
      providerMode: "CLOUD_API",
      templateName: "order_update",
      templateLanguage: "en_US",
      templateHeaderHasImage: true,
      delayMs: 200,
      skipDuplicates: true,
      recipients: [],
    });
    const decoded = decodeBulkMeta(encoded);
    assert.equal(decoded.messageCategory, "UTILITY");
    assert.equal(decoded.footerText, "Order Alert");
    assert.equal(decoded.templateHeaderHasImage, true);
    assert.deepEqual(decoded.links, [
      { label: "Track Order", url: "https://example.com/track" },
    ]);
  });
});
