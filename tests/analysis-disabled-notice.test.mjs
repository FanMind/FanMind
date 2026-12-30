import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  dismissAnalysisDisabledNotice,
  readAnalysisDisabledNotice,
} from "../src/lib/analysisDisabledNotice.mjs";

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const WORKSPACE = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", role: "owner", owner_user_id: OWNER };

const calls = [];
const select = (row, error = null) => async (...args) => {
  calls.push(args);
  return { data: row, error };
};
const read = (input) => readAnalysisDisabledNotice({ userId: OWNER, workspace: WORKSPACE, accessToken: "user-token", ...input });

test("the owner sees the notice of exactly their own workspace, with their own token", async () => {
  calls.length = 0;
  assert.equal(await read({ select: select({ workspace_id: WORKSPACE.id }) }), true);
  assert.deepEqual(calls, [["workspace_analysis_disabled_notices", "user-token", "workspace_id", [["workspace_id", WORKSPACE.id]], 1, true]]);
  assert.equal(await read({ select: select(null) }), false);
  assert.equal(await read({ select: select({ workspace_id: "another-workspace" }) }), false);
});

test("members, foreign owners and signed-out callers never reach the database", async () => {
  const forbidden = async () => assert.fail("must not query");
  for (const input of [
    { workspace: { ...WORKSPACE, role: "member" } },
    { workspace: { ...WORKSPACE, member_safe_projection: true } },
    { userId: OTHER },
    { userId: "" },
    { accessToken: undefined },
    { workspace: null },
  ]) {
    const merged = { userId: OWNER, workspace: WORKSPACE, accessToken: "user-token", ...input };
    assert.equal(await readAnalysisDisabledNotice({ ...merged, select: forbidden }), false);
    assert.equal(await dismissAnalysisDisabledNotice({ ...merged, remove: forbidden }), false);
  }
});

test("without the controlled SQL there is simply no notice", async () => {
  const missing = new Error("Could not find the table 'public.workspace_analysis_disabled_notices' in the schema cache");
  assert.equal(await read({ select: select(null, missing) }), false);
  assert.equal(await dismissAnalysisDisabledNotice({ userId: OWNER, workspace: WORKSPACE, accessToken: "user-token", remove: async () => ({ error: missing }) }), false);
});

test("dismissing is limited to the owner's workspace", async () => {
  const removed = [];
  assert.equal(await dismissAnalysisDisabledNotice({
    userId: OWNER, workspace: WORKSPACE, accessToken: "user-token",
    remove: async (...args) => { removed.push(args); return { error: null }; },
  }), true);
  assert.deepEqual(removed, [["workspace_analysis_disabled_notices", "user-token", [["workspace_id", WORKSPACE.id]]]]);
});

test("the dismiss action takes no client input and the texts exist in German and English", async () => {
  const page = await readFile("src/app/dashboard/page.tsx", "utf8");
  assert.match(page, /async function dismissAnalysisNotice\(\) \{\s*"use server";\s*const \{ user, workspace \} = await requireAuthorizedWorkspace\(\);/u);
  const component = await readFile("src/components/AnalysisDisabledNotice.tsx", "utf8");
  assert.match(component, /de: \{[\s\S]*Analysefunktionen sind deaktiviert[\s\S]*en: \{[\s\S]*Analysis features are switched off/u);
  // Neither text names a person, an account or a deletion.
  assert.doesNotMatch(component, /gelöscht|Löschung|Konto|delet|account/iu);
});
