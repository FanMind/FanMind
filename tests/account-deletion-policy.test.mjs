import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  ACCOUNT_DELETION_CANCEL_PHRASE,
  ACCOUNT_DELETION_CONFIRMATION_PHRASE,
  AccountDeletionPolicyError,
  getAccountDeletionDeadline,
  isAccountDeletionCancellable,
  publicAccountDeletionStatus,
  requiresSubscriptionResolution,
  validateAccountDeletionCancellation,
  validateAccountDeletionRequest,
} from "../src/lib/accountDeletionPolicy.mjs";
import {
  MOBILE_ACCOUNT_DELETION_CANCEL_PHRASE,
  MOBILE_ACCOUNT_DELETION_CONFIRMATION_PHRASE,
  validateMobileAccountDeletionCancellation,
  validateMobileAccountDeletionConfirmation,
} from "../apps/mobile/src/lib/accountDeletionPolicy.mjs";
import {
  AccountDeletionProcessorError,
  assertValidArguments,
  CONTENT_SOURCES_PRODUCTION_SCHEMA_STATE,
  evaluateAccountDeletionEligibility,
  processAccountDeletion,
  persistOwnedWorkspaceInventory,
  recoverWorkspaceIdsForResume,
  resolvePendingCompletionNotification,
  workspaceSubscriptionRequiresResolution,
} from "../scripts/operations/process-account-deletion.mjs";

const REQUEST_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const WORKSPACE_ID = "33333333-3333-4333-8333-333333333333";
const ACCOUNT_EMAIL = "owner@example.com";
const SERVICE_KEY = "service-role-test-key-that-must-never-be-logged";
const HASH_SECRET = "account-deletion-hash-secret-at-least-32-bytes";

