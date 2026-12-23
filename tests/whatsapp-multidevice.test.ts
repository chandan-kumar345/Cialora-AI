import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_LINKED_DEVICES,
  makeCloudScopedJid,
  makeDeviceScopedJid,
  parseScopedJid,
} from "../src/lib/whatsapp-link";
import {
  LINKED_DEVICES_PHONE_ID,
  extractLinkedSessionId,
  isLinkedDevicePhoneId,
  makeLinkedDevicePhoneId,
} from "../src/lib/whatsapp-baileys-replies";

describe("WhatsApp Cloud API & Multi-Device scoping helpers", () => {
  it("round-trips Cloud API scoped JIDs and normalizes phone digits", () => {
    const scoped = makeCloudScopedJid("1234567890", "+91 98765-43210");
    assert.equal(scoped, "wa_cloud:1234567890:919876543210@s.whatsapp.net");
    assert.deepEqual(parseScopedJid(scoped), {
      kind: "cloud",
      phoneNumberId: "1234567890",
      waId: "919876543210",
      rawJid: "919876543210@s.whatsapp.net",
    });
  });

  it("round-trips QR device scoped JIDs for both phone and LID chats", () => {
    const phoneScoped = makeDeviceScopedJid("sess_abc123", "919876543210@s.whatsapp.net");
    assert.equal(phoneScoped, "wa_dev:sess_abc123:919876543210@s.whatsapp.net");
    assert.deepEqual(parseScopedJid(phoneScoped), {
      kind: "device",
      sessionId: "sess_abc123",
      rawJid: "919876543210@s.whatsapp.net",
    });

    const lidScoped = makeDeviceScopedJid("sess_xyz789", "4455667788@lid");
    assert.deepEqual(parseScopedJid(lidScoped), {
      kind: "device",
      sessionId: "sess_xyz789",
      rawJid: "4455667788@lid",
    });
  });

  it("keeps legacy JIDs intact and safely handles malformed prefixes", () => {
    assert.deepEqual(parseScopedJid("919876543210@s.whatsapp.net"), {
      kind: "legacy",
      rawJid: "919876543210@s.whatsapp.net",
    });
    assert.deepEqual(parseScopedJid("wa_cloud:nocolon"), {
      kind: "legacy",
      rawJid: "wa_cloud:nocolon",
    });
    assert.deepEqual(parseScopedJid("wa_dev::bad"), {
      kind: "legacy",
      rawJid: "wa_dev::bad",
    });
  });

  it("isolates linked-device phoneNumberIds from Cloud API phoneNumberIds", () => {
    assert.equal(MAX_LINKED_DEVICES, 5);
    assert.equal(makeLinkedDevicePhoneId(null), LINKED_DEVICES_PHONE_ID);
    assert.equal(makeLinkedDevicePhoneId("sess_1"), "LINKED_DEVICE:sess_1");

    assert.equal(isLinkedDevicePhoneId(LINKED_DEVICES_PHONE_ID), true);
    assert.equal(isLinkedDevicePhoneId("LINKED_DEVICE:sess_1"), true);
    assert.equal(isLinkedDevicePhoneId("104857690123"), false);
    assert.equal(isLinkedDevicePhoneId(null), false);

    assert.equal(extractLinkedSessionId(LINKED_DEVICES_PHONE_ID), null);
    assert.equal(extractLinkedSessionId("LINKED_DEVICE:sess_1"), "sess_1");
    assert.equal(extractLinkedSessionId("104857690123"), null);
  });

  it("keeps two QR devices chatting with the same customer strictly distinct", () => {
    const d1 = makeDeviceScopedJid("device_1", "919876543210@s.whatsapp.net");
    const d2 = makeDeviceScopedJid("device_2", "919876543210@s.whatsapp.net");
    const cloud = makeCloudScopedJid("99887766", "919876543210");
    assert.notEqual(d1, d2);
    assert.notEqual(d1, cloud);
    assert.notEqual(d2, cloud);
  });
});
