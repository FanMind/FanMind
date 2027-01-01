import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  normalizeInternationalPhone,
  phoneFromWhatsAppContact,
  saveContactPhone,
} from "../src/lib/whatsappContactPhonePolicy.mjs";

// Invented numbers only.
const PHONE = "+41000000001";

test("international format only", () => {
  assert.equal(normalizeInternationalPhone("+41 00 000 00 01"), PHONE);
  assert.equal(normalizeInternationalPhone("0041 (00) 000-00-01"), PHONE);
  assert.equal(normalizeInternationalPhone("  "), "");
  for (const value of ["000 000 00 01", "41000000001", "+0100000001", "+41 (0)00 000 00 01", "+41abc0000001", "+123456", "+1234567890123456"]) {
    assert.equal(normalizeInternationalPhone(value), null, value);
  }
});

test("number of a webhook contact is shown from its handle", () => {
  const handle = "11111111-1111-4111-8111-111111111111:41000000001";
  assert.equal(phoneFromWhatsAppContact({ source_platform: "whatsapp", handle }), PHONE);
  assert.equal(phoneFromWhatsAppContact({ source_platform: "manual", handle }), null);
});

function deps(owners, outcome = "saved") {
  const updates = [];
  return {
    updates,
    findOwner: async () => ({ contactIds: owners, error: false }),
    update: async (input) => {
      updates.push(input);
      return outcome;
    },
  };
}

test("a number belongs to one contact only", async () => {
  const input = { workspaceId: "w", contactId: "a", value: "+41 000000001" };
  const free = deps([]);
  assert.equal(await saveContactPhone(input, free), "saved");
  assert.equal(free.updates[0].phone, PHONE);
  assert.equal(await saveContactPhone(input, deps(["a"])), "saved");
  const taken = deps(["b"]);
  assert.equal(await saveContactPhone(input, taken), "taken");
  assert.equal(taken.updates.length, 0);
  assert.equal(await saveContactPhone(input, deps([], "taken")), "taken");
  assert.equal(await saveContactPhone({ ...input, value: "123" }, deps([])), "invalid");
  assert.equal(await saveContactPhone({ ...input, value: "" }, deps([])), "removed");
});

test("the webhook links the contact before it claims and stores a message", async () => {
  const source = await readFile("src/lib/whatsappWebhook.ts", "utf8");
  const link = source.indexOf("await linkWhatsAppCloudContactThread(");
  assert.ok(link > 0);
  assert.ok(link < source.indexOf("await claimWhatsAppCloudInboundMessage("));
});

test("the phone box never sends and explains the template rule", async () => {
  const box = await readFile("src/app/fans/[id]/WhatsAppPhoneBox.tsx", "utf8");
  assert.doesNotMatch(box, /fetch\(|whatsapp\/send/u);
  assert.match(box, /von Meta genehmigte Vorlage/u);
  assert.match(box, /template approved by Meta/u);
});

test("saving a number moves the chat of an archived contact", async () => {
  const threads = [{ socialConnectionId: "c", phoneNumberId: "p" }];
  const input = { workspaceId: "w", contactId: "a", value: PHONE };
  for (const [moved, expected] of [[true, "saved"], [false, "saved_history_pending"]]) {
    const calls = [];
    const result = await saveContactPhone(input, {
      ...deps([]),
      findOwner: async () => ({ contactIds: [], archivedThreads: threads, error: false }),
      relink: async (call) => {
        calls.push(call);
        return moved;
      },
    });
    assert.equal(result, expected);
    assert.deepEqual(calls, [{ workspaceId: "w", phone: PHONE, threads }]);
  }
});
