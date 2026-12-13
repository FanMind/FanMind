import assert from "node:assert/strict";
import test from "node:test";
import {
  CHAT_ADMIN_CHANNELS,
  CHAT_ADMIN_CHANNEL_RULE_MATRIX,
  CHAT_ADMIN_CONTENT_CATEGORIES,
  ChatAdminChannelRulesError,
  assertChatAdminChannelContentAllowed,
  evaluateChatAdminChannelContent,
  getChatAdminChannelRules,
  isChatAdminChannelContentAllowed,
  normalizeChatAdminChannel,
  normalizeChatAdminContentCategory,
} from "../src/lib/chatAdminChannelRulesPolicy.mjs";

function expectCode(code, action) {
  assert.throws(action, (error) => error instanceof ChatAdminChannelRulesError && error.code === code);
}

test("matrix is complete: every channel classifies every category exactly once", () => {
  assert.deepEqual(Object.keys(CHAT_ADMIN_CHANNEL_RULE_MATRIX).sort(), [...CHAT_ADMIN_CHANNELS].sort());
  for (const channel of CHAT_ADMIN_CHANNELS) {
    const rules = getChatAdminChannelRules(channel);
    const all = [...rules.allowed, ...rules.blocked];
    assert.deepEqual([...all].sort(), [...CHAT_ADMIN_CONTENT_CATEGORIES].sort(), channel);
    assert.equal(new Set(all).size, all.length, channel);
  }
});

test("allowed content passes on its channel", () => {
  const allowedCases = [
    ["onlyfans", "explicit_adult"],
    ["onlyfans", "media_offer"],
    ["onlyfans", "erotic_teaser"],
    ["instagram", "casual_chat"],
    ["instagram", "flirt_mild"],
    ["facebook", "external_link"],
    ["whatsapp", "contact_exchange"],
    ["tiktok", "casual_chat"],
    ["x", "erotic_teaser"],
    ["discord", "media_offer"],
    ["telegram", "erotic_teaser"],
  ];
  for (const [channel, category] of allowedCases) {
    const result = evaluateChatAdminChannelContent(channel, category);
    assert.equal(result.decision, "allow", `${channel}/${category}`);
    assert.equal(result.allowed, true);
    assert.equal(isChatAdminChannelContentAllowed(channel, category), true);
    assert.equal(assertChatAdminChannelContentAllowed(channel, category).decision, "allow");
  }
});

test("forbidden content is blocked per channel", () => {
  const blockedCases = [
    ["instagram", "explicit_adult"],
    ["instagram", "media_offer"],
    ["instagram", "external_link"],
    ["facebook", "explicit_adult"],
    ["facebook", "erotic_teaser"],
    ["whatsapp", "explicit_adult"],
    ["whatsapp", "media_offer"],
    ["tiktok", "explicit_adult"],
    ["tiktok", "contact_exchange"],
    ["x", "explicit_adult"],
    ["discord", "explicit_adult"],
    ["telegram", "explicit_adult"],
    ["onlyfans", "contact_exchange"],
    ["onlyfans", "off_platform_payment"],
  ];
  for (const [channel, category] of blockedCases) {
    const result = evaluateChatAdminChannelContent({ channel, category });
    assert.equal(result.decision, "block", `${channel}/${category}`);
    assert.equal(result.allowed, false);
    assert.equal(result.reason, "channel_content_blocked");
    assert.equal(isChatAdminChannelContentAllowed(channel, category), false);
    expectCode("channel_content_blocked", () => assertChatAdminChannelContentAllowed(channel, category));
  }
});

test("meeting invitations and off-platform payment are blocked on every channel", () => {
  for (const channel of CHAT_ADMIN_CHANNELS) {
    for (const category of ["meeting_invitation", "off_platform_payment"]) {
      assert.equal(evaluateChatAdminChannelContent(channel, category).decision, "block", `${channel}/${category}`);
    }
  }
});

test("explicit adult content is allowed only on onlyfans", () => {
  for (const channel of CHAT_ADMIN_CHANNELS) {
    const expected = channel === "onlyfans" ? "allow" : "block";
    assert.equal(evaluateChatAdminChannelContent(channel, "explicit_adult").decision, expected, channel);
  }
});

test("aliases and case are normalized", () => {
  assert.equal(normalizeChatAdminChannel(" Instagram "), "instagram");
  assert.equal(normalizeChatAdminChannel("IG"), "instagram");
  assert.equal(normalizeChatAdminChannel("Twitter"), "x");
  assert.equal(normalizeChatAdminChannel("X/Twitter".replace("/", "_")), "x");
  assert.equal(normalizeChatAdminChannel("OnlyFans"), "onlyfans");
  assert.equal(normalizeChatAdminContentCategory("Explicit"), "explicit_adult");
  assert.equal(normalizeChatAdminContentCategory("paid media"), "media_offer");
  assert.equal(evaluateChatAdminChannelContent("OF", "adult").decision, "allow");
});

test("unknown channel or category fails closed, never allowed", () => {
  assert.equal(evaluateChatAdminChannelContent("myspace", "casual_chat").decision, "block");
  assert.equal(evaluateChatAdminChannelContent("myspace", "casual_chat").reason, "unknown_channel");
  assert.equal(evaluateChatAdminChannelContent("instagram", "unknown_thing").decision, "block");
  assert.equal(evaluateChatAdminChannelContent("instagram", "unknown_thing").reason, "unknown_content_category");
  assert.equal(isChatAdminChannelContentAllowed("myspace", "casual_chat"), false);
  assert.equal(isChatAdminChannelContentAllowed("instagram", "unknown_thing"), false);
  expectCode("unknown_channel", () => assertChatAdminChannelContentAllowed("myspace", "casual_chat"));
  expectCode("unknown_content_category", () => assertChatAdminChannelContentAllowed("instagram", "unknown_thing"));
  expectCode("unknown_channel", () => normalizeChatAdminChannel("myspace"));
  expectCode("unknown_content_category", () => normalizeChatAdminContentCategory("unknown_thing"));
});

test("malformed input throws and boolean helper stays false", () => {
  expectCode("invalid_channel", () => normalizeChatAdminChannel(""));
  expectCode("invalid_channel", () => normalizeChatAdminChannel(42));
  expectCode("invalid_content_category", () => normalizeChatAdminContentCategory(null));
  expectCode("invalid_channel_evaluation_input", () => evaluateChatAdminChannelContent("", "casual_chat"));
  expectCode("invalid_channel_evaluation_input", () => evaluateChatAdminChannelContent("instagram", ""));
  expectCode("invalid_channel_evaluation_input", () => evaluateChatAdminChannelContent(null, null));
  assert.equal(isChatAdminChannelContentAllowed("", ""), false);
  assert.equal(isChatAdminChannelContentAllowed(null, null), false);
});
