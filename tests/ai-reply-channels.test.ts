import assert from "node:assert/strict";
import test from "node:test";
import {
  buildChannelLabelMap,
  channelKeyFromEventPhoneId,
  inferChannelType,
  makeCloudChannelKey,
  makeLinkedChannelKey,
  normalizeChannelKeyParam,
  phoneIdFilterForChannelKey,
  WORKSPACE_DEFAULT_CHANNEL_KEY,
} from "../src/lib/ai-reply-channels";

test("channel key constructors and normalizers keep Cloud API and QR isolated", () => {
  assert.equal(makeCloudChannelKey(" 1284061438133660 "), "CLOUD:1284061438133660");
  assert.equal(makeLinkedChannelKey("sess_abc"), "LINKED_DEVICE:sess_abc");
  assert.equal(makeLinkedChannelKey(null), "LINKED_DEVICES");

  assert.equal(inferChannelType("CLOUD:1284061438133660"), "CLOUD_API");
  assert.equal(inferChannelType("LINKED_DEVICE:sess_abc"), "QR_DEVICE");
  assert.equal(inferChannelType("LINKED_DEVICES"), "QR_DEVICE");

  assert.equal(normalizeChannelKeyParam(null), WORKSPACE_DEFAULT_CHANNEL_KEY);
  assert.equal(normalizeChannelKeyParam(""), WORKSPACE_DEFAULT_CHANNEL_KEY);
  assert.equal(normalizeChannelKeyParam("random_bad_key"), WORKSPACE_DEFAULT_CHANNEL_KEY);
  assert.equal(normalizeChannelKeyParam("CLOUD:12345"), "CLOUD:12345");
  assert.equal(normalizeChannelKeyParam("LINKED_DEVICE:sess_1"), "LINKED_DEVICE:sess_1");
  assert.equal(normalizeChannelKeyParam("LINKED_DEVICES"), "LINKED_DEVICES");
});

test("event phoneNumberId maps cleanly to channelKey and filter values", () => {
  assert.equal(channelKeyFromEventPhoneId("1284061438133660"), "CLOUD:1284061438133660");
  assert.equal(channelKeyFromEventPhoneId("CLOUD:1284061438133660"), "CLOUD:1284061438133660");
  assert.equal(channelKeyFromEventPhoneId("LINKED_DEVICE:sess_9"), "LINKED_DEVICE:sess_9");
  assert.equal(channelKeyFromEventPhoneId("LINKED_DEVICES"), "LINKED_DEVICES");
  assert.equal(channelKeyFromEventPhoneId(""), WORKSPACE_DEFAULT_CHANNEL_KEY);

  assert.equal(phoneIdFilterForChannelKey(WORKSPACE_DEFAULT_CHANNEL_KEY), null);
  assert.equal(phoneIdFilterForChannelKey("CLOUD:1284061438133660"), "1284061438133660");
  assert.equal(phoneIdFilterForChannelKey("LINKED_DEVICE:sess_9"), "LINKED_DEVICE:sess_9");
  assert.equal(phoneIdFilterForChannelKey("LINKED_DEVICES"), "LINKED_DEVICES");
});

test("buildChannelLabelMap formats distinct labels per channel type", () => {
  const map = buildChannelLabelMap([
    {
      channelKey: "CLOUD:111",
      channelType: "CLOUD_API",
      id: "acc1",
      label: "Sales Line",
      phoneLabel: "111",
      isDefault: true,
      useWorkspaceDefault: true,
      enabled: true,
      mode: "AUTO",
      ruleCount: 2,
      exampleCount: 1,
    },
    {
      channelKey: "LINKED_DEVICE:s1",
      channelType: "QR_DEVICE",
      id: "s1",
      label: "Support Phone",
      phoneLabel: "+919999999999",
      isDefault: false,
      useWorkspaceDefault: false,
      enabled: false,
      mode: "REVIEW",
      ruleCount: 0,
      exampleCount: 0,
    },
  ]);

  assert.equal(map.get("CLOUD:111"), "Cloud API · Sales Line");
  assert.equal(map.get("LINKED_DEVICE:s1"), "QR · Support Phone");
});
