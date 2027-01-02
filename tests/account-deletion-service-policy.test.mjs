import * as contactDeletionScope from "../src/lib/contactDeletionScope.mjs";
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
    "@/lib/freshAddress": freshAddress,
    "@/lib/supabase/config": {
      getSupabaseHeaders: () => ({}),
      getSupabaseRestUrl: (path) => `https://synthetic.invalid/rest/v1/${path}`,
    },
    "@/lib/workspaceAuthorization": {
      requireContactInActiveAuthorizedWorkspace: async () => ({ workspace: { id: "workspace-1" } }),
    },
    "@/lib/dataDisclosureMetaExport": { CONFIRMED_CHAT_LEARNING_SCHEMA_STATE: schemaState },
    "@/lib/confirmedChatLearningDeletionVerification.mjs": { verifyConfirmedChatLearningContactDeletion },
    "@/lib/contactDeletionScope.mjs": contactDeletionScope,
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

// A fan can consist of several contact rows. Only stored links connect them.
async function loadTypeScript(path, deps, globals = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(await readFile(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, URL, URLSearchParams, FormData, ...globals, require: (name) => deps[name] ?? {} });
  return exports;
}

const freshAddress = await loadTypeScript("src/lib/freshAddress.ts", {}, { crypto });

const contact = (id, extra = {}) => ({
  id, workspace_id: "workspace-1", display_name: "Anna", handle: "@anna",
  source_platform: "instagram", status: "new", internal_notes: null, ...extra,
});
const mergedSource = (id, target, extra = {}) => contact(id, {
  status: "archived",
  internal_notes: `Alte Notiz\n\n[Archiviert] Zusammengeführt in Kontakt ${target}.`,
  ...extra,
});
const channelEntry = (id, target, extra = {}) => contact(id, {
  source_platform: "facebook",
  internal_notes: `[Kanaleintrag] Aus dem Zusammenführen in Kontakt ${target}.`,
  ...extra,
});

// The real action against a stateful fake database without the newer SQL.
async function fanDatabase(rows) {
  const state = { rows: [...rows], deleted: [], verified: [], failDelete: new Set(), busy: new Set(), pageSize: 2, reads: 0, failRead: 0, unconfirmed: new Set(), learning: [] };
  const fetchImpl = async (url, options = {}) => {
    const address = new URL(url);
    const resource = address.pathname.replace("/rest/v1/", "");
    const filter = (name) => address.searchParams.get(name)?.replace(/^eq\./u, "");
    if (resource === "rpc/delete_contact_with_meta_catchup") {
      return Response.json({ code: "PGRST202" }, { status: 404 });
    }
    if (resource === "meta_conversation_catchup_jobs") {
      return Response.json(state.busy.has(filter("contact_id")) ? [{ id: "job-1" }] : []);
    }
    if (resource === "creator_confirmed_chat_learning") {
      state.verified.push(filter("contact_id"));
      return Response.json(state.unconfirmed.has(filter("contact_id")) ? [{ proposal_id: "survivor" }] : []);
    }
    assert.equal(resource, "contacts");
    assert.equal(filter("workspace_id"), "workspace-1");
    const own = state.rows.filter((row) => row.workspace_id === filter("workspace_id"));
    if (options.method !== "DELETE") {
      state.reads += 1;
      if (state.failRead === state.reads) return Response.json({}, { status: 500 });
      const after = address.searchParams.get("id")?.replace(/^gt\./u, "") ?? "";
      const offset = Number(address.searchParams.get("offset") ?? 0);
      const page = own.filter((row) => row.id > after).sort((left, right) => (left.id < right.id ? -1 : 1))
        .slice(offset, offset + state.pageSize);
      state.onRead?.(state);
      return Response.json(page);
    }
    const id = filter("id");
    if (state.failDelete.has(id)) return Response.json({}, { status: 500 });
    const removed = own.filter((row) => row.id === id);
    state.rows = state.rows.filter((row) => !removed.includes(row));
    state.deleted.push(...removed.map((row) => row.id));
    return Response.json(removed);
  };
  const action = await loadTypeScript("src/app/fans/[id]/contextActions.ts", {
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": { redirect: (target) => { throw Object.assign(new Error("redirect"), { target }); } },
    "@/lib/freshAddress": freshAddress,
    "@/lib/supabase/config": {
      getSupabaseHeaders: () => ({}),
      getSupabaseRestUrl: (path) => `https://synthetic.invalid/rest/v1/${path}`,
    },
    "@/lib/workspaceAuthorization": {
      requireContactInActiveAuthorizedWorkspace: async (id) => {
        assert.ok(state.rows.some((row) => row.id === id && row.workspace_id === "workspace-1"), "not authorized");
        return { workspace: { id: "workspace-1" } };
      },
    },
    "@/lib/dataDisclosureMetaExport": { CONFIRMED_CHAT_LEARNING_SCHEMA_STATE: "preinstall" },
    "@/lib/confirmedChatLearningDeletionVerification.mjs": { verifyConfirmedChatLearningContactDeletion },
    "@/lib/contactDeletionScope.mjs": contactDeletionScope,
  }, {
    AbortSignal, fetch: fetchImpl, process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic-service-key" } },
  });
  // What the contact page puts into the form.
  state.confirmation = (contactId) => contactDeletionScope.planContactDeletion({
    contacts: state.rows, contactId, workspaceId: "workspace-1",
  });
  state.delete = async (contactId, confirmed = state.confirmation(contactId).ids, unverified = "") => {
    const formData = new FormData();
    formData.set("contact_id", contactId);
    formData.set("confirmed_ids", confirmed.join(","));
    formData.set("unverified_ids", unverified);
    return (await action.deleteContactAndCreatorData(formData).catch((error) => error)).target;
  };
  state.left = () => state.rows.map((row) => row.id).sort();
  return state;
}

test("a fan created with two channels stores the link and is deleted completely", async () => {
  const created = [];
  const actions = await loadTypeScript("src/app/fans/actions.ts", {
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": { redirect: () => {} },
    "@/lib/freshAddress": freshAddress,
    "@/lib/workspaceAuthorization": { requireActiveAuthorizedWorkspace: async () => ({ workspace: { id: "workspace-1" } }) },
    "@/lib/contactPlatform": { normalizePlatform: (value) => value },
    "@/lib/contactDeletionScope.mjs": contactDeletionScope,
    "@/lib/supabase/server": {
      createWorkspaceContactServer: async (input) => {
        const row = contact(`contact-${created.length + 1}`, {
          source_platform: input.sourcePlatform, internal_notes: input.internalNotes ?? null,
        });
        created.push(row);
        return { contact: row, error: null };
      },
    },
  });
  const formData = new FormData();
  formData.set("display_name", "Anna");
  formData.append("source_platforms", "instagram");
  formData.append("source_platforms", "facebook");
  await actions.createFan(formData);
  assert.equal(created.length, 2);

  for (const anchor of ["contact-1", "contact-2"]) {
    const database = await fanDatabase(created);
    assert.equal(await database.delete(anchor), "/fans?notice=contact_deleted");
    assert.deepEqual(database.left(), []);
    assert.deepEqual([...database.verified].sort(), ["contact-1", "contact-2"]);
  }
});

