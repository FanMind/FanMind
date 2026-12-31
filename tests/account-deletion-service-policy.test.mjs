import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { verifyConfirmedChatLearningContactDeletion } from "../src/lib/confirmedChatLearningDeletionVerification.mjs";

test("account deletion blocker evaluation covers every owned workspace with a hard inventory bound", async () => {
  const source = await readFile("src/lib/accountDeletionRequests.ts", "utf8");

  assert.match(source, /type OwnedWorkspaceDeletionRow/u);
  assert.match(source, /owner_user_id=eq\.\$\{encodeURIComponent\(/u);
  assert.match(source, /limit=101/u);
  assert.match(source, /if \(rows\.length > 100\)/u);
  assert.match(source, /for \(const workspace of ownedWorkspaces\)/u);
  assert.match(source, /countOtherWorkspaceMembers/u);
  assert.match(source, /requiresSubscriptionResolution\(workspace\)/u);
});

test("cancelling before processing erases the request instead of retaining a raw user identifier", async () => {
  const source = await readFile("src/lib/accountDeletionRequests.ts", "utf8");

  assert.match(source, /async function eraseCancellableDeletionRequest/u);
  assert.match(source, /method: "DELETE"/u);
  assert.match(source, /in\.\(pending,blocked\)/u);
  assert.match(source, /return publicAccountDeletionStatus\(null\)/u);
  assert.doesNotMatch(
    source.slice(source.indexOf("export async function cancelAccountDeletionRequest")),
    /status: "cancelled"|cancelled_at/u,
  );
});

test("manual deletion processing is read-only by default and explicitly resumable after an interrupted processing state", async () => {
  const source = await readFile(
    "scripts/operations/process-account-deletion.mjs",
    "utf8",
  );
  const processSection = source.slice(
    source.indexOf("export async function processAccountDeletion"),
    source.indexOf("async function main()"),
  ).replace(/\r\n/gu, "\n");

  assert.match(
    source,
    /PROCESSABLE_STATUSES = new Set\(\["pending", "blocked", "processing"\]\)/u,
  );
  assert.match(processSection, /resuming && execute && !resume/u);
  assert.match(processSection, /request_resume_required/u);
  assert.match(processSection, /allowMissing: resuming/u);
  assert.match(processSection, /dry_run_resume_ready/u);
  assert.match(source, /completion_notification_sent_at/u);
  assert.match(source, /markCompletionNotificationSent/u);
  assert.match(source, /status: "eq\.processing"/u);
  assert.match(source, /const resume = hasFlag\("--resume"\)/u);

  const dryRunReturn = processSection.indexOf('if (!execute) {\n    log("ACCOUNT_DELETION_RESULT=dry_run_success")');
  const blockedMutation = processSection.indexOf("await updateBlockedState");
  assert.ok(dryRunReturn >= 0, "dry-run return must be explicit");
  assert.ok(
    blockedMutation > dryRunReturn,
    "blocker status updates must occur only after the dry-run return",
  );
});

test("contact deletion is owner-bound and atomically removes only its exact unlocked Meta queue", async () => {
  const [action, atomicSql, creatorSql, conversationSql, profileSql] = await Promise.all([
    readFile("src/app/fans/[id]/contextActions.ts", "utf8"),
    readFile("supabase/controlled/20260920200000_contact_delete_with_meta_queue.sql", "utf8"),
    readFile("supabase/controlled/creator_intelligence_foundation.sql", "utf8"),
    readFile("supabase/migrations/20260613120000_create_conversations_messages.sql", "utf8"),
    readFile("supabase/migrations/20260614143000_create_memory_profile_tables.sql", "utf8"),
  ]);
  const section = action.slice(action.indexOf("export async function deleteContactAndCreatorData"));
  assert.match(section, /requireContactInActiveAuthorizedWorkspace\(contactId\)/u);
  assert.match(section, /rpc\/delete_contact_with_meta_catchup/u);
  assert.match(section, /p_workspace_id: workspace\.id/u);
  assert.match(section, /p_contact_id: contactId/u);
  assert.match(section, /rows\.length === 1/u);
  assert.match(section, /rows\[0\]\?\.deleted_workspace_id === workspace\.id/u);
  assert.match(section, /isMissingPostgrestResource/u);
  assert.match(section, /legacyDeleteContactIfNoMetaQueueDependency/u);
  assert.match(action, /meta_conversation_catchup_jobs/u);
  assert.match(action, /if \(!Array\.isArray\(rows\) \|\| rows\.length > 0\) return false/u);
  assert.match(action, /Prefer: "return=representation"/u);
  assert.match(atomicSql, /auth\.role\(\) is distinct from 'service_role'/u);
  assert.match(atomicSql, /job\.workspace_id = p_workspace_id[\s\S]*job\.contact_id = p_contact_id/u);
  assert.match(atomicSql, /status = 'claimed'[\s\S]*lease_until >= now\(\)/u);
  assert.match(atomicSql, /delete from public\.meta_conversation_catchup_jobs[\s\S]*delete from public\.contacts/u);
  assert.match(atomicSql, /revoke all on function[\s\S]*from public, anon, authenticated/u);
  assert.match(creatorSql, /creator_commercial_events[\s\S]*foreign key \(workspace_id,contact_id\) references public\.contacts\(workspace_id,id\) on delete cascade/u);
  assert.match(conversationSql, /contact_id uuid not null references public\.contacts\(id\) on delete cascade/u);
  assert.match(profileSql, /contact_ai_profiles[\s\S]*contact_id uuid not null references public\.contacts\(id\) on delete cascade/u);
});

test("account deletion resume inventory is controlled, unapplied and required before Auth deletion", async () => {
  const [processor, sql, checker, packageJson] = await Promise.all([
    readFile("scripts/operations/process-account-deletion.mjs", "utf8"),
    readFile("supabase/controlled/20260922213000_account_deletion_workspace_inventory.sql", "utf8"),
    readFile("scripts/operations/account-deletion-workspace-inventory-check.mjs", "utf8"),
    readFile("package.json", "utf8"),
  ]);
  const processSection = processor.slice(
    processor.indexOf("export async function processAccountDeletion"),
    processor.indexOf("async function main()"),
  );
  const blockerUpdateSection = processor.slice(
    processor.indexOf("async function updateBlockedState"),
    processor.indexOf("function enforceExecutionGates"),
  );
  const inventoryPersistSection = processor.slice(
    processor.indexOf("export async function persistOwnedWorkspaceInventory"),
    processor.indexOf("export async function recoverWorkspaceIdsForResume"),
  );
  assert.match(sql, /add column if not exists owned_workspace_ids uuid\[\]/u);
  assert.match(sql, /cardinality\(owned_workspace_ids\) <= 100/u);
  assert.doesNotMatch(sql, /\bgrant\b[^;]*\bto\s+(?:authenticated|anon|public)\b/isu);
  assert.match(checker, /0138a2a8484b526f8064abb45f6f0026174c38717e3bf04fc484f9dcb3a2624c/u);
  assert.match(checker, /498f6fc91c46023fe0d38b38e05c8db452f41aca0f9939ff8a86b9a334e7add9/u);
  assert.match(checker, /ff59c2b6fe81277eb3c3faad0084ff0f27d9cf81b390d81e737c7d2997aa8fe6/u);
  assert.match(packageJson, /db:account-deletion-workspace-inventory:check/u);
  assert.match(processor, /workspace_inventory_contract_unavailable/u);
  assert.match(processor, /workspace_inventory_missing/u);
  assert.match(processor, /workspace_inventory_drift/u);
  assert.match(processor, /persistedRow\.status === "blocked"/u);
  assert.match(processor, /hasDurableBlocker/u);
  assert.match(processor, /owned_workspace_ids: null/u);
  assert.match(
    inventoryPersistSection,
    /message === "processing_blocker_drift"/u,
    "the atomic RPC's processing blocker drift must retain its exact fail-closed diagnostic",
  );
  assert.match(
    blockerUpdateSection,
    /status: "in\.\(pending,blocked\)"/u,
    "a stale blocker write must never regress a request that already entered processing",
  );
  assert.match(sql, /create or replace function public\.guard_processing_account_deletion_workspace_ownership/u);
  assert.match(sql, /create trigger guard_processing_account_deletion_workspace_ownership[\s\S]*before insert or update of owner_user_id on public\.workspaces/u);
  assert.match(sql, /old\.owner_user_id is distinct from new\.owner_user_id/u);
  assert.match(sql, /create or replace function public\.guard_processing_account_deletion_workspace_billing/u);
  assert.match(sql, /create trigger guard_processing_account_deletion_workspace_billing[\s\S]*before update of stripe_subscription_id, subscription_effective_end_at, billing_status[\s\S]*on public\.workspaces/u);
  assert.match(sql, /create or replace function public\.guard_processing_account_deletion_workspace_members/u);
  assert.match(sql, /create trigger guard_processing_account_deletion_workspace_members[\s\S]*before insert or delete or update of workspace_id, user_id on public\.workspace_members/u);
  assert.match(sql, /new\.workspace_id = any\(r\.owned_workspace_ids\)[\s\S]*new\.user_id is distinct from r\.user_id/u);
  assert.match(sql, /old\.workspace_id = any\(r\.owned_workspace_ids\)[\s\S]*old\.user_id is distinct from r\.user_id/u);
  assert.match(sql, /create or replace function public\.begin_account_deletion_processing/u);
  assert.match(sql, /from public\.account_deletion_requests[\s\S]*for update/u);
  assert.match(sql, /lock table public\.workspaces in share mode/u);
  assert.match(sql, /lock table public\.workspace_members in share mode/u);
  assert.match(sql, /array_agg\(w\.id order by w\.id\)/u);
  assert.match(sql, /v_owned_workspace_ids is distinct from v_request\.owned_workspace_ids/u);
  assert.match(sql, /message = 'workspace_inventory_drift'/u);
  assert.match(sql, /wm\.workspace_id = any\(v_request\.owned_workspace_ids\)/u);
  assert.match(sql, /w\.id = any\(v_request\.owned_workspace_ids\)/u);
  assert.match(sql, /message = 'processing_blocker_drift'/u);
  assert.match(sql, /owned_workspace_ids = v_owned_workspace_ids/u);
  assert.match(sql, /revoke all on function public\.guard_processing_account_deletion_workspace_ownership\(\)[\s\S]*from public, anon, authenticated/u);
  assert.match(sql, /revoke all on function public\.guard_processing_account_deletion_workspace_billing\(\)[\s\S]*from public, anon, authenticated/u);
  assert.match(sql, /revoke all on function public\.guard_processing_account_deletion_workspace_members\(\)[\s\S]*from public, anon, authenticated/u);
  assert.match(sql, /revoke all on function public\.begin_account_deletion_processing\(uuid, uuid\)[\s\S]*from public, anon, authenticated/u);
  assert.match(sql, /grant execute on function public\.begin_account_deletion_processing\(uuid, uuid\)[\s\S]*to service_role/u);
  assert.match(processor, /rpc\/begin_account_deletion_processing/u);
  assert.ok(
    processSection.indexOf("persistOwnedWorkspaceInventory") <
      processSection.indexOf("deleteAuthUser"),
    "atomic ownership snapshot must complete before Auth deletion",
  );
});

// Runs the real server action with the database answering through a fake fetch.
async function runContactDeletion(queueAnswer, {
  schemaState = "preinstall",
  learningAnswer = () => Response.json([]),
} = {}) {
  const source = await readFile("src/app/fans/[id]/contextActions.ts", "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const deletes = [];
  const fetchImpl = async (url, options = {}) => {
    const resource = new URL(url).pathname.replace("/rest/v1/", "");
    if (resource === "rpc/delete_contact_with_meta_catchup") {
      return Response.json({ code: "PGRST202" }, { status: 404 });
    }
    if (resource === "meta_conversation_catchup_jobs") return queueAnswer();
    if (resource === "creator_confirmed_chat_learning") return learningAnswer();
    if (resource === "contacts" && options.method === "DELETE") {
      deletes.push(resource);
      return Response.json([{ id: "contact-1", workspace_id: "workspace-1" }]);
    }
    return Response.json([]);
  };
  const deps = {
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": { redirect: (target) => { throw Object.assign(new Error("redirect"), { target }); } },
    "@/lib/supabase/config": {
      getSupabaseHeaders: () => ({}),
      getSupabaseRestUrl: (path) => `https://synthetic.invalid/rest/v1/${path}`,
    },
    "@/lib/workspaceAuthorization": {
      requireContactInActiveAuthorizedWorkspace: async () => ({ workspace: { id: "workspace-1" } }),
    },
    "@/lib/dataDisclosureMetaExport": { CONFIRMED_CHAT_LEARNING_SCHEMA_STATE: schemaState },
    "@/lib/confirmedChatLearningDeletionVerification.mjs": { verifyConfirmedChatLearningContactDeletion },
    "../manualSave": { runManualSave: async () => ({}) },
  };
  const exports = {};
  runInNewContext(code, {
    exports,
    URL,
    URLSearchParams,
    AbortSignal,
    fetch: fetchImpl,
    process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic-service-key" } },
    require: (name) => {
      assert.ok(Object.hasOwn(deps, name), name);
      return deps[name];
    },
  });
  const formData = new FormData();
  formData.set("contact_id", "contact-1");
  const outcome = await exports.deleteContactAndCreatorData(formData).catch((error) => error);
  return { target: outcome.target, deletes: deletes.length };
}

test("contact deletion treats an absent Meta queue alike on PostgREST 12 and 13 and aborts on other errors", async () => {
  const answer = (body, status = 404) => () => Response.json(body, { status });
  const undefinedTable = (name) => ({ code: "42P01", details: null, hint: null, message: `relation "${name}" does not exist` });
  const queue = "meta_conversation_catchup_jobs";

  for (const body of [
    { code: "PGRST205", message: `Could not find the table 'public.${queue}' in the schema cache` },
    undefinedTable(`public.${queue}`),
    undefinedTable(queue),
  ]) {
    assert.deepEqual(await runContactDeletion(answer(body)), { target: "/fans?notice=contact_deleted", deletes: 1 }, body.message);
  }

  for (const queueAnswer of [
    answer(undefinedTable("public.another_table")),
    answer({ code: "42P01" }),
    answer(undefinedTable(`public.${queue}`), 400),
    answer({ code: "42501", message: "permission denied" }, 403),
    answer({ code: "XX000", message: "internal error" }, 500),
    () => Response.json([{ id: "job-1" }]),
    () => { throw new Error("network"); },
  ]) {
    const result = await runContactDeletion(queueAnswer);
    assert.equal(result.deletes, 0);
    assert.match(result.target, /notice=contact_delete_failed/u);
  }
});

// The state the Staging runtime really hands to the contact deletion action.
async function stagingLearningSchemaState() {
  const source = await readFile("src/lib/dataDisclosureMetaExport.ts", "utf8");
  const exports = {};
  runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports,
    process: { env: { FANMIND_RUNTIME_ENVIRONMENT: "staging" } },
    require: () => ({}),
  });
  return exports.CONFIRMED_CHAT_LEARNING_SCHEMA_STATE;
}

test("Staging contact deletion succeeds without the learning table and still fails on a surviving row or other errors", async () => {
  const schemaState = await stagingLearningSchemaState();
  const noQueue = () => Response.json([]);
  const run = (learningAnswer) => runContactDeletion(noQueue, { schemaState, learningAnswer });
  const missing = () => Response.json({
    code: "PGRST205",
    message: "Could not find the table 'public.creator_confirmed_chat_learning' in the schema cache",
  }, { status: 404 });

  assert.equal((await run(missing)).target, "/fans?notice=contact_deleted");
  assert.equal((await run(() => Response.json([]))).target, "/fans?notice=contact_deleted");

  for (const learningAnswer of [
    () => Response.json([{ proposal_id: "survivor" }]),
    () => Response.json({ code: "42501", message: "permission denied" }, { status: 403 }),
    () => Response.json({ code: "XX000", message: "internal error" }, { status: 500 }),
    () => { throw new Error("network"); },
  ]) {
    assert.match((await run(learningAnswer)).target, /notice=contact_delete_verification_failed/u);
  }
});
