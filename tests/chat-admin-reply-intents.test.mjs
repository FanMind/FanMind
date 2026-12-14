import assert from "node:assert/strict";
import test from "node:test";

import {
  assertChatAdminReplyIntents,
  chatAdminReplyIntentCaption,
  chatAdminReplyIntentLabel,
  CHAT_ADMIN_REPLY_INTENTS,
  mapChatAdminReplyIntents,
} from "../src/lib/chatAdminReplyIntentPolicy.mjs";

test("three variants always carry the German meanings kurz, warm, verkaufsstark", () => {
  assert.deepEqual(CHAT_ADMIN_REPLY_INTENTS.map((entry) => entry.intent), ["kurz", "warm", "verkaufsstark"]);
  const mapped = mapChatAdminReplyIntents(["Kurz.", "Warm.", "Angebot."], "open");
  assert.deepEqual(mapped.map((entry) => entry.intent), ["kurz", "warm", "verkaufsstark"]);
  assert.equal(mapped[2].text, "Angebot.");
  assert.ok(mapped.every((entry) => entry.auto_send === false));
});

test("verkaufsstark never sells during sales hold, aftercare or cooldown", () => {
  for (const state of ["sales_hold", "aftercare", "cooldown"]) {
    const mapped = mapChatAdminReplyIntents(["Kurz.", "Warm.", "Angebot."], state);
    assert.equal(mapped[2].intent, "warm");
    assert.equal(mapped[2].sales_blocked, true);
  }
});

test("every caption shows its intent word kurz, warm or verkaufsstark", () => {
  assert.deepEqual([0, 1, 2].map((index) => chatAdminReplyIntentLabel(index)), ["kurz", "warm", "verkaufsstark"]);
  assert.ok(chatAdminReplyIntentCaption(0).includes("kurz"));
  assert.ok(chatAdminReplyIntentCaption(1).includes("warm"));
  assert.ok(chatAdminReplyIntentCaption(2).includes("verkaufsstark"));
  assert.equal(chatAdminReplyIntentCaption(3), "");
  assert.equal(chatAdminReplyIntentLabel(3), "");
});

test("anything but exactly three non-empty variants fails closed", () => {
  assert.throws(() => mapChatAdminReplyIntents(["nur eins"]), /reply_intents_require_exactly_three_variants/u);
  assert.throws(() => assertChatAdminReplyIntents(["a", " ", "c"]), /reply_intents_require_exactly_three_variants/u);
});