const mergedFan = () => [
  contact("target"),
  mergedSource("source", "target", { display_name: "Anni", handle: "@anni" }),
  mergedSource("older", "source"),
  channelEntry("channel", "target"),
  contact("stranger", { internal_notes: "Gleicher Name, anderer Mensch" }),
  contact("foreign", { workspace_id: "workspace-2", internal_notes: "[Kanaleintrag] Weiterer Kanal von Kontakt target." }),
];

test("a merged fan loses all linked rows; a namesake and another Workspace stay", async () => {
  for (const anchor of ["target", "channel"]) {
    const database = await fanDatabase(mergedFan());
    assert.equal(database.confirmation(anchor).ids.length, 4);
    assert.equal(database.confirmation(anchor).lookalikeCount, 1);
    assert.equal(await database.delete(anchor), "/fans?notice=contact_deleted_others_remain");
    assert.deepEqual(database.left(), ["foreign", "stranger"]);
    assert.equal(database.deleted.at(-1), anchor);
  }
  const namesake = await fanDatabase(mergedFan());
  assert.equal(await namesake.delete("stranger"), "/fans?notice=contact_deleted_others_remain");
  assert.deepEqual(namesake.left(), ["channel", "foreign", "older", "source", "target"]);
});

test("a partial failure is reported and the same button finishes the rest", async () => {
  for (const failing of ["target", "source", "older", "channel"]) {
    for (const reason of ["failDelete", "busy"]) {
      const database = await fanDatabase(mergedFan());
      database[reason].add(failing);
      const target = await database.delete("channel");
      assert.match(target, /^\/fans\/channel\?notice=contact_delete_(?:partial_)?failed/u, `${reason} ${failing}`);
      assert.ok(database.rows.some((row) => row.id === "channel") && database.rows.some((row) => row.id === failing));
      database[reason].clear();
      assert.equal(await database.delete("channel"), "/fans?notice=contact_deleted_others_remain");
      assert.deepEqual(database.left(), ["foreign", "stranger"], `${reason} ${failing}`);
    }
  }
});

test("nothing is deleted beyond the confirmed entries", async () => {
  const database = await fanDatabase(mergedFan());
  assert.match(await database.delete("target", ["target", "channel"]), /notice=contact_delete_changed_failed/u);
  assert.match(await database.delete("target", []), /notice=contact_delete_changed_failed/u);
  assert.deepEqual(database.deleted, []);
});

test("equal names, taken back sources and copied note lines are no link", async () => {
  const database = await fanDatabase([
    contact("target", {
      internal_notes: "Kontakt taken-back (Anna) wurde in diesen Kontakt zusammengeführt.\n[Kanaleintrag] Aus dem Zusammenführen in Kontakt other.",
    }),
    contact("taken-back", {
      status: "archived",
      internal_notes: "[Archiviert] Zusammengeführt in Kontakt target.\n\n[Archiviert] Kanal Instagram in der Fan-Bearbeitung abgewählt.",
    }),
    contact("active-again", { internal_notes: "[Archiviert] Zusammengeführt in Kontakt target." }),
    contact("other"),
  ]);
  assert.deepEqual([...database.confirmation("target").ids], ["target"]);
  assert.equal(database.confirmation("target").lookalikeCount, 3);
  // A channel entry that was merged elsewhere belongs to its merge target only.
  const moved = await fanDatabase([
    contact("first"), contact("second"),
    mergedSource("moved", "second", {
      internal_notes: "[Kanaleintrag] Aus dem Zusammenführen in Kontakt first.\n\n[Archiviert] Zusammengeführt in Kontakt second.",
    }),
  ]);
  assert.deepEqual([...moved.confirmation("first").ids], ["first"]);
  assert.deepEqual([...moved.confirmation("second").ids].sort(), ["moved", "second"]);
});

test("the Fans list opens the entry with the data, not the newer channel entry", () => {
  const target = contact("target", { internal_notes: "Kontakt source (Anna) wurde in diesen Kontakt zusammengeführt." });
  const entry = channelEntry("channel", "target");
  assert.equal(contactDeletionScope.pickPrimaryContact([entry, target]).id, "target");
  assert.equal(contactDeletionScope.pickPrimaryContact([entry, contact("plain")]).id, "plain");
  assert.equal(contactDeletionScope.pickPrimaryContact([entry]).id, "channel");
});

const trio = () => [contact("a"), channelEntry("b", "a"), channelEntry("c", "a")];

test("a confirmed entry that is no longer linked stops the deletion", async () => {
  const database = await fanDatabase(trio());
  const confirmed = [...database.confirmation("a").ids];
  database.rows[1].internal_notes = `Notiz\n${database.rows[1].internal_notes}`;
  assert.match(await database.delete("a", confirmed), /notice=contact_delete_changed_failed/u);
  assert.deepEqual(database.deleted, []);
});

test("paging by id misses no row when one disappears between two pages", async () => {
  const database = await fanDatabase([contact("a0"), contact("a1"), channelEntry("b", "z"), contact("z")]);
  database.onRead = (state) => {
    state.onRead = null;
    state.rows = state.rows.filter((row) => row.id !== "a0");
  };
  const rows = await contactDeletionScope.loadWorkspaceContactLinks({
    workspaceId: "workspace-1", headers: {}, tableUrl: "https://synthetic.invalid/rest/v1/contacts",
    fetchImpl: async (url) => {
      const after = url.searchParams.get("id")?.slice(3) ?? "";
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const page = database.rows.filter((row) => row.id > after).slice(offset, offset + 2);
      database.onRead?.(database);
      return Response.json(page);
    },
  });
  assert.deepEqual(rows.map((row) => row.id), ["a0", "a1", "b", "z"]);
});

test("success is reported only when a second read finds nothing linked or confirmed", async () => {
  // A further linked entry appears while the deletion runs.
  const appeared = await fanDatabase(trio());
  appeared.onRead = (state) => {
    if (state.reads === 3) state.rows.push(channelEntry("d", "b"));
  };
  assert.match(await appeared.delete("a"), /^\/fans\/d\?notice=contact_delete_partial_failed/u);

  const hidden = await fanDatabase(trio());
  hidden.onRead = (state) => {
    if (state.reads === 3) state.rows.push(mergedSource("d", "b"));
  };
  assert.match(await hidden.delete("a"), /notice=contact_delete_remaining_failed/u);

  const unreadable = await fanDatabase(trio());
  unreadable.pageSize = 10;
  unreadable.failRead = 3;
  assert.match(await unreadable.delete("a"), /notice=contact_delete_unchecked_failed/u);
});

