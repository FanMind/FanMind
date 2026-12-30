import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  normalizeInternationalPhone,
  phoneFromWhatsAppContact,
  saveContactPhone,
  transferWhatsAppPhoneOnMerge,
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

// Small stand-in for the contacts table, with the unique rule of the SQL draft.
function contactTable(rows) {
  return {
    rows,
    read: async (_workspace, id) => ({ phone: rows[id].phone ?? null, error: false }),
    update: async ({ contactId, phone }) => {
      if (phone && Object.entries(rows).some(([id, row]) => id !== contactId && row.phone === phone && !row.archived)) {
        return "taken";
      }
      rows[contactId].phone = phone;
      return "saved";
    },
  };
}
const merge = (table, required = true) =>
  transferWhatsAppPhoneOnMerge(
    { workspaceId: "w", source: { id: "s", ...table.rows.s }, target: { id: "t", ...table.rows.t }, required },
    table,
  );

test("merging carries the number to the contact that stays", async () => {
  const table = contactTable({ s: { phone: PHONE }, t: {} });
  assert.deepEqual(await merge(table), { ok: true, note: null });
  assert.equal(table.rows.t.phone, PHONE);
  assert.equal(table.rows.s.phone, null);
});

test("merging a webhook contact stores its number on the target", async () => {
  const handle = "11111111-1111-4111-8111-111111111111:41000000001";
  const table = contactTable({ s: { source_platform: "whatsapp", handle }, t: {} });
  assert.equal((await merge(table)).ok, true);
  assert.equal(table.rows.t.phone, PHONE);
});

test("merging keeps a second number as a note and fails closed", async () => {
  const two = contactTable({ s: { phone: PHONE }, t: { phone: "+41000000002" } });
  assert.match((await merge(two)).note, /\+41000000001/u);
  assert.equal(two.rows.t.phone, "+41000000002");

  const broken = contactTable({ s: { phone: PHONE }, t: {} });
  const update = broken.update;
  broken.update = async (input) => (input.contactId === "t" ? "unavailable" : update(input));
  assert.equal((await merge(broken)).ok, false);
  assert.equal(broken.rows.s.phone, PHONE);

  const missing = contactTable({ s: {}, t: {} });
  missing.read = async () => ({ phone: null, error: true });
  assert.equal((await merge(missing, true)).ok, false);
  assert.equal((await merge(missing, false)).ok, true);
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

test("merge takes over the number before any history is moved", async () => {
  const source = await readFile("src/lib/supabase/server.ts", "utf8");
  const start = source.indexOf("export async function mergeWorkspaceContacts");
  const transfer = source.indexOf("await transferWhatsAppPhoneOnMerge(", start);
  assert.ok(transfer > start && transfer < source.indexOf("for (const table of [", start));
});