function makeProcessorFetch({ completionMailOk = true } = {}) {
  const calls = [];
  const deletionRequest = {
    id: REQUEST_ID,
    user_id: USER_ID,
    workspace_id: WORKSPACE_ID,
    notification_email: ACCOUNT_EMAIL,
    request_source: "mobile",
    status: "pending",
    requires_ownership_transfer: false,
    requires_subscription_resolution: false,
    requested_at: "2026-07-24T00:00:00.000Z",
    processing_deadline_at: "2026-08-23T00:00:00.000Z",
    processing_started_at: null,
    owned_workspace_ids: null,
  };
  let requestState = { ...deletionRequest };
  const mail = { ok: completionMailOk };

  const fetchImpl = async (url, init = {}) => {
    const value = String(url);
    const method = String(init.method ?? "GET").toUpperCase();
    calls.push({ url: value, method, body: init.body, headers: init.headers });

    if (value === "https://api.resend.com/emails") {
      return new Response(JSON.stringify({ id: "mail-test" }), {
        status: mail.ok ? 200 : 503,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (value.endsWith("/storage/v1/bucket/chat-characters")) {
      return new Response(JSON.stringify({ statusCode: "404", error: "Bucket not found", message: "Bucket not found" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (value.includes(`/auth/v1/admin/users/${USER_ID}`)) {
      if (method === "DELETE") {
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ id: USER_ID, email: ACCOUNT_EMAIL }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (value.includes("/rest/v1/rpc/begin_account_deletion_processing")) {
      return new Response(JSON.stringify([{
        request_id: REQUEST_ID,
        status: "processing",
        processing_started_at: "2026-07-24T12:00:00.000Z",
        owned_workspace_ids: [WORKSPACE_ID],
        requires_ownership_transfer: false,
        requires_subscription_resolution: false,
      }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (value.includes("/rest/v1/account_deletion_requests")) {
      if (method === "PATCH") {
        const body = JSON.parse(String(init.body ?? "{}"));
        requestState = { ...requestState, ...body };
        return new Response(
          JSON.stringify([{
            id: REQUEST_ID,
            status: requestState.status ?? "pending",
            processing_started_at: requestState.processing_started_at ?? null,
            owned_workspace_ids: requestState.owned_workspace_ids ?? null,
          }]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify([requestState]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (value.includes("/rest/v1/workspaces") && value.includes("owner_user_id=eq")) {
      return new Response(JSON.stringify(method === "GET" && !calls.some(
        (call) => call.method === "DELETE" && call.url.includes("/auth/v1/admin/users/"),
      ) ? [{ id: WORKSPACE_ID, owner_user_id: USER_ID, billing_status: "demo_free" }] : []), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (
      value.includes("/rest/v1/workspaces") ||
      value.includes("/rest/v1/workspace_members") ||
      value.includes("/rest/v1/profiles") ||
      value.includes("/rest/v1/")
    ) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    throw new Error(`unexpected_fetch:${method}:${value}`);
  };

  return { fetchImpl, calls, mail, getRequest: () => requestState };
}

const EXECUTION_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  FANMIND_ACCOUNT_DELETION_EXECUTION_ENABLED: "true",
  FANMIND_ACCOUNT_DELETION_HASH_SECRET: HASH_SECRET,
  RESEND_API_KEY: "resend-test-key-that-must-never-be-logged",
};

async function deleteWithFailedCompletionMail() {
  const mock = makeProcessorFetch({ completionMailOk: false });
  const lines = [];
  const result = await processAccountDeletion({
    env: EXECUTION_ENV,
    requestId: REQUEST_ID,
    execute: true,
    confirmation: REQUEST_ID,
    fetchImpl: mock.fetchImpl,
    log: () => undefined,
    now: new Date("2026-07-24T12:00:00.000Z"),
  });
  assert.equal(result.finalStatus, "completed_notification_pending");
  assert.equal(mock.getRequest().notification_email, ACCOUNT_EMAIL);
  assert.equal(mock.getRequest().user_id, null);
  const firstMail = mock.calls.find(
    (call) => call.url === "https://api.resend.com/emails",
  );
  mock.calls.length = 0;
  const resolve = (options) =>
    resolvePendingCompletionNotification({
      env: EXECUTION_ENV,
      requestId: REQUEST_ID,
      execute: true,
      confirmation: REQUEST_ID,
      fetchImpl: mock.fetchImpl,
      log: (line) => lines.push(String(line)),
      ...options,
    });
  return { ...mock, lines, resolve, firstMail };
}

// After the deletion only the mail provider and the request row may be touched.
function assertNoFurtherDeletion(calls) {
  for (const call of calls) {
    assert.notEqual(call.method, "DELETE");
    assert.ok(
      call.url === "https://api.resend.com/emails" ||
        call.url.includes("/rest/v1/account_deletion_requests?"),
      "unexpected call after completed deletion",
    );
  }
}

const mailCalls = (calls) =>
  calls.filter((call) => call.url === "https://api.resend.com/emails").length;

test("Web and Mobile require exact email and explicit destructive confirmation", () => {
  assert.deepEqual(
    validateAccountDeletionRequest(
      {
        emailConfirmation: " Owner@Example.com ",
        confirmation: ACCOUNT_DELETION_CONFIRMATION_PHRASE,
      },
      ACCOUNT_EMAIL,
      "web",
    ),
    {
      email: ACCOUNT_EMAIL,
      source: "web",
      confirmationVersion: "v1",
    },
  );

  assert.deepEqual(
    validateMobileAccountDeletionConfirmation(
      {
        emailConfirmation: ACCOUNT_EMAIL,
        confirmation: MOBILE_ACCOUNT_DELETION_CONFIRMATION_PHRASE,
      },
      ACCOUNT_EMAIL,
    ),
    { email: ACCOUNT_EMAIL },
  );

  assert.throws(
    () =>
      validateAccountDeletionRequest(
        {
          emailConfirmation: "other@example.com",
          confirmation: ACCOUNT_DELETION_CONFIRMATION_PHRASE,
        },
        ACCOUNT_EMAIL,
        "mobile",
      ),
    (error) =>
      error instanceof AccountDeletionPolicyError &&
      error.code === "email_confirmation_mismatch",
  );
  assert.throws(
    () =>
      validateMobileAccountDeletionConfirmation(
        {
          emailConfirmation: ACCOUNT_EMAIL,
          confirmation: "delete",
        },
        ACCOUNT_EMAIL,
      ),
    /confirmation_phrase_invalid/u,
  );
});

test("cancellation is explicit, request-bound and allowed only before processing", () => {
  assert.deepEqual(
    validateAccountDeletionCancellation({
      requestId: REQUEST_ID,
      confirmation: ACCOUNT_DELETION_CANCEL_PHRASE,
    }),
    { requestId: REQUEST_ID },
  );
  assert.deepEqual(
    validateMobileAccountDeletionCancellation({
      requestId: REQUEST_ID,
      confirmation: MOBILE_ACCOUNT_DELETION_CANCEL_PHRASE,
    }),
    { requestId: REQUEST_ID },
  );
  assert.equal(isAccountDeletionCancellable("pending"), true);
  assert.equal(isAccountDeletionCancellable("blocked"), true);
  assert.equal(isAccountDeletionCancellable("processing"), false);
  assert.throws(
    () =>
      validateAccountDeletionCancellation({
        requestId: "not-a-request-id",
        confirmation: ACCOUNT_DELETION_CANCEL_PHRASE,
      }),
    /request_id_invalid/u,
  );
});

test("deadline and public status expose no email, user id or provider details", () => {
  const requestedAt = new Date("2026-07-24T12:00:00.000Z");
  assert.equal(
    getAccountDeletionDeadline(requestedAt).toISOString(),
    "2026-08-23T12:00:00.000Z",
  );
  const status = publicAccountDeletionStatus({
    id: REQUEST_ID,
    user_id: USER_ID,
    notification_email: ACCOUNT_EMAIL,
    status: "blocked",
    requested_at: requestedAt.toISOString(),
    processing_deadline_at: "2026-08-23T12:00:00.000Z",
    requires_ownership_transfer: true,
    requires_subscription_resolution: false,
  });
  assert.deepEqual(status, {
    id: REQUEST_ID,
    status: "blocked",
    requestedAt: requestedAt.toISOString(),
    processingDeadlineAt: "2026-08-23T12:00:00.000Z",
    requiresOwnershipTransfer: true,
    requiresSubscriptionResolution: false,
    cancellable: true,
  });
  assert.doesNotMatch(JSON.stringify(status), /owner@example|22222222/u);
});

test("active or unresolved subscriptions block destructive processing", () => {
  const active = {
    stripe_subscription_id: "sub_test",
    billing_status: "active",
    subscription_effective_end_at: null,
  };
  const ended = {
    stripe_subscription_id: "sub_test",
    billing_status: "cancelled",
    subscription_effective_end_at: "2026-07-01T00:00:00.000Z",
  };
  assert.equal(requiresSubscriptionResolution(active), true);
  assert.equal(workspaceSubscriptionRequiresResolution(active), true);
  assert.equal(
    requiresSubscriptionResolution(ended, new Date("2026-07-24T00:00:00.000Z")),
    false,
  );
  assert.equal(
    workspaceSubscriptionRequiresResolution(
      ended,
      new Date("2026-07-24T00:00:00.000Z"),
    ),
    false,
  );
});

test("null historical Workspace stays valid only when the account owns no Workspace", async () => {
  const base = {
    request: {
      user_id: USER_ID,
      workspace_id: null,
      notification_email: ACCOUNT_EMAIL,
    },
    authUser: { id: USER_ID, email: ACCOUNT_EMAIL },
    config: { supabaseUrl: "https://example.supabase.co", serviceKey: SERVICE_KEY },
    fetchImpl: async () => new Response("[]", {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  };
  const noWorkspace = await evaluateAccountDeletionEligibility({
    ...base,
    workspaces: [],
  });
  assert.equal(noWorkspace.eligible, true);

  await assert.rejects(
    evaluateAccountDeletionEligibility({
      ...base,
      workspaces: [{ id: WORKSPACE_ID, owner_user_id: USER_ID, billing_status: "demo_free" }],
    }),
    (error) => error instanceof AccountDeletionProcessorError &&
      error.code === "request_workspace_mismatch",
  );
});

test("atomic processing RPC returns the authoritative owned Workspace inventory", async () => {
  const config = { supabaseUrl: "https://example.supabase.co", serviceKey: SERVICE_KEY };
  const secondWorkspace = "44444444-4444-4444-8444-444444444444";
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), method: String(init.method ?? "GET"), body: init.body });
    return new Response(JSON.stringify([{
      request_id: REQUEST_ID,
      status: "processing",
      processing_started_at: "2026-09-22T20:00:00.000Z",
      owned_workspace_ids: [WORKSPACE_ID, secondWorkspace],
      requires_ownership_transfer: false,
      requires_subscription_resolution: false,
    }]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const persisted = await persistOwnedWorkspaceInventory(
    fetchImpl,
    config,
    { id: REQUEST_ID, user_id: USER_ID },
  );
  assert.deepEqual(persisted.owned_workspace_ids, [WORKSPACE_ID, secondWorkspace]);
  assert.match(calls[0].url, /\/rest\/v1\/rpc\/begin_account_deletion_processing$/u);
  const body = JSON.parse(String(calls[0].body));
  assert.deepEqual(body, {
    p_request_id: REQUEST_ID,
    p_user_id: USER_ID,
  });
  assert.doesNotMatch(String(calls[0].body), new RegExp(WORKSPACE_ID, "u"));
});

test("durable blocked RPC result stays blocked and never becomes an inventory-shape error", async () => {
  const config = { supabaseUrl: "https://example.supabase.co", serviceKey: SERVICE_KEY };
  await assert.rejects(
    persistOwnedWorkspaceInventory(
      async () => new Response(JSON.stringify([{
        request_id: REQUEST_ID,
        status: "blocked",
        processing_started_at: null,
        owned_workspace_ids: null,
        requires_ownership_transfer: true,
        requires_subscription_resolution: false,
      }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
      config,
      { id: REQUEST_ID, user_id: USER_ID },
    ),
    (error) =>
      error instanceof AccountDeletionProcessorError &&
      error.code === "request_blocked",
  );

  await assert.rejects(
    persistOwnedWorkspaceInventory(
      async () => new Response(JSON.stringify([{
        request_id: REQUEST_ID,
        status: "blocked",
        processing_started_at: null,
        owned_workspace_ids: null,
        requires_ownership_transfer: false,
        requires_subscription_resolution: false,
      }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
      config,
      { id: REQUEST_ID, user_id: USER_ID },
    ),
    (error) =>
      error instanceof AccountDeletionProcessorError &&
      error.code === "workspace_inventory_persist_failed",
  );
});

test("workspace inventory contract absence fails before destructive account deletion", async () => {
  const { fetchImpl: baseFetch, calls } = makeProcessorFetch();
  const fetchImpl = async (url, init = {}) => {
    const value = String(url);
    const method = String(init.method ?? "GET").toUpperCase();
    if (
      method === "POST" &&
      value.includes("/rest/v1/rpc/begin_account_deletion_processing")
    ) {
      calls.push({ url: value, method, body: init.body });
      return new Response(JSON.stringify({
        code: "PGRST202",
        message: "Could not find the function public.begin_account_deletion_processing in the schema cache",
      }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    return baseFetch(url, init);
  };

  await assert.rejects(
    processAccountDeletion({
      env: {
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
        FANMIND_ACCOUNT_DELETION_EXECUTION_ENABLED: "true",
        FANMIND_ACCOUNT_DELETION_HASH_SECRET: HASH_SECRET,
      },
      requestId: REQUEST_ID,
      execute: true,
      confirmation: REQUEST_ID,
      fetchImpl,
      log: () => undefined,
      now: new Date("2026-07-24T12:00:00.000Z"),
    }),
    (error) => error instanceof AccountDeletionProcessorError &&
      error.code === "workspace_inventory_contract_unavailable",
  );
  assert.equal(
    calls.some((call) =>
      call.method === "DELETE" && call.url.includes("/auth/v1/admin/users/"),
    ),
    false,
  );
});

test("resume uses only persisted owned Workspace inventory and preserves all IDs", async () => {
  const config = { supabaseUrl: "https://example.supabase.co", serviceKey: SERVICE_KEY };
  const secondWorkspace = "44444444-4444-4444-8444-444444444444";
  const ids = await recoverWorkspaceIdsForResume(
    async () => new Response(JSON.stringify([{
      id: REQUEST_ID,
      owned_workspace_ids: [WORKSPACE_ID, secondWorkspace],
    }]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
    config,
    { id: REQUEST_ID },
  );
  assert.deepEqual(ids, [WORKSPACE_ID, secondWorkspace]);

  await assert.rejects(
    recoverWorkspaceIdsForResume(
      async () => new Response(JSON.stringify([{
        id: REQUEST_ID,
        owned_workspace_ids: null,
      }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
      config,
      { id: REQUEST_ID },
    ),
    (error) => error instanceof AccountDeletionProcessorError &&
      error.code === "workspace_inventory_missing",
  );
});

test("historical request Workspace permits transfer retry but never bypasses remaining owned-Workspace safety", async () => {
  const request = {
    user_id: USER_ID,
    workspace_id: WORKSPACE_ID,
    notification_email: ACCOUNT_EMAIL,
  };
  const authUser = { id: USER_ID, email: ACCOUNT_EMAIL };
  const calls = [];
  const fetchImpl = async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    if (url.pathname.endsWith("/workspace_members")) {
      if (url.searchParams.get("workspace_id") === `eq.${WORKSPACE_ID}`) {
        return new Response(JSON.stringify([{
          id: "membership-after-transfer",
          workspace_id: WORKSPACE_ID,
          user_id: USER_ID,
        }]), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    }
    throw new Error(`unexpected ${url}`);
  };
  const config = { supabaseUrl: "https://example.supabase.co", serviceKey: SERVICE_KEY };

  const transferred = await evaluateAccountDeletionEligibility({
    request, authUser, workspaces: [], fetchImpl, config,
  });
  assert.equal(transferred.eligible, true);
  assert.equal(transferred.ownedWorkspaceCount, 0);

  const remainingOwned = await evaluateAccountDeletionEligibility({
    request,
    authUser,
    workspaces: [{
      id: "44444444-4444-4444-8444-444444444444",
      owner_user_id: USER_ID,
      billing_status: "active",
      stripe_subscription_id: "sub_remaining",
    }],
    fetchImpl,
    config,
  });
  assert.equal(remainingOwned.eligible, false);
  assert.equal(remainingOwned.requiresSubscriptionResolution, true);
  assert.ok(calls.some((url) =>
    url.searchParams.get("workspace_id") === `eq.${WORKSPACE_ID}` &&
    url.searchParams.get("user_id") === `eq.${USER_ID}`,
  ));
});

test("an owned Workspace with another member remains blocked before transfer", async () => {
  const eligibility = await evaluateAccountDeletionEligibility({
    request: {
      user_id: USER_ID,
      workspace_id: WORKSPACE_ID,
      notification_email: ACCOUNT_EMAIL,
    },
    authUser: { id: USER_ID, email: ACCOUNT_EMAIL },
    workspaces: [{ id: WORKSPACE_ID, owner_user_id: USER_ID, billing_status: "demo_free" }],
    config: { supabaseUrl: "https://example.supabase.co", serviceKey: SERVICE_KEY },
    fetchImpl: async () => new Response(JSON.stringify([{ id: "other-member" }]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  });
  assert.equal(eligibility.eligible, false);
  assert.equal(eligibility.requiresOwnershipTransfer, true);
  assert.equal(eligibility.otherMemberCount, 1);
});

test("foreign or manipulated historical request Workspace fails closed", async () => {
  await assert.rejects(
    evaluateAccountDeletionEligibility({
      request: {
        user_id: USER_ID,
        workspace_id: "55555555-5555-4555-8555-555555555555",
        notification_email: ACCOUNT_EMAIL,
      },
      authUser: { id: USER_ID, email: ACCOUNT_EMAIL },
      workspaces: [],
      config: { supabaseUrl: "https://example.supabase.co", serviceKey: SERVICE_KEY },
      fetchImpl: async () => new Response("[]", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    }),
    (error) => error instanceof AccountDeletionProcessorError &&
      error.code === "request_workspace_mismatch",
  );
});

test("migration keeps the request queue service-role only, bounded and available after auth deletion", async () => {
  const source = await readFile(
    "supabase/migrations/20260724103000_account_deletion_requests.sql",
    "utf8",
  );
  assert.match(source, /create table if not exists public\.account_deletion_requests/u);
  assert.match(source, /alter table public\.account_deletion_requests enable row level security/u);
  assert.match(
    source,
    /revoke all on table public\.account_deletion_requests from public, anon, authenticated/u,
  );
  assert.match(
    source,
    /grant select, insert, update, delete on table public\.account_deletion_requests to service_role/u,
  );
  assert.match(source, /one_active_per_user/u);
  assert.match(source, /status in \('pending', 'blocked', 'processing'\)/u);
  assert.match(source, /processing_deadline_at <= requested_at \+ interval '31 days'/u);
  assert.match(source, /user_id uuid,/u);
  assert.doesNotMatch(source, /user_id uuid[^\n]*references auth\.users/u);
  assert.doesNotMatch(source, /create policy/u);
});

test("authenticated API accepts cookie or Mobile bearer sessions and returns stable errors only", async () => {
  const source = await readFile("src/app/api/account-deletion/route.ts", "utf8");
  assert.match(source, /getOptionalBearerAccessToken/u);
  assert.match(source, /getSupabaseServerUser\(accessToken\)/u);
  assert.match(source, /source: accessToken \? \("mobile" as const\) : \("web" as const\)/u);
  assert.match(source, /validateAccountDeletionRequest/u);
  assert.match(source, /validateAccountDeletionCancellation/u);
  assert.match(source, /isTemporaryDemoUser/u);
  assert.match(source, /Cache-Control": "private, no-store/u);
  assert.doesNotMatch(source, /response\.text\(|console\.(?:log|error)/u);
});

test("Mobile settings make deletion easy to find and accepted requests trigger secure local purge", async () => {
  const [settings, screen, client, authProvider] = await Promise.all([
    readFile("apps/mobile/app/(app)/settings.tsx", "utf8"),
    readFile("apps/mobile/app/(app)/account-deletion.tsx", "utf8"),
    readFile("apps/mobile/src/lib/accountDeletion.ts", "utf8"),
    readFile("apps/mobile/src/providers/AuthProvider.tsx", "utf8"),
  ]);
  assert.match(settings, /Account und Daten löschen/u);
  assert.match(settings, /account-deletion/u);
  assert.match(screen, /requestAccountDeletion/u);
  assert.match(screen, /await signOut\(\)/u);
  assert.match(screen, /MOBILE_ACCOUNT_DELETION_CONFIRMATION_PHRASE/u);
  assert.match(screen, /https:\/\/fanmind\.ch\/account-deletion/u);
  assert.match(client, /Authorization: `Bearer \$\{accessToken\}`/u);
  assert.match(authProvider, /clearSecureLocalStorage/u);
  assert.doesNotMatch(
    `${settings}\n${screen}\n${client}`,
    /SUPABASE_SERVICE_ROLE_KEY|RESEND_API_KEY|STRIPE_SECRET_KEY/u,
  );
});

test("public Web resource links directly into the authenticated deletion flow", async () => {
  const [publicPage, protectedPage, profileSettings] = await Promise.all([
    readFile("src/app/account-deletion/page.tsx", "utf8"),
    readFile("src/app/settings/account-deletion/page.tsx", "utf8"),
    readFile("src/app/settings/AccountSections.tsx", "utf8"),
  ]);
  assert.match(publicPage, /FanMind-Konto vollständig löschen/u);
  assert.match(publicPage, /returnTo=%2Fsettings%2Faccount-deletion/u);
  assert.match(publicPage, /30 Tagen/u);
  assert.match(protectedPage, /getSupabaseServerUser/u);
  assert.match(protectedPage, /AccountDeletionClient/u);
  // The Threads hint follows the real connection and can never block the deletion.
  assert.match(protectedPage, /getConnectedSocialChannels\([^;]+\.catch\(\(\) => \[\]\)/u);
  assert.match(protectedPage, /threadsConnected=\{connectedChannels\.includes\("threads"\)\}/u);
  assert.match(profileSettings, /href="\/settings\/account-deletion"/u);
});

test("manual processor defaults to redacted dry-run and performs no deletion", async () => {
  const { fetchImpl, calls } = makeProcessorFetch();
  const lines = [];
  const result = await processAccountDeletion({
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    },
    requestId: REQUEST_ID,
    fetchImpl,
    log: (line) => lines.push(String(line)),
    now: new Date("2026-07-24T12:00:00.000Z"),
  });
  assert.equal(result.executed, false);
  assert.equal(result.eligibility.eligible, true);
  assert.equal(
    calls.some(
      (call) =>
        call.method === "DELETE" && call.url.includes("/auth/v1/admin/users/"),
    ),
    false,
  );
  const output = lines.join("\n");
  assert.match(output, /ACCOUNT_DELETION_MODE=dry_run/u);
  assert.match(output, /ACCOUNT_DELETION_RESULT=dry_run_success/u);
  assert.doesNotMatch(output, new RegExp(ACCOUNT_EMAIL, "u"));
  assert.doesNotMatch(output, new RegExp(USER_ID, "u"));
  assert.doesNotMatch(output, new RegExp(SERVICE_KEY, "u"));
});

test("manual processor requires both execution gate and exact request confirmation", async () => {
  const { fetchImpl, calls } = makeProcessorFetch();
  await assert.rejects(
    () =>
      processAccountDeletion({
        env: {
          NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
          FANMIND_ACCOUNT_DELETION_EXECUTION_ENABLED: "false",
        },
        requestId: REQUEST_ID,
        execute: true,
        confirmation: REQUEST_ID,
        fetchImpl,
        log: () => undefined,
      }),
    (error) =>
      error instanceof AccountDeletionProcessorError &&
      error.code === "execution_gate_disabled",
  );
  assert.equal(
    calls.some(
      (call) =>
        call.method === "DELETE" && call.url.includes("/auth/v1/admin/users/"),
    ),
    false,
  );
});

test("explicit eligible execution deletes only through Supabase Admin and retains a pseudonymous completion record", async () => {
  const { fetchImpl, calls } = makeProcessorFetch();
  const lines = [];
  const result = await processAccountDeletion({
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      FANMIND_ACCOUNT_DELETION_EXECUTION_ENABLED: "true",
      FANMIND_ACCOUNT_DELETION_HASH_SECRET: HASH_SECRET,
      RESEND_API_KEY: "resend-test-key-that-must-never-be-logged",
      FANMIND_NOTIFICATION_FROM: "FanMind <noreply@example.com>",
    },
    requestId: REQUEST_ID,
    execute: true,
    confirmation: REQUEST_ID,
    fetchImpl,
    log: (line) => lines.push(String(line)),
    now: new Date("2026-07-24T12:00:00.000Z"),
  });
  assert.equal(result.executed, true);
  assert.equal(result.finalStatus, "completed");
  const authDeletes = calls.filter(
    (call) =>
      call.method === "DELETE" && call.url.includes("/auth/v1/admin/users/"),
  );
  assert.equal(authDeletes.length, 1);
  for (const table of [
    "contacts",
    "conversations",
    "conversation_messages",
    "contact_ai_profiles",
    "creators",
    "creator_voice_profiles",
    "creator_sales_playbooks",
    "creator_commercial_events",
  ]) {
    assert.ok(
      calls.some(
        (call) =>
          call.method === "GET" &&
          call.url.includes(`/rest/v1/${table}?`) &&
          call.url.includes(`workspace_id=eq.${WORKSPACE_ID}`),
      ),
      `post-delete verification must cover ${table}`,
    );
  }
  const completionPatch = calls
    .filter(
      (call) =>
        call.method === "PATCH" &&
        call.url.includes("/rest/v1/account_deletion_requests"),
    )
    .map((call) => JSON.parse(String(call.body ?? "{}")))
    .find((body) => body.status === "completed");
  assert.ok(completionPatch);
  assert.equal(completionPatch.user_id, null);
  assert.equal(completionPatch.workspace_id, null);
  assert.equal(completionPatch.owned_workspace_ids, null);
  assert.equal(completionPatch.notification_email, null);
  assert.match(completionPatch.user_reference_hash, /^[0-9a-f]{64}$/u);
  const output = lines.join("\n");
  assert.match(output, /ACCOUNT_DELETION_RESULT=completed/u);
  assert.doesNotMatch(output, new RegExp(ACCOUNT_EMAIL, "u"));
  assert.doesNotMatch(output, new RegExp(USER_ID, "u"));
  assert.doesNotMatch(output, new RegExp(HASH_SECRET, "u"));
});

test("deployment installs the processor but no timer or automatic execution exists", async () => {
  const [deploy, processor] = await Promise.all([
    readFile(".github/workflows/deploy-fanmind.yml", "utf8"),
    readFile("scripts/operations/process-account-deletion.mjs", "utf8"),
  ]);
  assert.match(deploy, /process-account-deletion\.mjs/u);
  assert.doesNotMatch(deploy, /process-account-deletion\.mjs --execute/u);
  assert.doesNotMatch(deploy, /fanmind-account-deletion\.timer/u);
  assert.match(processor, /PROCESSABLE_STATUSES = new Set\(\["pending", "blocked", "processing"\]\)/u);
  assert.match(processor, /FANMIND_ACCOUNT_DELETION_EXECUTION_ENABLED/u);
  assert.match(processor, /confirmation !== requestId/u);
  assert.match(processor, /createHmac\("sha256"/u);
});

test("failed completion mail can be retried without a second deletion and then clears the address", async () => {
  const { calls, mail, getRequest, lines, resolve, firstMail } =
    await deleteWithFailedCompletionMail();
  const completedAt = getRequest().completed_at;
  const hash = getRequest().user_reference_hash;

  const failed = await resolve({ action: "retry" });
  assert.equal(failed.finalStatus, "completed_notification_pending");
  assert.equal(getRequest().status, "completed_notification_pending");
  assert.equal(getRequest().notification_email, ACCOUNT_EMAIL);
  assert.equal(getRequest().last_error_code, "mail_delivery_failed");

  mail.ok = true;
  const sent = await resolve({ action: "retry" });
  assert.equal(sent.finalStatus, "completed");
  assert.equal(getRequest().status, "completed");
  assert.equal(getRequest().notification_email, null);
  assert.ok(getRequest().completion_notification_sent_at);
  assert.equal(getRequest().last_error_code, null);
  assert.equal(getRequest().completed_at, completedAt);
  assert.equal(getRequest().user_reference_hash, hash);
  assert.equal(mailCalls(calls), 2);

  // Same key and byte-identical payload, otherwise the provider rejects it.
  for (const call of calls.filter((entry) => entry.url === firstMail.url)) {
    assert.equal(
      call.headers["Idempotency-Key"],
      `account-deletion-completion/${REQUEST_ID}`,
    );
    assert.deepEqual(call.headers, firstMail.headers);
    assert.equal(call.body, firstMail.body);
  }

  const patches = calls.filter((call) => call.method === "PATCH");
  assert.equal(patches.length, 2);
  for (const patch of patches) {
    const query = new URL(patch.url).searchParams;
    assert.equal(query.get("id"), `eq.${REQUEST_ID}`);
    assert.equal(query.get("status"), "eq.completed_notification_pending");
    assert.equal(query.get("user_id"), "is.null");
  }

  await assert.rejects(resolve({ action: "retry" }), /notification_not_pending/u);
  assert.equal(mailCalls(calls), 2);
  assertNoFurtherDeletion(calls);
  assert.doesNotMatch(
    lines.join("\n"),
    new RegExp([ACCOUNT_EMAIL, USER_ID, SERVICE_KEY, HASH_SECRET, hash].join("|"), "u"),
  );
});

test("permanently failing completion mail can be closed deliberately without mail and clears the address", async () => {
  const { calls, getRequest, resolve } = await deleteWithFailedCompletionMail();
  const result = await resolve({ action: "close" });
  assert.equal(result.finalStatus, "completed");
  assert.equal(getRequest().status, "completed");
  assert.equal(getRequest().notification_email, null);
  assert.equal(getRequest().completion_notification_sent_at, null);
  assert.equal(getRequest().last_error_code, "completion_notification_abandoned");
  assert.equal(mailCalls(calls), 0);
  assertNoFurtherDeletion(calls);
});

test("pending notification actions keep dry-run default and every execution gate", async () => {
  const { calls, getRequest, resolve } = await deleteWithFailedCompletionMail();
  for (const action of ["retry", "close"]) {
    const dryRun = await resolve({ action, execute: false, confirmation: null });
    assert.equal(dryRun.executed, false);
    await assert.rejects(
      resolve({ action, confirmation: null }),
      /execution_confirmation_invalid/u,
    );
    await assert.rejects(
      resolve({
        action,
        env: { ...EXECUTION_ENV, FANMIND_ACCOUNT_DELETION_EXECUTION_ENABLED: "false" },
      }),
      /execution_gate_disabled/u,
    );
  }
  await assert.rejects(resolve({ action: "other" }), /notification_action_invalid/u);
  assert.equal(getRequest().notification_email, ACCOUNT_EMAIL);
  assert.ok(calls.every((call) => call.method === "GET"));
});

test("pending notification actions refuse a request whose account is not deleted yet", async () => {
  const { fetchImpl, calls } = makeProcessorFetch();
  for (const action of ["retry", "close"]) {
    await assert.rejects(
      resolvePendingCompletionNotification({
        env: EXECUTION_ENV,
        requestId: REQUEST_ID,
        action,
        execute: true,
        confirmation: REQUEST_ID,
        fetchImpl,
        log: () => undefined,
      }),
      /notification_not_pending/u,
    );
  }
  assert.ok(calls.every((call) => call.method === "GET"));
});

test("the deletion path itself still refuses a finished request", async () => {
  const { fetchImpl, calls } = await deleteWithFailedCompletionMail();
  await assert.rejects(
    processAccountDeletion({
      env: EXECUTION_ENV,
      requestId: REQUEST_ID,
      execute: true,
      resume: true,
      confirmation: REQUEST_ID,
      fetchImpl,
      log: () => undefined,
    }),
    /request_not_processable/u,
  );
  assert.ok(calls.every((call) => call.method === "GET"));
});

test("command line accepts both documented spellings and rejects everything else", () => {
  for (const args of [
    [],
    ["--request-id", REQUEST_ID],
    [`--request-id=${REQUEST_ID}`, "--execute", `--confirm=${REQUEST_ID}`, "--resume"],
    ["--env-file", "synthetic", "--request-id", REQUEST_ID, "--retry-notification", "--execute", "--confirm", REQUEST_ID],
    ["--env-file=synthetic=1", "--close-without-notification"],
  ]) {
    assert.doesNotThrow(() => assertValidArguments(args));
  }
  for (const args of [
    ["--retry-notification=true"],
    ["--retry-notification="],
    ["--close-without-notification=true"],
    ["--execute=false"],
    ["--resume=true"],
    ["--retry-notifications"],
    ["--Retry-Notification"],
    ["-execute"],
    ["--retry-notification", "true"],
    [REQUEST_ID],
    [""],
    ["--"],
    ["--request-id"],
    ["--request-id="],
    ["--request-id", "--execute"],
    ["--confirm=--execute"],
    ["--execute", "--execute"],
    [`--request-id=${REQUEST_ID}`, "--request-id", REQUEST_ID],
  ]) {
    assert.throws(
      () => assertValidArguments(args),
      /arguments_invalid/u,
      JSON.stringify(args),
    );
  }
});

test("real command line stops invalid switches before any read and reports a failed retry by exit code", () => {
  const envText = Object.entries(EXECUTION_ENV)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const row = {
    id: REQUEST_ID,
    user_id: null,
    notification_email: ACCOUNT_EMAIL,
    status: "completed_notification_pending",
    completed_at: "2026-07-24T12:00:00.000Z",
    user_reference_hash: "a".repeat(64),
  };
  // Replaces the env file and the network inside the child process.
  const run = (mailStatus, ...args) => {
    const preload = `
      import fs from "node:fs";
      import { syncBuiltinESMExports } from "node:module";
      const realReadFile = fs.promises.readFile;
      // Node 22 also loads modules through this function, so those reads pass through.
      fs.promises.readFile = async (file, ...rest) => { if (String(file).endsWith(".mjs")) return realReadFile(file, ...rest); console.log("ENV_READ"); return ${JSON.stringify(envText)}; };
      syncBuiltinESMExports();
      globalThis.fetch = async (url, init = {}) => {
        console.log("CALL " + (init.method ?? "GET") + " " + new URL(url).pathname);
        return String(url) === "https://api.resend.com/emails"
          ? new Response("{}", { status: ${mailStatus} })
          : new Response(${JSON.stringify(JSON.stringify([row]))});
      };`;
    return spawnSync(
      process.execPath,
      [
        "--import",
        `data:text/javascript,${encodeURIComponent(preload)}`,
        "scripts/operations/process-account-deletion.mjs",
        `--request-id=${REQUEST_ID}`,
        "--execute",
        `--confirm=${REQUEST_ID}`,
        ...args,
      ],
      {
        encoding: "utf8",
        timeout: 30_000,
        env: { ...process.env, FANMIND_ENV_FILE: "synthetic" },
      },
    );
  };

  const invalid = run(200, "--retry-notification=true");
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /ACCOUNT_DELETION_FATAL=arguments_invalid/u);
  assert.equal(invalid.stdout, "");

  const conflict = run(200, "--retry-notification", "--resume");
  assert.equal(conflict.status, 1);
  assert.match(conflict.stderr, /ACCOUNT_DELETION_FATAL=arguments_conflict/u);
  assert.equal(conflict.stdout, "");

  const failed = run(503, "--retry-notification");
  assert.equal(failed.status, 1);
  assert.equal(failed.stderr, "");
  assert.match(failed.stdout, /ACCOUNT_DELETION_RESULT=completed_notification_pending/u);

  const sent = run(200, "--retry-notification");
  assert.equal(sent.status, 0);
  assert.match(sent.stdout, /ACCOUNT_DELETION_RESULT=completed\r?\n/u);

  for (const result of [failed, sent]) {
    assert.match(result.stdout, /ENV_READ/u);
    assert.doesNotMatch(result.stdout, /CALL DELETE|\/auth\/|\/rpc\//u);
  }
});

// Runs the real processor; `answer` replaces the REST reply for chosen reads.
async function runDeletionWithReads(answer) {
  const mock = makeProcessorFetch();
  const run = () =>
    processAccountDeletion({
      env: EXECUTION_ENV,
      requestId: REQUEST_ID,
      execute: true,
      confirmation: REQUEST_ID,
      fetchImpl: async (url, init = {}) => {
        const override =
          (init.method ?? "GET") === "GET" ? answer(new URL(String(url))) : null;
        if (!override) return mock.fetchImpl(url, init);
        mock.calls.push({ url: String(url), method: "GET" });
        return new Response(JSON.stringify(override.body), {
          status: override.status,
          headers: { "Content-Type": "application/json" },
        });
      },
      log: () => undefined,
      now: new Date("2026-07-24T12:00:00.000Z"),
    });
  return { ...mock, run };
}

const WHATSAPP_TABLES = [
  "whatsapp_cloud_send_requests",
  "whatsapp_cloud_webhook_receipts",
];
const onTable = (name, reply) => (url) =>
  url.pathname === `/rest/v1/${name}` ? reply : null;
const denied = (table) => ({
  status: 403,
  body: { code: "42501", message: `permission denied for table ${table}` },
});

test("post-delete verification covers both WhatsApp tables for every owned Workspace", async () => {
  const { run, calls } = await runDeletionWithReads(
    onTable("whatsapp_cloud_webhook_receipts", denied("whatsapp_cloud_webhook_receipts")),
  );
  assert.equal((await run()).finalStatus, "completed");
  for (const table of WHATSAPP_TABLES) {
    assert.ok(
      calls.some((call) =>
        call.url.includes(`/rest/v1/${table}?select=workspace_id&workspace_id=eq.${WORKSPACE_ID}`),
      ),
      `post-delete verification must cover ${table}`,
    );
  }
});

test("WhatsApp tables that are not installed do not block the deletion", async () => {
  const { run } = await runDeletionWithReads((url) =>
    url.pathname.startsWith("/rest/v1/whatsapp_")
      ? { status: 404, body: { code: "PGRST205", message: "Could not find the table in the schema cache" } }
      : null,
  );
  assert.equal((await run()).finalStatus, "completed");
});

test("remaining WhatsApp rows, unexpected denials and a surviving Workspace fail the proof", async () => {
  const failures = [
    ...WHATSAPP_TABLES.map((table) =>
      onTable(table, { status: 200, body: [{ workspace_id: WORKSPACE_ID }] }),
    ),
    // Only the receipts table is closed by design.
    onTable("whatsapp_cloud_send_requests", denied("whatsapp_cloud_send_requests")),
    onTable("contacts", denied("contacts")),
    onTable("whatsapp_cloud_webhook_receipts", {
      status: 403,
      body: { code: "42501", message: "permission denied for schema public" },
    }),
    onTable("whatsapp_cloud_webhook_receipts", { status: 500, body: {} }),
    (url) =>
      url.pathname === "/rest/v1/workspaces" && url.searchParams.has("id")
        ? { status: 200, body: [{ id: WORKSPACE_ID }] }
        : null,
  ];
  for (const failure of failures) {
    const { run, getRequest, calls } = await runDeletionWithReads(failure);
    await assert.rejects(run, /deletion_verification_failed/u);
    assert.notEqual(getRequest().status, "completed");
    assert.equal(calls.some((call) => call.url === "https://api.resend.com/emails"), false);
  }
});

test("the Meta send log is covered by the post-delete verification", async () => {
  const table = "meta_reply_send_requests";
  const missing = await runDeletionWithReads(
    onTable(table, { status: 404, body: { code: "PGRST205", message: "Could not find the table in the schema cache" } }),
  );
  assert.equal((await missing.run()).finalStatus, "completed");
  for (const failure of [
    onTable(table, { status: 200, body: [{ workspace_id: WORKSPACE_ID }] }),
    onTable(table, denied(table)),
    (url) =>
      url.pathname === `/rest/v1/${table}` && url.searchParams.get("created_by") === `eq.${USER_ID}`
        ? { status: 200, body: [{ id: WORKSPACE_ID }] }
        : null,
  ]) {
    const { run, getRequest } = await runDeletionWithReads(failure);
    await assert.rejects(run, /deletion_verification_failed/u);
    assert.notEqual(getRequest().status, "completed");
  }
});

test("a send log row that still names the deleted account fails the proof", async () => {
  // The Workspace changed owner, so only the author filter can find the row.
  const byAuthor = (reply) => (url) =>
    url.pathname === "/rest/v1/whatsapp_cloud_send_requests" &&
    url.searchParams.get("created_by") === `eq.${USER_ID}`
      ? reply
      : null;
  for (const reply of [
    { status: 200, body: [{ id: WORKSPACE_ID }] },
    denied("whatsapp_cloud_send_requests"),
    { status: 400, body: { code: "42703", message: "column created_by does not exist" } },
    { status: 500, body: {} },
  ]) {
    const { run, getRequest, calls } = await runDeletionWithReads(byAuthor(reply));
    await assert.rejects(run, /deletion_verification_failed/u);
    assert.notEqual(getRequest().status, "completed");
    assert.equal(calls.some((call) => call.url === "https://api.resend.com/emails"), false);
  }

  const { run, calls } = await runDeletionWithReads(byAuthor({ status: 200, body: [] }));
  assert.equal((await run()).finalStatus, "completed");
  assert.ok(calls.some((call) => call.url.includes(`created_by=eq.${USER_ID}`)));
});

function withDependencyState({ released = false, rows = [], absent = false, broken = false, status = "pending" } = {}) {
  const mock = makeProcessorFetch();
  const calls = [];
  const reply = (body, code = 200) => new Response(JSON.stringify(body), {
    status: code,
    headers: { "Content-Type": "application/json" },
  });
  const tables = [
    "chat_characters",
    "workspace_chat_admin_capabilities",
    "ai_capacity_workspace_entitlements",
    "workspace_analysis_settings",
  ];
  const fetchImpl = async (url, init = {}) => {
    const value = String(url);
    calls.push({ url: value, method: String(init.method ?? "GET").toUpperCase() });
    if (value.endsWith("/rest/v1/rpc/account_deletion_dependencies_released")) {
      return released ? reply(true) : reply({ code: "PGRST202" }, 404);
    }
    const table = tables.find((name) => value.includes(`/rest/v1/${name}?`));
    if (table && !calls.some((call) => call.method === "DELETE" && call.url.includes("/auth/v1/admin/users/"))) {
      if (broken) return reply({ code: "XX000" }, 500);
      if (absent) return reply({ code: "PGRST205" }, 404);
      return reply(rows.includes(table) ? [{}] : []);
    }
    const response = await mock.fetchImpl(url, init);
    if (status === "processing" && value.includes("/rest/v1/account_deletion_requests?") && (init.method ?? "GET") === "GET") {
      const body = await response.json();
      if (body[0]?.status === "pending") body[0].status = "processing";
      return reply(body);
    }
    return response;
  };
  const run = (options = {}) => processAccountDeletion({
    env: EXECUTION_ENV,
    requestId: REQUEST_ID,
    execute: true,
    confirmation: REQUEST_ID,
    fetchImpl,
    log: () => undefined,
    now: new Date("2026-07-24T12:00:00.000Z"),
    ...options,
  });
  return { calls, run };
}

// Nothing may have been changed: no status transition, no media, no Auth user.
function assertUntouched(calls) {
  for (const call of calls) {
    assert.notEqual(call.method, "DELETE");
    assert.notEqual(call.method, "PATCH");
    assert.equal(call.url.includes("begin_account_deletion_processing"), false);
  }
}

for (const table of [
  "chat_characters",
  "workspace_chat_admin_capabilities",
  "ai_capacity_workspace_entitlements",
  "workspace_analysis_settings",
]) {
  test(`unreleased ${table} rows stop the deletion before anything is destroyed`, async () => {
    const { calls, run } = withDependencyState({ rows: [table] });
    await assert.rejects(run(), { code: "database_dependency_release_required" });
    assertUntouched(calls);
  });
}

test("only analysis settings with an enabled analysis block the deletion", async () => {
  const { calls, run } = withDependencyState();
  await run();
  const lookup = new URL(calls.find((call) => call.url.includes("/rest/v1/workspace_analysis_settings?")).url);
  assert.equal(lookup.searchParams.get("confirmed_by"), `eq.${USER_ID}`);
  assert.equal(
    lookup.searchParams.get("or"),
    "(fan_analysis_enabled.is.true,conversation_analysis_enabled.is.true,user_voice_analysis_enabled.is.true,content_insights_enabled.is.true)",
  );
});

test("a resumed deletion also stops before private media is removed", async () => {
  const { calls, run } = withDependencyState({ rows: ["chat_characters"], status: "processing" });
  await assert.rejects(run({ resume: true }), { code: "database_dependency_release_required" });
  assertUntouched(calls);
});

test("an unreadable dependency table fails closed before anything is destroyed", async () => {
  const { calls, run } = withDependencyState({ broken: true });
  await assert.rejects(run(), { code: "dependency_check_failed" });
  assertUntouched(calls);
});

test("released keys let the deletion continue although legacy rows exist", async () => {
  const { calls, run } = withDependencyState({
    released: true,
    rows: ["chat_characters", "workspace_chat_admin_capabilities"],
  });
  assert.equal((await run()).executed, true);
  assert.ok(calls.some((call) => call.method === "DELETE" && call.url.includes("/auth/v1/admin/users/")));
});

for (const [name, state] of [["absent", { absent: true }], ["empty", {}]]) {
  test(`${name} legacy tables do not require the release SQL`, async () => {
    const { run } = withDependencyState(state);
    assert.equal((await run()).executed, true);
  });
}

const FOREIGN_WORKSPACE_ID = "99999999-9999-4999-8999-999999999999";
const CHARACTER_ID = "88888888-8888-4888-8888-888888888888";

// In-memory stand-in for the Storage API; nothing leaves the test process.
function withImages({ keys = [], bucket = true, fail = null, status = "pending", authAbsent = false, workspaceLeft = false, lateUpload = null } = {}) {
  const mock = makeProcessorFetch();
  const objects = new Set(keys);
  const calls = [];
  const lines = [];
  const reply = (body, code = 200) => new Response(JSON.stringify(body), {
    status: code,
    headers: { "Content-Type": "application/json" },
  });
  const fetchImpl = async (url, init = {}) => {
    const value = String(url);
    const method = String(init.method ?? "GET").toUpperCase();
    calls.push({ url: value, method, body: init.body });
    if (value.includes("/storage/v1/")) {
      if (fail === "bucket" && value.includes("/storage/v1/bucket/")) return reply({ message: "boom" }, 500);
      if (!bucket) return reply({ statusCode: "404", error: "Bucket not found", message: "Bucket not found" }, 400);
      if (value.endsWith("/storage/v1/bucket/chat-characters")) return reply({ id: "chat-characters" });
      if (value.endsWith("/storage/v1/object/list/chat-characters")) {
        if (fail === "list") return reply({ message: "boom" }, 500);
        const { prefix, limit, offset } = JSON.parse(init.body);
        const entries = new Map();
        for (const key of [...objects].sort()) {
          if (!key.startsWith(prefix)) continue;
          const [name, ...rest] = key.slice(prefix.length).split("/");
          entries.set(name, { name, id: rest.length ? null : key });
        }
        return reply([...entries.values()].slice(offset, offset + limit));
      }
      if (value.endsWith("/storage/v1/object/chat-characters") && method === "DELETE") {
        if (fail === "delete") return reply({ message: "boom" }, 500);
        const { prefixes } = JSON.parse(init.body);
        if (fail !== "silent") prefixes.forEach((key) => objects.delete(key));
        return reply(prefixes.map((name) => ({ name })));
      }
      throw new Error(`unexpected_storage:${method}:${value}`);
    }
    if (authAbsent && method === "GET" && value.includes("/auth/v1/admin/users/")) return reply({}, 404);
    if (lateUpload && method === "DELETE" && value.includes("/auth/v1/admin/users/")) objects.add(lateUpload);
    if (value.includes("/rest/v1/account_deletion_requests?") && method === "GET") {
      const body = await (await mock.fetchImpl(url, init)).json();
      if (status === "processing" && body[0]?.status === "pending") body[0].status = "processing";
      if (value.includes("owned_workspace_ids")) body[0].owned_workspace_ids = [WORKSPACE_ID];
      return reply(body);
    }
    if (authAbsent && value.includes("/rest/v1/workspaces?")) {
      return reply(workspaceLeft && value.includes(`id=eq.${WORKSPACE_ID}`) ? [{ id: WORKSPACE_ID }] : []);
    }
    return mock.fetchImpl(url, init);
  };
  const run = (options = {}) => processAccountDeletion({
    env: EXECUTION_ENV,
    requestId: REQUEST_ID,
    execute: true,
    confirmation: REQUEST_ID,
    fetchImpl,
    log: (line) => lines.push(String(line)),
    now: new Date("2026-07-24T12:00:00.000Z"),
    ...options,
  });
  const authDeleted = () => calls.some((call) => call.method === "DELETE" && call.url.includes("/auth/v1/admin/users/"));
  return { calls, lines, objects, run, authDeleted };
}

const owned = (name) => `${WORKSPACE_ID}/${CHARACTER_ID}/${name}`;
const foreign = `${FOREIGN_WORKSPACE_ID}/${CHARACTER_ID}/keep.webp`;

test("current and replaced character images are removed, a foreign prefix stays", async () => {
  const state = withImages({ keys: [owned("current.webp"), owned("replaced-without-row.png"), `${WORKSPACE_ID}/loose.jpg`, foreign] });
  await state.run();
  assert.deepEqual([...state.objects], [foreign]);
  assert.ok(state.lines.includes("ACCOUNT_DELETION_CHARACTER_IMAGES_REMOVED=3"));
  for (const call of state.calls.filter((entry) => entry.url.includes("/storage/v1/object/"))) {
    assert.equal(call.body.includes(FOREIGN_WORKSPACE_ID), false);
  }
});

test("character images are removed across several pages before the Auth user", async () => {
  const keys = Array.from({ length: 250 }, (_, index) => owned(`${index}.webp`));
  for (let index = 0; index < 120; index += 1) keys.push(`${WORKSPACE_ID}/folder-${index}/a.webp`);
  const state = withImages({ keys: [...keys, foreign] });
  await state.run();
  assert.deepEqual([...state.objects], [foreign]);
  const lastRemoval = state.calls.findLastIndex((call) => call.url.endsWith("/storage/v1/object/chat-characters"));
  const authRemoval = state.calls.findIndex((call) => call.method === "DELETE" && call.url.includes("/auth/v1/admin/users/"));
  assert.ok(lastRemoval >= 0 && lastRemoval < authRemoval);
});

test("a missing character image bucket means nothing to remove", async () => {
  const state = withImages({ bucket: false });
  assert.equal((await state.run()).finalStatus, "completed");
  assert.equal(state.calls.some((call) => call.url.includes("/storage/v1/object/")), false);
});

for (const fail of ["bucket", "list", "delete", "silent"]) {
  test(`character image storage failure (${fail}) stops before the Auth deletion`, async () => {
    const state = withImages({ keys: [owned("a.webp")], fail });
    const code = { bucket: "storage", list: "inventory", delete: "delete", silent: "absence" }[fail];
    await assert.rejects(state.run(), {
      name: "AccountDeletionProcessorError",
      code: `character_image_${code}_failed`,
    });
    assert.equal(state.authDeleted(), false);
    assert.equal(state.objects.size, 1);
  });
}

test("a resumed deletion removes images left behind after the Auth user is gone", async () => {
  const state = withImages({ keys: [owned("left.webp"), foreign], status: "processing", authAbsent: true });
  assert.equal((await state.run({ resume: true })).finalStatus, "completed");
  assert.deepEqual([...state.objects], [foreign]);
});

test("a resume never removes images of a Workspace that still exists", async () => {
  const state = withImages({ keys: [owned("a.webp")], status: "processing", authAbsent: true, workspaceLeft: true });
  await assert.rejects(state.run({ resume: true }), { code: "deletion_verification_failed" });
  assert.equal(state.objects.size, 1);
});

test("a resume dry run reports remaining images and deletes nothing", async () => {
  const state = withImages({ keys: [owned("a.webp")], status: "processing", authAbsent: true });
  await state.run({ execute: false, confirmation: null });
  assert.ok(state.lines.includes("ACCOUNT_DELETION_CHARACTER_IMAGE_COUNT=1"));
  assert.equal(state.objects.size, 1);
});

test("an image that appears after the removal fails the post-delete verification", async () => {
  const state = withImages({ keys: [owned("a.webp")], lateUpload: owned("late.webp") });
  await assert.rejects(state.run(), { code: "deletion_verification_failed" });
  assert.equal(state.authDeleted(), true);
  assert.deepEqual([...state.objects], [owned("late.webp")]);
  assert.equal(state.lines.some((line) => line.startsWith("ACCOUNT_DELETION_RESULT=")), false);
});

test("the normal dry run reports the number of images and removes nothing", async () => {
  const state = withImages({ keys: [owned("a.webp"), owned("b.png"), foreign] });
  await state.run({ execute: false, confirmation: null });
  assert.ok(state.lines.includes("ACCOUNT_DELETION_CHARACTER_IMAGE_COUNT=2"));
  assert.equal(state.objects.size, 3);
  assert.equal(state.calls.some((call) => ["DELETE", "PATCH"].includes(call.method)), false);
});

test("a dry run passes the fixed image error code through", async () => {
  const state = withImages({ keys: [owned("a.webp")], fail: "list" });
  await assert.rejects(state.run({ execute: false, confirmation: null }), {
    code: "character_image_inventory_failed",
  });
});

test("the dry run reports blocking rows and the number of foreign Workspaces without ids", async () => {
  const lines = [];
  const mock = makeProcessorFetch();
  const fetchImpl = async (url, init = {}) => {
    const value = String(url);
    if (value.includes("/rest/v1/chat_characters?")) {
      return new Response(JSON.stringify([{ id: CHARACTER_ID, workspace_id: FOREIGN_WORKSPACE_ID }, { workspace_id: WORKSPACE_ID }]), { status: 200 });
    }
    if (value.endsWith("/rest/v1/rpc/account_deletion_dependencies_released")) {
      return new Response(JSON.stringify({ code: "PGRST202" }), { status: 404 });
    }
    return mock.fetchImpl(url, init);
  };
  const result = await processAccountDeletion({
    env: EXECUTION_ENV,
    requestId: REQUEST_ID,
    fetchImpl,
    log: (line) => lines.push(String(line)),
    now: new Date("2026-07-24T12:00:00.000Z"),
  });
  assert.equal(result.dependencies, "release_required");
  assert.ok(lines.includes("ACCOUNT_DELETION_DATABASE_DEPENDENCIES=release_required"));
  assert.ok(lines.includes("ACCOUNT_DELETION_FOREIGN_WORKSPACE_AFFECTED_COUNT=1"));
  assert.doesNotMatch(lines.join("\n"), new RegExp(`${FOREIGN_WORKSPACE_ID}|${USER_ID}`, "u"));
  assert.equal(mock.calls.some((call) => ["DELETE", "PATCH"].includes(call.method)), false);
});

test("Staging account deletion completes without the learning table and still fails on a surviving row or other errors", async () => {
  const run = async (learningAnswer) => {
    const mock = makeProcessorFetch();
    const queries = [];
    const fetchImpl = async (url, init) => {
      if (String(url).includes("/rest/v1/creator_confirmed_chat_learning?")) {
        queries.push(String(url));
        return learningAnswer();
      }
      return mock.fetchImpl(url, init);
    };
    const outcome = await processAccountDeletion({
      env: { ...EXECUTION_ENV, FANMIND_RUNTIME_ENVIRONMENT: "staging" },
      requestId: REQUEST_ID,
      execute: true,
      confirmation: REQUEST_ID,
      fetchImpl,
      log: () => undefined,
      now: new Date("2026-07-24T12:00:00.000Z"),
    }).then((result) => result.finalStatus, (error) => error.code);
    assert.ok(queries.length > 0, "the learning table must still be checked");
    return outcome;
  };
  const answer = (body, status) => () => Response.json(body, { status });
  const missing = answer({ code: "PGRST205", message: "Could not find the table in the schema cache" }, 404);

  assert.equal(await run(missing), "completed");
  for (const learningAnswer of [
    answer([{ proposal_id: "survivor" }], 200),
    answer({ code: "42501", message: "permission denied" }, 403),
    answer({ code: "XX000", message: "internal error" }, 500),
    () => { throw new Error("network"); },
  ]) {
    assert.equal(await run(learningAnswer), "deletion_verification_failed");
  }
});

// Deletes an account while one table answers as given. All other tables are empty.
async function deleteWithTableAnswer(table, tableAnswer, runtime) {
  const mock = makeProcessorFetch();
  let queries = 0;
  const fetchImpl = async (url, init) => {
    const resource = new URL(String(url)).pathname;
    if (resource === `/rest/v1/${table}`) {
      queries += 1;
      return tableAnswer();
    }
    // Production has no learning table either.
    if (runtime === "production" && resource === "/rest/v1/creator_confirmed_chat_learning") {
      return Response.json({ code: "PGRST205", message: "Could not find the table in the schema cache" }, { status: 404 });
    }
    return mock.fetchImpl(url, init);
  };
  const outcome = await processAccountDeletion({
    env: { ...EXECUTION_ENV, ...(runtime === undefined ? {} : { FANMIND_RUNTIME_ENVIRONMENT: runtime }) },
    requestId: REQUEST_ID,
    execute: true,
    confirmation: REQUEST_ID,
    fetchImpl,
    log: () => undefined,
    now: new Date("2026-07-24T12:00:00.000Z"),
  }).then((result) => result.finalStatus, (error) => error.code);
  assert.ok(queries > 0, `${table} must still be checked`);
  return outcome;
}

const tableAnswer = (body, status) => () => Response.json(body, { status });
const notInSchemaCache = (name) => ({ code: "PGRST205", message: `Could not find the table '${name}' in the schema cache` });
const undefinedRelation = (name) => ({ code: "42P01", message: `relation "${name}" does not exist` });

test("Production account deletion completes without the content_sources table", async () => {
  for (const body of [
    notInSchemaCache("public.content_sources"),
    undefinedRelation("public.content_sources"),
    undefinedRelation("content_sources"),
  ]) {
    assert.equal(await deleteWithTableAnswer("content_sources", tableAnswer(body, 404), "production"), "completed", body.message);
  }
});

test("content_sources stays mandatory outside Production and on every other answer", async () => {
  const missing = tableAnswer(notInSchemaCache("public.content_sources"), 404);
  for (const runtime of ["staging", "test", "unknown", "", undefined]) {
    assert.equal(await deleteWithTableAnswer("content_sources", missing, runtime), "deletion_verification_failed", String(runtime));
  }
  for (const answer of [
    tableAnswer([{ workspace_id: WORKSPACE_ID }], 200),
    tableAnswer({ code: "42501", message: "permission denied" }, 403),
    tableAnswer({ code: "XX000", message: "internal error" }, 500),
    tableAnswer(notInSchemaCache("public.content_sources"), 400),
    tableAnswer(notInSchemaCache("public.another_table"), 404),
    tableAnswer(undefinedRelation("public.another_table"), 404),
    tableAnswer({ code: "PGRST205" }, 404),
    tableAnswer({ message: "schema cache" }, 404),
    () => { throw new Error("network"); },
  ]) {
    assert.equal(await deleteWithTableAnswer("content_sources", answer, "production"), "deletion_verification_failed");
  }
  // The exception belongs to this one table only.
  assert.equal(
    await deleteWithTableAnswer("contacts", tableAnswer(notInSchemaCache("public.contacts"), 404), "production"),
    "deletion_verification_failed",
  );
});

test("deletion processor and disclosure export declare the same content_sources state", async () => {
  const disclosureSource = await readFile("src/lib/dataDisclosureMetaExport.ts", "utf8");
  const declared = disclosureSource.match(
    /CONTENT_SOURCES_PRODUCTION_SCHEMA_STATE: "preinstall" \| "installed" = "(preinstall|installed)";/u,
  )?.[1];
  assert.equal(declared, CONTENT_SOURCES_PRODUCTION_SCHEMA_STATE);
});
