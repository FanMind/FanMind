import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

import {contactMergeOutcome, isMergePhoneTaken} from "../src/lib/contactMergePolicy.mjs";

test("the outcome names what the user can do", () => {
  assert.equal(contactMergeOutcome(null), "merged");
  for (const code of ["contact_merge_target_archived", "contact_merge_source_merged_elsewhere", "contact_merge_source_archived"]) {
    assert.equal(contactMergeOutcome(new Error(code)), "blocked");
  }
  assert.equal(contactMergeOutcome(new Error("contact_merge_busy")), "busy");
  for (const code of ["contact_merge_creator_blocked", "contact_merge_not_found", "fetch failed", "Could not find the function public.merge_workspace_contacts(p_workspace_id) in the schema cache"]) {
    assert.equal(contactMergeOutcome(new Error(code)), "failed", code);
  }
});

test("the app calls the function with the server-resolved Workspace", () => {
  const server = readFileSync("src/lib/supabase/server.ts", "utf8");
  const start = server.indexOf("export async function mergeWorkspaceContactsAtomic");
  const body = server.slice(start, server.indexOf("export async function isContactMergeAvailable(", start));
  for (const part of ["rpc/merge_workspace_contacts", "p_workspace_id: input.workspaceId", "getContactServiceAccessToken()"]) assert.ok(body.includes(part), part);
  const actions = readFileSync("src/app/fans/actions.ts", "utf8");
  assert.match(actions, /await mergeWorkspaceContactsAtomic\(\{\s*workspaceId: workspace\.id,/u);
  // Moving history in single requests can stop half way, so it must not return.
  assert.doesNotMatch(server, /export async function mergeWorkspaceContacts\(/u);
});

test("a merge that would duplicate a WhatsApp number is refused before the database", () => {
  const number = "+436601111111";
  const handle = "00000000-0000-4000-8000-000000000009:436601111111";
  const target = {id: "t", status: "active"};
  const source = {id: "s", status: "new", source_platform: "whatsapp", handle};
  const holder = {id: "h", status: "active", whatsapp_phone: number};
  assert.equal(isMergePhoneTaken([target, source], [holder], "t", ["s"]), true);
  // Free number, an archived holder, the source itself or a different target number.
  assert.equal(isMergePhoneTaken([target, source], [], "t", ["s"]), false);
  assert.equal(isMergePhoneTaken([target, source], [{...holder, status: "archived"}], "t", ["s"]), false);
  assert.equal(isMergePhoneTaken([target, {...source, whatsapp_phone: number}], [{id: "s", whatsapp_phone: number}], "t", ["s"]), false);
  assert.equal(isMergePhoneTaken([{...target, whatsapp_phone: "+436602222222"}, source], [holder], "t", ["s"]), false);
  // A later entry of the same fan still holds the number while the first one is merged.
  const later = {id: "l", status: "active", whatsapp_phone: number};
  assert.equal(isMergePhoneTaken([target, source, later], [later], "t", ["s", "l"]), true);
  assert.equal(contactMergeOutcome(new Error("contact_merge_phone_taken")), "failed");
});
