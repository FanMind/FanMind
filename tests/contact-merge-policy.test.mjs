import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

import {mergeContactGroup} from "../src/lib/contactMergePolicy.mjs";

async function outcome(message) {
  let stepwise = 0;
  const result = await mergeContactGroup({
    atomic: async () => ({error: message ? new Error(message) : null}),
    stepwise: async () => { stepwise += 1; },
  });
  return [result, stepwise];
}

test("an installed function merges alone", async () => {
  assert.deepEqual(await outcome(null), ["merged", 0]);
});

test("without the function the previous merge runs", async () => {
  assert.deepEqual(await outcome("Could not find the function public.merge_workspace_contacts(p_block_creator, p_require_whatsapp, p_source_contact_ids, p_target_contact_id, p_workspace_id) in the schema cache"), ["merged", 1]);
});

test("errors of the installed function never start the previous merge", async () => {
  for (const code of ["contact_merge_target_archived", "contact_merge_source_merged_elsewhere", "contact_merge_source_archived"]) {
    assert.deepEqual(await outcome(code), ["blocked", 0]);
  }
  assert.deepEqual(await outcome("contact_merge_busy"), ["busy", 0]);
  for (const code of ["contact_merge_creator_blocked", "contact_merge_not_found", "deadlock detected", "fetch failed", "permission denied for function merge_workspace_contacts", "Could not find the function public.merge_workspace_contacts_v2"]) {
    assert.deepEqual(await outcome(code), ["failed", 0], code);
  }
});

test("a failing previous merge is passed on", async () => {
  await assert.rejects(mergeContactGroup({
    atomic: async () => ({error: new Error("Could not find the function public.merge_workspace_contacts in the schema cache")}),
    stepwise: async () => { throw new Error("boom"); },
  }), /boom/u);
});

test("the app calls the function with the server-resolved Workspace", () => {
  const server = readFileSync("src/lib/supabase/server.ts", "utf8");
  const start = server.indexOf("export async function mergeWorkspaceContactsAtomic");
  const body = server.slice(start, server.indexOf("export async function mergeWorkspaceContacts(", start));
  for (const part of ["rpc/merge_workspace_contacts", "p_workspace_id: input.workspaceId", "getContactServiceAccessToken()"]) assert.ok(body.includes(part), part);
  const actions = readFileSync("src/app/fans/actions.ts", "utf8");
  assert.match(actions, /await mergeContactGroup\(\{\s*atomic: \(\) =>\s*mergeWorkspaceContactsAtomic\(\{\s*workspaceId: workspace\.id,/u);
});