test("unconfirmed learning data is checked again and blocks full success", async () => {
  const database = await fanDatabase(trio());
  database.unconfirmed.add("c");
  database.failDelete.add("a");
  const first = await database.delete("a");
  assert.match(first, /notice=contact_delete_partial_unverified_failed&r=[0-9a-f]{8}&unverified=c#/u);
  database.failDelete.clear();
  database.verified.length = 0;
  assert.match(await database.delete("a", undefined, "c"), /notice=contact_delete_verification_failed/u);
  assert.ok(database.verified.includes("c"));

  const later = await fanDatabase([contact("a")]);
  assert.equal(await later.delete("a", undefined, "c"), "/fans?notice=contact_deleted");
  assert.ok(later.verified.includes("c"));
});

test("the confirmation names every entry, points out other names and cuts long lists", () => {
  const rows = [contact("a"), ...Array.from({ length: 11 }, (_, index) => channelEntry(`b${index}`, "a")),
    mergedSource("x", "a", { display_name: "Berta\n- Fremd", handle: "12345678901234567" })];
  const plan = contactDeletionScope.planContactDeletion({ contacts: rows, contactId: "a", workspaceId: "workspace-1" });
  for (const [locale, other, archived, more] of [["de", "ANDERER NAME", "archiviert", "und 3 weitere"], ["en", "DIFFERENT NAME", "archived", "and 3 more"]]) {
    const text = contactDeletionScope.deletionConfirmation({ plan, locale, channelLabel: (value) => value });
    assert.match(text, new RegExp(`- Anna \\(@anna, instagram\\)\n- ${other}: Berta - Fremd \\(…234567, instagram, ${archived}\\)\n- Anna`, "u"));
    assert.ok(text.includes(more), text);
    assert.match(text, locale === "de" ? /\nZu löschende Einträge: 13\n/u : /\nEntries to be deleted: 13\n/u);
    assert.equal(text.split("\n").filter((line) => line.startsWith("- ")).length, 10);
  }
});

const linkedIds = (rows, contactId) =>
  contactDeletionScope.planContactDeletion({ contacts: rows, contactId, workspaceId: "workspace-1" });

test("a confirmed entry that was renamed and lost its note stops the deletion", async () => {
  const database = await fanDatabase(trio());
  const confirmed = [...database.confirmation("a").ids];
  Object.assign(database.rows[1], { display_name: "Neu", handle: null, internal_notes: null });
  assert.match(await database.delete("a", confirmed), /notice=contact_delete_changed_failed/u);
  assert.deepEqual(database.deleted, []);
});

test("unlinked entries with the same name or the same handle are counted, placeholders not", async () => {
  const database = await fanDatabase([
    contact("a"), channelEntry("b", "a"),
    contact("c", { handle: "@anders" }), contact("d", { handle: null }),
    contact("e", { display_name: "Bettina" }), contact("f", { source_platform: "tiktok" }),
  ]);
  assert.equal(database.confirmation("a").lookalikeCount, 4);
  assert.equal(await database.delete("a"), "/fans?notice=contact_deleted_others_remain");
  assert.deepEqual(database.left(), ["c", "d", "e", "f"]);
  for (const name of ["Website-Besucher", "Instagram Nutzer", "WhatsApp Kontakt"]) {
    const rows = [contact("a", { display_name: name, handle: null }), contact("b", { display_name: name, handle: null })];
    assert.equal(linkedIds(rows, "a").lookalikeCount, 0, name);
  }
});

test("a switched-off channel entry follows the rest of its fan into a merge", async () => {
  const retired = contact("a", { status: "archived", internal_notes: "[Archiviert] Kanal Instagram in der Fan-Bearbeitung abgewählt." });
  const moved = (id, target) => mergedSource(id, target, {
    internal_notes: `[Kanaleintrag] Weiterer Kanal von Kontakt a.\n\n[Archiviert] Zusammengeführt in Kontakt ${target}.`,
  });
  const database = await fanDatabase([retired, moved("b", "z"), contact("z")]);
  assert.equal(await database.delete("z"), "/fans?notice=contact_deleted");
  assert.deepEqual(database.left(), []);
  // Not while another entry of the fan is active, nor when it was split up.
  assert.deepEqual([...linkedIds([retired, moved("b", "z"), channelEntry("c", "a"), contact("z")], "z").ids].sort(), ["b", "z"]);
  assert.deepEqual([...linkedIds([retired, moved("b", "z"), moved("c", "y"), contact("y"), contact("z")], "z").ids].sort(), ["b", "z"]);
});

// The real server module with a recording fetch.
async function contactServer(fetchImpl, globals = {}, cookie = undefined) {
  return loadTypeScript("src/lib/supabase/server.ts", {
    "node:crypto": await import("node:crypto"),
    "next/headers": { cookies: async () => ({ get: () => cookie, getAll: () => [] }) },
    "@/lib/workspaceProcessingPolicy.mjs": { evaluateWorkspaceProcessingEntitlement: () => ({ allowed: true, reason: null }) },
    "@/lib/sourceContext": await loadTypeScript("src/lib/sourceContext.ts", {}, { URL }),
    "@/lib/messageAttachments": await loadTypeScript("src/lib/messageAttachments.ts", {}, { URL }),
    "@/lib/contactDeletionScope.mjs": contactDeletionScope,
    "@/lib/whatsappContactPhonePolicy.mjs": await import("../src/lib/whatsappContactPhonePolicy.mjs"),
    "@/lib/whatsappCloudSendPolicy.mjs": { isWhatsAppEnabledForWorkspace: () => false },
    "./config": {
      getSupabaseHeaders: () => ({}),
      getSupabaseRestUrl: (path) => `https://synthetic.invalid/rest/v1/${path}`,
    },
  }, {
    AbortSignal, Response, console, fetch: fetchImpl,
    process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic-service-key" } },
    ...globals,
  });
}

test("creating a contact stores the channel link", async () => {
  const posted = [];
  const server = await contactServer(async (url, options = {}) => {
    posted.push(JSON.parse(options.body));
    return Response.json([{ ...posted[0], id: "new" }]);
  });
  const note = contactDeletionScope.channelEntryNote("t");
  await server.createWorkspaceContactServer({ workspaceId: "workspace-1", displayName: "Anna", internalNotes: note });
  assert.equal(posted[0].internal_notes, note);
});

// A tiny PostgREST: eq and is.null filters on rows in memory.
function memoryRest(tables, fail = () => false) {
  const log = [];
  const fetchImpl = async (url, options = {}) => {
    const address = new URL(url);
    const table = address.pathname.split("/rest/v1/")[1];
    const method = options.method ?? "GET";
    const body = options.body ? JSON.parse(options.body) : null;
    log.push([method, table, body]);
    if (fail(method, table)) return Response.json({ message: "synthetic" }, { status: 500 });
    const rows = (tables[table] ??= []);
    if (method === "POST") {
      const row = { id: `new-${table}-${rows.length}`, ...body };
      rows.push(row);
      return Response.json([row]);
    }
    // followups?select=...,contacts!inner(id)&contacts.or=(status.is.null,status.neq.archived)
    const activeOnly = address.searchParams.get("contacts.or") === "(status.is.null,status.neq.archived)";
    if (activeOnly) assert.match(address.searchParams.get("select"), /,contacts!inner\(id\)$/u);
    address.searchParams.delete("contacts.or");
    const found = rows.filter((row) => !activeOnly ||
      (tables.contacts ?? []).some(({ id, status }) => id === row.contact_id && status !== "archived",
      )).filter((row) => [...address.searchParams].every(([key, value]) =>
      value.startsWith("eq.") ? String(row[key]) === value.slice(3) : value === "is.null" ? row[key] == null : true));
    if (method === "PATCH") for (const row of found) Object.assign(row, body);
    return method === "HEAD"
      ? new Response(null, { headers: { "content-range": `*/${found.length}` } })
      : Response.json(found);
  };
  return { fetchImpl, log };
}

test("bringing back restores the status and finishes after an error", async () => {
  for (const [status, back] of [["vip", "vip"], ["do_not_push", "do_not_push"], [null, "active"]]) {
    const tables = {
      contacts: [contact("a", { status })],
      conversations: [{ id: "c", workspace_id: "workspace-1", contact_id: "a", status: "open" }],
    };
    let broken = false;
    const server = await contactServer(memoryRest(tables, (method, table) => broken && method === "PATCH" && table === "conversations").fetchImpl);
    const input = { workspaceId: "workspace-1", contactId: "a" };
    assert.equal((await server.archiveWorkspaceContactServer(input)).error, null);
    assert.equal(tables.conversations[0].status, "archived");
    broken = true;
    assert.ok((await server.restoreWorkspaceContactServer(input)).error);
    assert.equal(tables.contacts[0].status, "archived");
    broken = false;
    assert.equal((await server.restoreWorkspaceContactServer(input)).error, null);
    assert.equal(tables.contacts[0].status, back);
    assert.equal(tables.conversations[0].status, "open");
  }
  const old = contact("b", { status: "archived", internal_notes: "[Archiviert] Kontakt wurde über FanMind archiviert." });
  assert.equal(contactDeletionScope.statusBeforeArchive(old), "active");
});

test("open follow-ups of an archived fan are hidden, kept and back with the fan", async () => {
  const followup = (id, contact_id, status) => ({ id, workspace_id: "workspace-1", contact_id, status });
  const tables = {
    contacts: [contact("a", { status: "vip" }), contact("b", { status: null })],
    followups: [followup("1", "a", "open"), followup("2", "a", "completed"), followup("3", "b", "open")],
  };
  const stored = structuredClone(tables.followups);
  const server = await contactServer(memoryRest(tables).fetchImpl, {}, { value: "synthetic-token" });
  const shown = async () => {
    const ids = async (result) => [...(await result).followups].map(({ id }) => id).join();
    const counts = await server.getFollowupCompletionCounts("workspace-1");
    return {
      open: await ids(server.getWorkspaceOpenFollowups("workspace-1")),
      list: await ids(server.getWorkspaceFollowups("workspace-1", "open")),
      done: await ids(server.getWorkspaceFollowups("workspace-1", "completed")),
      count: (await server.getOpenFollowupCount("workspace-1")).count,
      kpi: [counts.open, counts.completed].join(),
    };
  };
  const before = { open: "1,3", list: "1,3", done: "2", count: 2, kpi: "2,1" };
  assert.deepEqual(await shown(), before);
  for (const archive of [server.archiveWorkspaceContact, server.archiveWorkspaceContactServer]) {
    const input = { workspaceId: "workspace-1", contactId: "a" };
    assert.equal((await archive(input)).error, null);
    assert.deepEqual(await shown(), { open: "3", list: "3", done: "2", count: 1, kpi: "1,1" });
    assert.deepEqual(tables.followups, stored);
    assert.equal((await server.restoreWorkspaceContactServer(input)).error, null);
    assert.deepEqual(await shown(), before);
  }
});

test("a follow-up of an archived fan cannot be reopened", async () => {
  const followup = { id: "f", workspace_id: "workspace-1", contact_id: "a", status: "completed" };
  const fan = contact("a");
  const action = await loadTypeScript("src/app/fans/[id]/contextActions.ts", {
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": { redirect: (target) => { throw Object.assign(new Error("redirect"), { target }); } },
    "@/lib/freshAddress": { freshAddress: (path) => path },
    "@/lib/supabase/config": {
      getSupabaseHeaders: () => ({}),
      getSupabaseRestUrl: (path) => `https://synthetic.invalid/rest/v1/${path}`,
    },
    "@/lib/workspaceAuthorization": {
      requireContactInActiveAuthorizedWorkspace: async () => ({ workspace: { id: "workspace-1" }, contact: fan }),
    },
    "@/lib/contactDeletionScope.mjs": contactDeletionScope,
  }, { AbortSignal, fetch: memoryRest({ followups: [followup] }).fetchImpl, process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic-service-key" } } });
  const change = async (next, returnTo) => {
    const formData = new FormData();
    for (const [key, value] of Object.entries({ contact_id: "a", followup_id: "f", next_status: next, return_to: returnTo })) formData.set(key, value);
    return (await action.updateManualFollowupStatus(formData).catch((error) => error)).target;
  };
  fan.status = "archived";
  for (const returnTo of ["followups", "contact"]) {
    assert.equal(await change("open", returnTo), "/followups?notice=followup_fan_archived_failed&status=done");
    assert.equal(followup.status, "completed");
  }
  fan.status = "vip";
  assert.equal(await change("open", "followups"), "/followups?notice=followup_reopened&status=open");
  assert.equal(followup.status, "open");
});

test("an archived or merged contact is not archived again and a merged one not brought back", async () => {
  const rows = [mergedSource("a", "z"), contact("b", { status: "archived", internal_notes: "[Archiviert] Alt." })];
  const notes = rows.map((row) => row.internal_notes);
  const server = await contactServer(memoryRest({ contacts: rows }).fetchImpl, {}, { value: "synthetic-token" });
  for (const row of rows) {
    const input = { workspaceId: "workspace-1", contactId: row.id };
    assert.equal((await server.archiveWorkspaceContactServer(input)).error, null);
    assert.equal((await server.archiveWorkspaceContact(input)).error, null);
  }
  assert.deepEqual(rows.map((row) => row.internal_notes), notes);
  assert.equal(contactDeletionScope.mergedIntoId(rows[0]), "z");
  assert.ok((await server.restoreWorkspaceContactServer({ workspaceId: "workspace-1", contactId: "a" })).error);
});

test("new messages of a merged sender arrive at the fan that stays", async () => {
  const page = "1234567890", [first, second] = ["24681012141618", "13579111315171"];
  const inbox = `https://business.facebook.com/latest/inbox/messenger?asset_id=${page}`;
  const chat = (id, thread) => ({
    id, workspace_id: "workspace-1", contact_id: "z", source_platform: "facebook", status: "open",
    source_type: "facebook_messages", external_thread_id: thread, reply_target_url: inbox, source_url: null,
  });
  const tables = {
    workspaces: [{ id: "workspace-1", billing_status: "active", plan_id: "starter" }],
    contacts: [
      mergedSource("a", "m", { source_platform: "facebook", handle: second }),
      mergedSource("m", "z", { source_platform: "facebook" }),
      contact("z", { source_platform: "facebook", handle: first, internal_notes: "Kontakt m (Anna) wurde in diesen Kontakt zusammengeführt." }),
    ],
    conversations: [chat("c1", "t_first"), chat("c2", "t_second")],
  };
  const server = await contactServer(memoryRest(tables).fetchImpl);
  const receive = (messageType, extra) => server.createMetaWebhookConversationMessage({
    workspaceId: "workspace-1", senderId: second, pageId: page, sourcePlatform: "facebook",
    authorLabel: "Anna", content: "Hallo", messageType, ...extra,
  });
  const comment = await receive("comment", { sourceType: "facebook_comments", externalCommentId: "1_2", externalThreadId: "1:2" });
  assert.equal(comment.error, null);
  const dm = await receive("dm", { sourceType: "facebook_messages", externalMessageId: "m_1" });
  assert.equal(dm.error, null);
  assert.deepEqual(tables.conversation_messages.map((row) => [row.contact_id, row.external_thread_id]), [["z", "1:2"], ["z", `${page}:${second}`]]);
  assert.equal(tables.contacts.length, 3);
});

test("merging is offered only where the database function answers", async () => {
  for (const [message, available] of [
    ["contact_merge_invalid_request", true],
    ["Could not find the function public.merge_workspace_contacts in the schema cache", false],
    ["permission denied for function merge_workspace_contacts", false],
  ]) {
    const bodies = [];
    const server = await contactServer(async (url, options) => {
      assert.match(String(url), /rpc\/merge_workspace_contacts$/u);
      bodies.push(JSON.parse(options.body));
      return Response.json({ message }, { status: 400 });
    });
    assert.equal(await server.isContactMergeAvailable(), available, message);
    assert.equal(await server.isContactMergeAvailable(), available);
    // One question per cache time, and one that the function always refuses.
    assert.equal(bodies.length, 1);
    assert.deepEqual([bodies[0].p_workspace_id, bodies[0].p_target_contact_id, bodies[0].p_source_contact_ids], [null, null, []]);
  }
});

// The real list actions on rows in memory.
const fanIdentity = await loadTypeScript("src/lib/fanIdentity.ts", { "@/lib/contactDeletionScope.mjs": contactDeletionScope });
async function fanActions(rows, { failStatus = false, listsOn = true, failTagsOf = "" } = {}) {
  // What was read does not change with a later write.
  const copy = (row) => row && { ...row };
  const redirects = [];
  const writes = [];
  const patch = (input, change) => {
    const row = rows.find(({ id }) => id === input.contactId);
    Object.assign(row, change);
    writes.push([row.id, row.status]);
    return { contact: row, error: null };
  };
  const archive = async (input) => patch(input, { status: "archived" });
  const actions = await loadTypeScript("src/app/fans/actions.ts", {
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": { redirect: (address) => { redirects.push(address); } },
    "@/lib/freshAddress": freshAddress,
    "./filtering.mjs": await import("../src/app/fans/filtering.mjs"),
    "./fanLists.mjs": await import("../src/app/fans/fanLists.mjs"),
    "@/lib/featureSwitches": { isFeatureOn: (key) => key === "fanLists" && listsOn },
    "@/lib/workspaceAuthorization": { requireContactInActiveAuthorizedWorkspace: async () => ({ workspace: { id: "workspace-1" } }), requireActiveAuthorizedWorkspace: async () => ({ workspace: { id: "workspace-1" } }) },
    "@/lib/contactPlatform": { normalizePlatform: (value) => (value === "website" ? "manual" : value), formatPlatformLabel: (value) => value },
    "@/lib/contactDeletionScope.mjs": contactDeletionScope,
    "@/lib/fanIdentity": fanIdentity,
    "@/lib/contactMergePolicy.mjs": await import("../src/lib/contactMergePolicy.mjs"),
    "@/lib/supabase/server": {
      getWorkspaceContact: async (_, id) => ({ contact: copy(rows.find((row) => row.id === id)) ?? null, error: null }),
      getWorkspaceContacts: async () => ({ contacts: rows.filter(({ status }) => status !== "archived").map(copy), error: null }),
      getArchivedWorkspaceContacts: async () => ({ contacts: rows.filter(({ status }) => status === "archived").map(copy), error: null }),
      archiveWorkspaceContact: archive,
      archiveWorkspaceContactServer: archive,
      mergeWorkspaceContactsAtomic: async ({ targetContactId, sourceContactIds }) => {
        for (const id of sourceContactIds) {
          const row = rows.find((entry) => entry.id === id);
          // Like the database function: a repeat writes nothing, the target takes over a missing handle.
          if (contactDeletionScope.mergedIntoId(row)) continue;
          const target = rows.find((entry) => entry.id === targetContactId);
          target.handle ??= row.handle;
          Object.assign(row, { status: "archived", internal_notes: mergedSource(id, targetContactId).internal_notes });
          writes.push([id, "merged"]);
        }
        return { error: null };
      },
      updateWorkspaceContactStatusServer: async (input) =>
        failStatus ? { contact: null, error: { message: "x" } } : patch(input, { status: input.status }),
      updateContactInternalNotesServer: async (input) => patch(input, { internal_notes: input.internalNotes }),
      updateWorkspaceContactTags: async (input) =>
        input.contactId === failTagsOf
          ? { contact: null, error: { message: "failed" } }
          : patch(input, { tags: [...input.tags] }),
      restoreWorkspaceContactServer: async (input) => patch(input, { status: "active" }),
      updateWorkspaceContactServer: async (input) => patch(input, {
        display_name: input.displayName, handle: input.handle, summary: input.summary,
        source_platform: input.sourcePlatform,
        // Left out by the older cases, which look at other columns.
        ...(input.status ? { status: input.status } : {}),
        language: input.language, tags: input.tags,
      }),
      createWorkspaceContactServer: async (input) => {
        const row = contact(`new-${rows.length}`, {
          display_name: input.displayName, handle: input.handle,
          source_platform: input.sourcePlatform, internal_notes: input.internalNotes ?? null,
        });
        rows.push(row);
        return { contact: row, error: null };
      },
    },
  }, { console: { error: () => {} } });
  const send = async (name, fields) => {
    const formData = new FormData();
    for (const [key, value] of fields) formData.append(key, value);
    await actions[name](formData);
    return redirects[0];
  };
  return { send, writes };
}

test("editing a fan stores the link on a newly added channel entry", async () => {
  const rows = [contact("a", { source_platform: "instagram" })];
  const { send } = await fanActions(rows);
  await send("updateFan", [
    ["primary_contact_id", "a"], ["display_name", "Anna"], ["handle", rows[0].handle],
    ["source_platforms", "instagram"], ["source_platforms", "facebook"],
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].internal_notes, contactDeletionScope.channelEntryNote("a"));
});

test("editing a fan keeps sender ids, notes per channel and other fans of the same name", async () => {
  const sender = "178414000000000001";
  const rows = [
    contact("a", { display_name: "Anna", handle: sender, source_platform: "instagram", summary: "alt" }),
    contact("b", { display_name: "Anna", handle: sender, source_platform: "facebook", summary: "eigene Notiz" }),
    contact("other", { display_name: "Anna", handle: "@andere", source_platform: "instagram", summary: "fremd" }),
  ];
  const { send } = await fanActions(rows);
  const address = await send("updateFan", [
    ["primary_contact_id", "a"], ["display_name", "Anna Neu"], ["summary", "neu"],
    ["source_platforms", "instagram"], ["source_platforms", "facebook"],
  ]);
  assert.match(address, /notice=fan_updated&active=facebook%2Cinstagram&archived=0/u);
  assert.deepEqual(rows.map(({ display_name, handle, summary, status }) => [display_name, handle, summary, status === "archived"]), [
    ["Anna Neu", sender, "neu", false],
    ["Anna Neu", sender, "eigene Notiz", false],
    ["Anna", "@andere", "fremd", false],
  ]);
});

test("editing keeps the exact channel and refuses the status archived", async () => {
  const rows = [contact("a", { source_platform: "website" })];
  const fields = [["primary_contact_id", "a"], ["display_name", "Anna"], ["handle", "@anna"], ["source_platforms", "manual"]];
  await (await fanActions(rows)).send("updateFan", [...fields, ["status", "vip"]]);
  assert.equal(rows[0].source_platform, "website");
  const refused = await fanActions(rows);
  assert.match(await refused.send("updateFan", [...fields, ["status", " Archived "]]), /failed/u);
});

test("selecting a channel again brings its entry back instead of adding an empty one", async () => {
  const rows = [
    contact("a"),
    channelEntry("b", "a", { status: "archived", internal_notes: "[Kanaleintrag] Weiterer Kanal von Kontakt a.\n\n[Archiviert] Kanal facebook in der Fan-Bearbeitung abgewählt. (Status vorher: vip)" }),
    // Archived as a fan of its own: stays where it is.
    contact("c", { source_platform: "facebook", status: "archived", internal_notes: "[Archiviert] Kontakt wurde über FanMind archiviert." }),
  ];
  await (await fanActions(rows)).send("updateFan", [
    ["primary_contact_id", "a"], ["display_name", "Anna Neu"], ["handle", "@anna"], ["status", "active"],
    ["source_platforms", "instagram"], ["source_platforms", "facebook"],
  ]);
  assert.equal(rows.length, 3);
  assert.deepEqual([rows[1].status, rows[1].display_name, rows[2].status], ["active", "Anna Neu", "archived"]);
});

test("fans with the same name and no handle stay apart, only a stored link joins entries", () => {
  const { getFanGroupKey, indexContacts, countUniqueFans } = fanIdentity;
  const rows = [
    contact("a", { handle: null }),
    contact("b", { handle: " " }),
    channelEntry("a-facebook", "a", { handle: null }),
    // Merged into a channel entry: the link leads over two entries.
    channelEntry("a-tiktok", "a-facebook", { handle: null, source_platform: "tiktok" }),
    contact("c"), contact("d", { source_platform: "facebook" }),
  ];
  const known = indexContacts(rows);
  const keys = rows.map((row) => getFanGroupKey(row, known));
  assert.deepEqual([keys[2], keys[3]], [keys[0], keys[0]]);
  assert.notEqual(keys[0], keys[1]);
  // The same name with the same handle is still one fan.
  assert.equal(keys[4], keys[5]);
  assert.equal(countUniqueFans(rows), 3);
  // Linked entries stay together whatever their handles are, without the linked contact too.
  const handles = [contact("t", { handle: "@anna" }), channelEntry("t-fb", "t", { handle: null }), channelEntry("t-x", "t", { handle: "@other" }), contact("n", { handle: null })];
  assert.equal(countUniqueFans(handles), 2);
  assert.equal(countUniqueFans(handles.slice(1)), 2);
  const loop = [channelEntry("x", "y", { handle: null }), channelEntry("y", "x", { handle: null })];
  assert.equal(countUniqueFans(loop), 1);
});

test("editing, a new channel and notes of a fan without handle leave a namesake alone", async () => {
  const rows = [contact("a", { handle: null }), contact("b", { handle: null }), channelEntry("a-facebook", "a", { handle: null })];
  await (await fanActions(rows)).send("updateFan", [
    ["primary_contact_id", "a-facebook"], ["display_name", "Anna Neu"],
    ["source_platforms", "instagram"], ["source_platforms", "facebook"], ["source_platforms", "tiktok"],
  ]);
  assert.deepEqual(rows.map(({ display_name }) => display_name), ["Anna Neu", "Anna", "Anna Neu", "Anna Neu"]);
  assert.equal(rows[3].internal_notes, contactDeletionScope.channelEntryNote("a"));

  await (await fanActions(rows)).send("archiveFan", [["contact_id", "a"]]);
  assert.deepEqual(rows.map(({ status }) => status === "archived"), [true, false, true, true]);

  assert.equal(contactDeletionScope.keepChannelLink(rows[3], "Mag Musik"), `${contactDeletionScope.channelEntryNote("a")}\nMag Musik`);
  assert.equal(contactDeletionScope.keepChannelLink(rows[3], rows[3].internal_notes), rows[3].internal_notes);
  assert.equal(contactDeletionScope.keepChannelLink(rows[1], "Mag Musik"), "Mag Musik");
});

test("a merge of fans with different status keeps the chosen one and asks without a choice", async () => {
  const start = () => [
    contact("vip", { handle: null, status: "vip" }),
    contact("target", { handle: null, status: "new" }),
    channelEntry("target-facebook", "target", { handle: null, status: "new" }),
  ];
  const merge = async (rows, status, options) => {
    const run = await fanActions(rows, options);
    const address = await run.send("mergeFanContacts", [
      ["source_contact_id", "vip"], ["target_contact_id", "target"], ...(status ? [["merge_status", status]] : []),
    ]);
    return { address, writes: run.writes };
  };
  for (const status of [null, "active", "archived"]) {
    const refused = await merge(start(), status);
    assert.match(refused.address, /notice=contacts_merge_status_choice_failed/u);
    assert.deepEqual(refused.writes, []);
  }
  const vip = await merge(start(), "vip");
  assert.match(vip.address, /notice=contacts_merged&/u);
  assert.deepEqual(vip.writes, [["vip", "merged"], ["target", "vip"], ["target-facebook", "vip"]]);
  const kept = await merge(start(), "new");
  assert.match(kept.address, /notice=contacts_merged&/u);
  assert.deepEqual(kept.writes, [["vip", "merged"]]);
  const failed = await merge(start(), "vip", { failStatus: true });
  assert.match(failed.address, /notice=contacts_merged_status_failed/u);
  assert.deepEqual(failed.writes, [["vip", "merged"]]);
});

test("a target that takes over the handle keeps its channels in status, archive and a further merge", async () => {
  const rows = [
    contact("s", { status: "vip" }),
    contact("t", { handle: null }),
    channelEntry("t-fb", "t", { handle: null }),
    contact("u", { handle: null, display_name: "Anna U" }),
  ];
  const merge = async (source, target, status) =>
    (await fanActions(rows)).send("mergeFanContacts", [["source_contact_id", source], ["target_contact_id", target], ["merge_status", status]]);
  assert.match(await merge("s", "t", "vip"), /notice=contacts_merged&/u);
  assert.equal(rows[1].handle, "@anna");
  assert.equal(fanIdentity.countUniqueFans(rows.slice(1)), 2);
  assert.deepEqual(rows.map(({ status }) => status), ["archived", "vip", "vip", "new"]);

  const archived = rows.map((row) => ({ ...row }));
  await (await fanActions(archived)).send("archiveFan", [["contact_id", "t"]]);
  assert.deepEqual(archived.map(({ status }) => status), ["archived", "archived", "archived", "new"]);

  assert.match(await merge("t", "u", "vip"), /notice=contacts_merged&/u);
  assert.deepEqual(rows.map(({ status }) => status), ["archived", "archived", "archived", "vip"]);
});

test("a chosen status is never lost silently", async () => {
  const fields = (status) => [["source_contact_id", "s"], ["target_contact_id", "t"], ...(status ? [["merge_status", status]] : [])];
  // Archived by hand after the form was opened: the status before counts.
  const byHand = () => [
    contact("s", { handle: null, status: "archived", internal_notes: contactDeletionScope.archiveNoteLine("", "vip") }),
    contact("t", { handle: null }),
  ];
  const rows = byHand();
  assert.match(await (await fanActions(rows)).send("mergeFanContacts", fields("vip")), /notice=contacts_merged&/u);
  assert.equal(rows[1].status, "vip");
  const other = await fanActions(byHand());
  assert.match(await other.send("mergeFanContacts", fields("paused")), /notice=contacts_merge_status_choice_failed/u);
  assert.deepEqual(other.writes, []);

  // The form is sent again after the status could not be saved, or only in part.
  const again = [mergedSource("s", "t"), contact("t", { handle: null, status: "vip" }), channelEntry("t-fb", "t", { handle: null })];
  const failed = await fanActions(again, { failStatus: true });
  assert.match(await failed.send("mergeFanContacts", fields("vip")), /notice=contacts_merged_status_failed/u);
  // A value that FanMind does not know is not stored, and the notice says so.
  const unknown = await fanActions(again);
  assert.match(await unknown.send("mergeFanContacts", fields("quatsch")), /notice=contacts_merged_status_failed/u);
  assert.deepEqual(unknown.writes, []);
  const repeated = await fanActions(again);
  assert.match(await repeated.send("mergeFanContacts", fields("vip")), /notice=contacts_merged&/u);
  assert.deepEqual(repeated.writes, [["t-fb", "vip"]]);
});

test("editing one value leaves the other values of linked channels alone", async () => {
  const start = () => [
    contact("t", { handle: "@insta", language: "de", tags: ["Musik"] }),
    channelEntry("t-fb", "t", { handle: "@fb", language: "en", tags: ["Reise"], status: "vip", display_name: "Anna FB" }),
  ];
  const edit = async (change = {}) => {
    const rows = start();
    const form = { display_name: "Anna", shown_handle: "@insta", handle: "@insta", language: "de", status: "new", tags: "Reise, Musik", ...change };
    const address = await (await fanActions(rows)).send("updateFan", [
      ["primary_contact_id", "t"], ["source_platforms", "instagram"], ["source_platforms", "facebook"], ...Object.entries(form),
    ]);
    assert.match(address, /notice=fan_updated/u);
    return JSON.parse(JSON.stringify(rows.map(({ display_name, handle, language, status, tags }) => [display_name, handle, language, status, tags])));
  };
  const own = ["Anna", "@insta", "de", "new", ["Musik"]];
  const linked = ["Anna FB", "@fb", "en", "vip", ["Reise"]];
  assert.deepEqual(await edit(), [own, linked]);
  assert.deepEqual(await edit({ display_name: "Anna Neu" }), [["Anna Neu", ...own.slice(1)], ["Anna Neu", ...linked.slice(1)]]);
  // Only the shown handle changes; each channel can have its own.
  assert.deepEqual(await edit({ handle: "@insta2" }), [["Anna", "@insta2", "de", "new", ["Musik"]], linked]);
  // A changed value of the whole fan goes to every channel.
  assert.deepEqual((await edit({ status: "paused", tags: "Musik" })).map((row) => row.slice(3)), [["paused", ["Musik"]], ["paused", ["Musik"]]]);
});

test("names and handles in other scripts are told apart", () => {
  const people = [
    contact("a", { handle: "@安娜" }), contact("b", { handle: "@李娜" }),
    contact("c", { handle: "@anna安" }), contact("d", { handle: "@anna李" }),
    contact("e", { display_name: "Ольга", handle: "@team" }), contact("f", { display_name: "Ирина", handle: "@team" }),
    contact("g", { handle: "@anna.b" }), contact("h", { handle: "@anna_b" }), contact("i", { handle: "@annab" }),
    contact("j", { handle: "@könig" }), contact("k", { handle: "@konig" }),
  ];
  assert.equal(fanIdentity.countUniqueFans(people), people.length);
  // Only the leading @ and upper or lower case do not matter.
  for (const [handle, same] of [["@安娜", "安娜 "], ["@Anna.B", "anna.b"], ["@Ko\u0308nig", "@könig"]]) {
    assert.equal(fanIdentity.countUniqueFans([contact("x", { handle }), contact("y", { handle: same })]), 1, handle);
  }
  // Sender ids of a channel are always stored the same way.
  const sender = { handle: "178414000000000001" };
  assert.equal(fanIdentity.countUniqueFans([contact("x", sender), contact("y", { ...sender, source_platform: "facebook" })]), 1);
});

test("an outdated form saves nothing, and unchanged tags keep their spelling", async () => {
  const start = () => [
    contact("t", { handle: "@安娜", tags: ["VIP"] }),
    channelEntry("t-fb", "t", { handle: "@李娜", tags: ["vip", "Reise"] }),
  ];
  const edit = async (change) => {
    const rows = start();
    const run = await fanActions(rows);
    const address = await run.send("updateFan", [
      ["primary_contact_id", "t"], ["source_platforms", "instagram"], ["source_platforms", "facebook"],
      ...Object.entries({ display_name: "Anna Neu", shown_handle: "@安娜", handle: "@安娜", language: "de", status: "new", tags: "VIP, Reise", ...change }),
    ]);
    return { address, rows, writes: run.writes };
  };
  const renamed = await edit({});
  assert.deepEqual(renamed.rows.map(({ tags }) => [...tags]), [["VIP"], ["vip", "Reise"]]);
  const changed = await edit({ handle: "@neu" });
  assert.deepEqual(changed.rows.map(({ handle }) => handle), ["@neu", "@李娜"]);
  for (const shown_handle of ["@alt", ""]) {
    const outdated = await edit({ shown_handle, handle: "@neu" });
    assert.match(outdated.address, /notice=fan_form_outdated_failed/u);
    assert.deepEqual(outdated.writes, []);
  }
});

test("archiving takes every channel of the fan out of the list and bringing back returns them", async () => {
  const rows = [
    contact("a", { handle: "@anna", source_platform: "instagram" }),
    contact("b", { handle: "@anna", source_platform: "facebook" }),
    contact("other", { handle: "@andere" }),
  ];
  const archived = await fanActions(rows);
  assert.match(await archived.send("archiveFan", [["contact_id", "a"]]), /notice=contact_archived/u);
  assert.deepEqual(archived.writes, [["a", "archived"], ["b", "archived"]]);
  const restored = await fanActions(rows);
  assert.match(await restored.send("restoreFan", [["contact_id", "b"]]), /notice=fan_restored/u);
  assert.deepEqual(restored.writes, [["a", "active"], ["b", "active"]]);
  const missing = await fanActions(rows);
  assert.match(await missing.send("restoreFan", [["contact_id", "other"]]), /notice=fan_restore_failed/u);
  assert.deepEqual(missing.writes, []);
});

test("a chat longer than the row cap of the server shows its newest messages, oldest first", async () => {
  const stored = Array.from({ length: 5 }, (_, index) => ({ id: `m${index + 1}`, created_at: `2027-01-0${index + 1}T00:00:00Z` }));
  const server = await contactServer(async (url) => {
    const rows = new URL(url).searchParams.get("order") === "created_at.desc" ? stored.toReversed() : stored;
    return Response.json(rows.slice(0, 3));
  }, {}, { value: "synthetic-token" });
  const { messages } = await server.getContactConversationMessages("workspace-1", "a");
  assert.deepEqual(Array.from(messages, ({ id }) => id), ["m3", "m4", "m5"]);
});

test("the contact page gives up loading the entries after its time limit", async () => {
  const limits = [];
  const server = await contactServer(
    (url, options) => new Promise((resolve, reject) => {
      if (!options.signal) return resolve(Response.json([]));
      options.signal.throwIfAborted();
      options.signal.addEventListener("abort", () => reject(new Error("aborted")));
    }),
    { AbortSignal: { timeout: (milliseconds) => { limits.push(milliseconds); return AbortSignal.abort(); } } },
  );
  assert.equal(await server.getContactDeletionPlan("workspace-1", "a"), null);
  assert.deepEqual(limits, [8_000]);
});

async function deleteForm(deletionPlan) {
  const React = await import("react");
  const runtime = await import("react/jsx-runtime");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const forms = [];
  const calls = [];
  const spy = (create) => (type, props, key) => {
    if (type === "form") forms.push(props);
    return create(type, props, key);
  };
  const styles = { default: new Proxy({}, { get: (_, name) => String(name) }) };
  const panel = await (async () => {
    const exports = {};
    const deps = {
      react: React,
      "react/jsx-runtime": { ...runtime, jsx: spy(runtime.jsx), jsxs: spy(runtime.jsxs) },
      "../../dashboard/dashboard.module.css": styles,
      "./fan-detail.module.css": styles,
      "./fan-context-polish.module.css": styles,
      "@/components/FanMindFunctionIcon": { FanMindFunctionIcon: () => null },
      "./ManualSaveForm": { ManualSaveForm: () => null, FormTabActiveContext: ({ children }) => children },
      "@/lib/workspaceCopy": { wt: (_, text) => text },
      "@/lib/contactPlatform": { normalizePlatform: (value) => value, formatPlatformLabel: (value) => value },
      "@/lib/contactDeletionScope.mjs": contactDeletionScope,
      "./contextActions": { deleteContactAndCreatorData: "/delete" },
    };
    runInNewContext(ts.transpileModule(await readFile("src/app/fans/[id]/FanContextPanel.tsx", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, {
      exports, URLSearchParams,
      window: { alert: (text) => calls.push(["alert", text]), confirm: (text) => { calls.push(["confirm", text]); return false; } },
      require: (name) => deps[name] ?? {},
    });
    return exports.FanContextPanel;
  })();
  const markup = renderToStaticMarkup(React.createElement(panel, {
    contact: contact("a"), memories: [], followups: [], report: null, hasNewMessages: false,
    storedMessageCount: 0, locale: "de", readOnly: false, analysisGenerationEnabled: false,
    deletionPlan, unverifiedIds: "",
  }));
  let prevented = false;
  forms.find((form) => form.action === "/delete").onSubmit({ preventDefault: () => { prevented = true; } });
  return { markup, calls, prevented };
}

test("the delete form sends the confirmed entries and refuses without them", async () => {
  const loaded = await deleteForm(linkedIds(trio(), "a"));
  assert.match(loaded.markup, /name="confirmed_ids" value="c,b,a"/u);
  assert.equal(loaded.calls[0][0], "confirm");
  const missing = await deleteForm(null);
  assert.equal(missing.calls[0][0], "alert");
  assert.match(missing.calls[0][1], /Es wurde nichts gelöscht/u);
  assert.ok(missing.prevented);
});

test("several fans get or lose one tag, other tags and unselected fans stay", async () => {
  const fans = () => [
    contact("a", { display_name: "Anna", handle: "@anna", tags: ["VIP"] }),
    contact("a2", { display_name: "Anna", handle: "@anna", source_platform: "facebook", tags: ["konzert"] }),
    contact("b", { display_name: "Bert", handle: "@bert", tags: null }),
    contact("c", { display_name: "Cleo", handle: "@cleo", tags: ["Konzert"] }),
    contact("old", { display_name: "Alt", handle: "@alt", status: "archived", tags: [] }),
  ];
  const tags = (rows) => rows.map((row) => [...(row.tags ?? [])]);
  const form = (intent, ids, tag = " Konzert ") => [
    ["return_to", "/fans?list=new#fans-list"], ["tag", tag], ["intent", intent], ...ids.map((id) => ["contact_id", id]),
  ];

  let rows = fans();
  let actions = await fanActions(rows);
  assert.match(await actions.send("tagFans", form("add", ["a", "b"])), /^\/fans\?list=new&notice=fan_list_added/u);
  // Anna is on the list already, through her other channel.
  assert.deepEqual(tags(rows), [["VIP"], ["konzert"], ["Konzert"], ["Konzert"], []]);

  rows = fans();
  actions = await fanActions(rows);
  assert.match(await actions.send("tagFans", form("remove", ["a", "b"])), /notice=fan_list_removed/u);
  assert.deepEqual(tags(rows), [["VIP"], [], [], ["Konzert"], []]);

  // An archived or foreign entry is never written and the message says that something is missing.
  rows = fans();
  actions = await fanActions(rows);
  assert.match(await actions.send("tagFans", form("add", ["old", "foreign", "b"])), /notice=fan_list_failed/u);
  assert.deepEqual(actions.writes.map(([id]) => id), ["b"]);

  rows = fans();
  actions = await fanActions(rows, { failTagsOf: "b" });
  assert.match(await actions.send("tagFans", form("add", ["b"])), /notice=fan_list_failed/u);
});
