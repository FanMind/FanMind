import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

import { createInstagramRateLimiter } from "../src/lib/instagramRateLimitPolicy.mjs";

import {
  isMetaCatchupQueueEnabled,
  normalizeMetaCatchupWorkerResponse,
  retrySecondsForMetaCatchupAttempt,
  validateMetaCatchupWorkerRequestBody,
} from "../src/lib/metaCatchupQueuePolicy.mjs";
import {
  META_CATCHUP_QUEUE_APPLY_CONFIRMATION,
  META_CATCHUP_QUEUE_VERIFY_CONFIRMATION,
  evaluateMetaCatchupQueueStagingEnvironment,
} from "../src/lib/metaCatchupQueueStagingPolicy.mjs";
import {
  EXPECTED_MIGRATION_SHA256,
  POSTFLIGHT_SQL,
  evaluateMetaCatchupQueueMigrationSql,
} from "../scripts/operations/meta-catchup-queue-migration-runner.mjs";
import {
  metaCatchupPollMs,
  normalizeClaimedMetaCatchupJob,
  normalizeMetaCatchupWorkerError,
  normalizeMetaCatchupWorkerId,
  processOneMetaCatchupJob,
} from "../scripts/operations/meta-catchup-worker.mjs";

const sql = await readFile(
  new URL(
    "../supabase/controlled/20260811230000_meta_conversation_catchup_queue.sql",
    import.meta.url,
  ),
  "utf8",
);
const webhook = await readFile(
  new URL("../src/lib/metaWebhook.ts", import.meta.url),
  "utf8",
);
const route = await readFile(
  new URL("../src/app/api/internal/meta-catchup/route.ts", import.meta.url),
  "utf8",
);
const server = await readFile(
  new URL("../src/lib/supabase/server.ts", import.meta.url),
  "utf8",
);
const worker = await readFile(
  new URL("../scripts/operations/meta-catchup-worker.mjs", import.meta.url),
  "utf8",
);
const verifyWorkflow = await readFile(
  new URL("../.github/workflows/meta-catchup-queue-staging-verify.yml", import.meta.url),
  "utf8",
);
const applyWorkflow = await readFile(
  new URL("../.github/workflows/meta-catchup-queue-staging-apply.yml", import.meta.url),
  "utf8",
);

const JOB_ID = "11111111-1111-4111-8111-111111111111";
const LEASE_TOKEN = "22222222-2222-4222-8222-222222222222";
const WORKER_ID = "fanmind-staging-meta-catchup";
const COMMIT = "a".repeat(40);

function stagingEnvironment(mode = "verify") {
  return {
    FANMIND_RUNTIME_ENVIRONMENT: "staging",
    NEXT_PUBLIC_APP_URL: "https://staging.fanmind.example",
    NEXT_PUBLIC_SUPABASE_URL: "https://stagingref.supabase.co",
    FANMIND_TARGET_API_ORIGIN: "https://staging.fanmind.example",
    FANMIND_PRODUCTION_API_ORIGIN: "https://fanmind.ch",
    FANMIND_TARGET_SUPABASE_PROJECT_REF: "stagingref",
    FANMIND_PRODUCTION_SUPABASE_PROJECT_REF: "productionref",
    FANMIND_ENABLE_NON_PRODUCTION_WRITES: mode === "apply" ? "true" : "false",
    FANMIND_NON_PRODUCTION_WRITE_ACK:
      mode === "apply" ? "I_UNDERSTAND_NON_PRODUCTION_ONLY" : "",
    FANMIND_META_CATCHUP_QUEUE_REVIEWED_COMMIT: COMMIT,
    FANMIND_META_CATCHUP_QUEUE_VERIFY_CONFIRM:
      mode === "verify" ? META_CATCHUP_QUEUE_VERIFY_CONFIRMATION : "",
    FANMIND_META_CATCHUP_QUEUE_APPLY_CONFIRM:
      mode === "apply" ? META_CATCHUP_QUEUE_APPLY_CONFIRMATION : "",
    GITHUB_REF: "refs/heads/main",
    GITHUB_SHA: COMMIT,
    PGHOST: "aws-0-eu-central-1.pooler.supabase.com",
    FANMIND_TARGET_DB_HOST: "aws-0-eu-central-1.pooler.supabase.com",
    FANMIND_PRODUCTION_DB_HOST: "aws-0-eu-west-1.pooler.supabase.com",
    PGPORT: "5432",
    PGDATABASE: "postgres",
    PGUSER: "postgres.stagingref",
    PGSSLMODE: "verify-full",
    PGSSLROOTCERT: "/etc/ssl/certs/ca-certificates.crt",
  };
}

test("Meta webhook persists and coalesces catch-up work without provider history calls", () => {
  assert.match(webhook, /createMetaWebhookConversationMessage/u);
  assert.match(webhook, /enqueueMetaConversationCatchup/u);
  assert.match(webhook, /isMetaCatchupQueueEnabled/u);
  assert.match(webhook, /stored_catchup_queued/u);
  assert.doesNotMatch(webhook, /fetchFacebookMessengerProfile/u);
  assert.doesNotMatch(webhook, /syncFacebookMessengerConversationForContact/u);
  assert.doesNotMatch(webhook, /syncInstagramMessengerConversationForContact/u);
  assert.doesNotMatch(webhook, /Facebook Nutzer.*senderId/u);
  assert.match(server, /rpc\/enqueue_meta_conversation_catchup/u);
});

test("controlled SQL scopes, coalesces, leases, retries, and dead-letters jobs", () => {
  assert.match(sql, /foreign key \(social_connection_id, workspace_id\)[\s\S]*references public\.social_connections \(id, workspace_id\)/u);
  assert.match(sql, /foreign key \(contact_id, workspace_id\)[\s\S]*references public\.contacts \(id, workspace_id\)/u);
  assert.match(sql, /force row level security/u);
  assert.match(sql, /where status in \('pending', 'claimed', 'retry'\)/u);
  assert.match(sql, /on conflict[\s\S]*generation = job\.generation \+ 1/u);
  assert.match(sql, /attempt_count = job\.attempt_count,[\s\S]*generation = job\.generation \+ 1/u);
  assert.match(sql, /for update skip locked/u);
  assert.match(sql, /attempt_count < 5/u);
  assert.match(sql, /when p_outcome = 'retry' and claimed_job\.attempt_count < 5 then 'retry'/u);
  assert.match(sql, /else 'dead_letter'/u);
  assert.match(sql, /claimed_job\.generation > claimed_job\.claimed_generation then 'pending'/u);
  assert.match(sql, /job\.generation > job\.claimed_generation then 'pending'[\s\S]*job\.attempt_count >= 5/u);
  assert.match(sql, /p_outcome = 'retry'[\s\S]*claimed_job\.generation > claimed_job\.claimed_generation then 'pending'/u);
  assert.match(sql, /auth\.role\(\) is distinct from 'service_role'/u);
  assert.match(sql, /grant select on table public\.meta_conversation_catchup_jobs to service_role/u);
  assert.doesNotMatch(sql, /admin_operation_jobs|backup_runs/u);
});

test("controlled migration is checksum-pinned and postflight is read-only with rollback", () => {
  const result = evaluateMetaCatchupQueueMigrationSql(sql);
  assert.equal(result.digest, EXPECTED_MIGRATION_SHA256);
  assert.match(POSTFLIGHT_SQL, /set transaction read only/u);
  assert.match(POSTFLIGHT_SQL, /relrowsecurity[\s\S]*relforcerowsecurity/u);
  assert.match(POSTFLIGHT_SQL, /queue_coalescing_index_invalid/u);
  assert.match(POSTFLIGHT_SQL, /confrelid =[\s\S]*'public\.social_connections'::regclass/u);
  assert.match(POSTFLIGHT_SQL, /conkey = array\[[\s\S]*social_connection_id[\s\S]*workspace_id/u);
  assert.match(POSTFLIGHT_SQL, /confkey = array\[[\s\S]*'public\.contacts'::regclass[\s\S]*workspace_id/u);
  assert.match(POSTFLIGHT_SQL, /confdeltype = 'c'[\s\S]*confdeltype = 'a'/u);
  assert.match(POSTFLIGHT_SQL, /has_function_privilege\('service_role'/u);
  assert.match(POSTFLIGHT_SQL, /rollback;/u);
});

test("queue activation is explicit and defaults off", () => {
  assert.equal(isMetaCatchupQueueEnabled({}), false);
  assert.equal(
    isMetaCatchupQueueEnabled({ FANMIND_META_CATCHUP_QUEUE_ENABLED: "true" }),
    true,
  );
  assert.equal(
    isMetaCatchupQueueEnabled({ FANMIND_META_CATCHUP_QUEUE_ENABLED: "TRUE" }),
    false,
  );
});

test("worker request and response contracts reject identifiers and free-form errors", () => {
  assert.equal(
    validateMetaCatchupWorkerRequestBody({
      jobId: JOB_ID,
      workerId: WORKER_ID,
      leaseToken: LEASE_TOKEN,
    }).ok,
    true,
  );
  assert.equal(
    validateMetaCatchupWorkerRequestBody({
      jobId: "not-a-job",
      workerId: WORKER_ID,
      leaseToken: LEASE_TOKEN,
    }).ok,
    false,
  );
  assert.deepEqual(normalizeMetaCatchupWorkerResponse({ disposition: "success", errorCode: null }), {
    disposition: "success",
    errorCode: null,
  });
  assert.equal(
    normalizeMetaCatchupWorkerResponse({ disposition: "retry", errorCode: "raw provider error" }),
    null,
  );
  assert.deepEqual(
    [1, 2, 3, 4, 5].map(retrySecondsForMetaCatchupAttempt),
    [30, 120, 600, 1800, 3600],
  );
});

test("worker accepts one exact lease and logs no job or provider identifiers", () => {
  assert.deepEqual(
    normalizeClaimedMetaCatchupJob(
      {
        id: JOB_ID,
        lease_token: LEASE_TOKEN,
        worker_id: WORKER_ID,
        status: "claimed",
        attempt_count: 2,
      },
      WORKER_ID,
    ),
    { id: JOB_ID, leaseToken: LEASE_TOKEN, attemptCount: 2 },
  );
  assert.equal(
    normalizeClaimedMetaCatchupJob(
      {
        id: JOB_ID,
        lease_token: LEASE_TOKEN,
        worker_id: "different-worker",
        status: "claimed",
        attempt_count: 2,
      },
      WORKER_ID,
    ),
    null,
  );
  assert.match(worker, /finish_meta_conversation_catchup_job/u);
  assert.doesNotMatch(worker, /\.\.\/\.\.\/src\//u);
  assert.doesNotMatch(worker, /safe\.(?:job|workspace|connection|sender|thread)/u);
  assert.match(worker, /safe\.attempt_count/u);
  assert.match(worker, /safe\.error_code/u);
  assert.equal(metaCatchupPollMs({ FANMIND_META_CATCHUP_POLL_MS: "1000" }), 1000);
  assert.match(normalizeMetaCatchupWorkerId("", "Staging Host", 42), /^fanmind-staging-host-42-meta-catchup$/u);
  assert.equal(normalizeMetaCatchupWorkerError(new Error("provider said token=secret")), "catchup_request_failed");
});

test("internal route fails closed for entitlement and exact connection scope", () => {
  assert.match(route, /FANMIND_META_CATCHUP_WORKER_SECRET/u);
  assert.match(route, /timingSafeTextEqual/u);
  assert.match(route, /readBoundedJsonRequest/u);
  assert.match(route, /getClaimedMetaConversationCatchupJob/u);
  assert.match(route, /getWorkspaceProcessingEntitlement/u);
  assert.match(route, /workerResult\("cancelled", "entitlement_unavailable"\)/u);
  assert.match(route, /candidate\.id === job\.social_connection_id/u);
  assert.match(route, /candidate\.workspace_id === job\.workspace_id/u);
  assert.match(route, /candidate\.status === "connected"/u);
  assert.match(route, /revalidate: false/u);
  assert.doesNotMatch(route, /analysis|reply suggestion|sendMessage|send-message/iu);
});

test("Staging verify/apply controls are main-commit bound and production rejecting", () => {
  assert.equal(
    evaluateMetaCatchupQueueStagingEnvironment(stagingEnvironment("verify"), {
      mode: "verify",
    }).ok,
    true,
  );
  assert.equal(
    evaluateMetaCatchupQueueStagingEnvironment(stagingEnvironment("apply"), {
      mode: "apply",
    }).ok,
    true,
  );
  const productionTarget = stagingEnvironment("apply");
  productionTarget.NEXT_PUBLIC_APP_URL = "https://fanmind.ch";
  productionTarget.FANMIND_TARGET_API_ORIGIN = "https://fanmind.ch";
  productionTarget.FANMIND_TARGET_SUPABASE_PROJECT_REF = "productionref";
  productionTarget.NEXT_PUBLIC_SUPABASE_URL = "https://productionref.supabase.co";
  assert.equal(
    evaluateMetaCatchupQueueStagingEnvironment(productionTarget, { mode: "apply" }).ok,
    false,
  );
  assert.match(verifyWorkflow, /workflow_dispatch/u);
  assert.match(verifyWorkflow, /github\.ref == 'refs\/heads\/main'/u);
  assert.match(verifyWorkflow, /FANMIND_ENABLE_NON_PRODUCTION_WRITES: 'false'/u);
  assert.match(applyWorkflow, /workflow_dispatch/u);
  assert.match(applyWorkflow, /inputs\.reviewed_commit == github\.sha/u);
  assert.match(applyWorkflow, /FANMIND_ENABLE_NON_PRODUCTION_WRITES: 'true'/u);
  assert.match(applyWorkflow, /npm run db:staging-rollout-state:run/u);
  assert.match(applyWorkflow, /FANMIND_ENABLE_NON_PRODUCTION_WRITES: 'false'/u);
  assert.match(applyWorkflow, /STAGING_DATABASE_ROLLOUT_META_CATCHUP=apply/u);
  assert.match(applyWorkflow, /STAGING_DATABASE_ROLLOUT_STATE=PASS/u);
  assert.doesNotMatch(applyWorkflow, /FANMIND_META_CATCHUP_QUEUE_ENABLED/u);
});

const ROUTE_SECRET = "s".repeat(40);

// The real route and worker against a model of the queue functions. `sync`
// decides per run what the provider does; time only moves when the test says so.
function catchupSimulation({ platform = "instagram", sync, rewrite = (body) => body }) {
  const clock = { now: Date.parse("2027-01-01T10:00:00.000Z") };
  const limiter = createInstagramRateLimiter({ now: () => clock.now });
  const job = { status: "pending", attempts: 0, availableAt: clock.now };
  const retrySeconds = [];
  const connection = { id: "connection", workspace_id: "workspace", platform, status: "connected" };
  let providerCalls = 0;
  const run = async () => {
    const until = limiter.pausedUntil(connection);
    if (until) return { ok: false };
    providerCalls += 1;
    return sync({ clock, limiter, connection });
  };
  const dependencies = {
    "@/app/channels/facebookWebhookActions": { syncFacebookMessengerConversationForContact: run },
    "@/app/channels/instagramWebhookActions": { syncInstagramMessengerConversationForContact: run },
    "@/lib/httpMutationPolicy.mjs": {
      readBoundedJsonRequest: async (request) => ({ ok: true, value: await request.json() }),
    },
    "@/lib/instagramRateLimitPolicy.mjs": { instagramRateLimiter: limiter },
    "@/lib/metaCatchupQueuePolicy.mjs": {
      isMetaCatchupQueueEnabled: () => true,
      META_CATCHUP_WORKER_SECRET_MIN_LENGTH: 32,
      validateMetaCatchupWorkerRequestBody,
    },
    "@/lib/supabase/server": {
      getClaimedMetaConversationCatchupJob: async () => ({
        job: { workspace_id: "workspace", social_connection_id: "connection", platform },
      }),
      getWorkspaceProcessingEntitlement: async () => ({ allowed: true }),
      getWorkspaceSocialConnectionsServer: async () => ({ connections: [connection] }),
    },
    "@/lib/webhookSecurityPolicy.mjs": { timingSafeTextEqual: (a, b) => a === b },
  };
  const exports = {};
  runInNewContext(
    ts.transpileModule(route, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      exports,
      require: (name) => dependencies[name],
      process: { env: { FANMIND_META_CATCHUP_WORKER_SECRET: ROUTE_SECRET } },
      Response,
      Date: { now: () => clock.now },
    },
  );
  const fetchImpl = async (url, options) => {
    if (url.endsWith("/claim_meta_conversation_catchup_job")) {
      if (!["pending", "retry"].includes(job.status) || job.availableAt > clock.now || job.attempts >= 5) {
        return Response.json([]);
      }
      job.status = "claimed";
      job.attempts += 1;
      return Response.json([{ id: JOB_ID, lease_token: LEASE_TOKEN, worker_id: WORKER_ID, status: "claimed", attempt_count: job.attempts }]);
    }
    if (url.endsWith("/finish_meta_conversation_catchup_job")) {
      const input = JSON.parse(options.body);
      assert.ok(Number.isInteger(input.p_retry_seconds));
      assert.ok(input.p_retry_seconds >= 1 && input.p_retry_seconds <= 86_400);
      job.status = input.p_outcome === "success"
        ? "succeeded"
        : input.p_outcome === "retry" && job.attempts < 5 ? "retry" : "dead_letter";
      if (job.status === "retry") {
        retrySeconds.push(input.p_retry_seconds);
        job.availableAt = clock.now + input.p_retry_seconds * 1_000;
      }
      return Response.json([{}]);
    }
    const response = await exports.POST(new Request(url, options));
    return Response.json(rewrite(await response.json()));
  };
  const drain = async () => {
    const original = globalThis.fetch;
    const log = console.log;
    globalThis.fetch = fetchImpl;
    console.log = () => {};
    try {
      while (["pending", "retry"].includes(job.status)) {
        clock.now = Math.max(clock.now, job.availableAt);
        const processed = await processOneMetaCatchupJob(
          { supabaseOrigin: "http://localhost", internalOrigin: "http://localhost", serviceKey: "k".repeat(40), workerSecret: ROUTE_SECRET },
          WORKER_ID,
        );
        assert.equal(processed, true);
      }
    } finally {
      globalThis.fetch = original;
      console.log = log;
    }
  };
  return { job, clock, limiter, connection, retrySeconds, drain, providerCalls: () => providerCalls };
}

const pauseFor = (seconds) => ({ clock, limiter, connection }) => {
  limiter.remember(connection, clock.now + seconds * 1_000);
  return { ok: false };
};

test("a catch-up job waits out the throttle pause and then succeeds", async () => {
  for (const pause of [3_600, 86_400]) {
    let runs = 0;
    const simulation = catchupSimulation({
      sync: (context) => (++runs === 1 ? pauseFor(pause)(context) : { ok: true }),
    });
    await simulation.drain();
    assert.equal(simulation.job.status, "succeeded");
    assert.equal(simulation.job.attempts, 2);
    assert.deepEqual(simulation.retrySeconds, [Math.min(pause + 30, 86_400)]);
    assert.equal(simulation.providerCalls(), 2);
  }
});

test("a pause that was already running also delays the job past its end", async () => {
  const simulation = catchupSimulation({ sync: () => ({ ok: true }) });
  simulation.limiter.remember(simulation.connection, simulation.clock.now + 3_600_000);
  await simulation.drain();
  assert.equal(simulation.job.status, "succeeded");
  assert.deepEqual(simulation.retrySeconds, [3_630]);
  assert.equal(simulation.providerCalls(), 1);
});

test("five attempts: a fourth one can still wait out a pause, the fifth cannot", async () => {
  for (const [failuresBefore, status] of [[3, "succeeded"], [4, "dead_letter"]]) {
    let runs = 0;
    const simulation = catchupSimulation({
      sync: (context) => {
        runs += 1;
        if (runs <= failuresBefore) return { ok: false };
        return runs === failuresBefore + 1 ? pauseFor(3_600)(context) : { ok: true };
      },
    });
    await simulation.drain();
    assert.equal(simulation.job.status, status);
    assert.equal(simulation.job.attempts, 5);
  }
  // Throttled again after every pause: the attempts run out.
  const repeated = catchupSimulation({ sync: pauseFor(3_600) });
  await repeated.drain();
  assert.equal(repeated.job.status, "dead_letter");
  assert.equal(repeated.providerCalls(), 5);
});

test("without a valid pause value the normal backoff stays", async () => {
  const normal = [30, 120, 600, 1800];
  for (const options of [
    { sync: () => ({ ok: false }) },
    // Facebook never reports a pause, even with one known for the connection.
    { platform: "facebook", sync: pauseFor(3_600) },
    ...[0, -1, 1.5, "3600", 86_401, null].map((value) => ({
      sync: () => ({ ok: false }),
      rewrite: (body) => ({ ...body, retryAfterSeconds: value }),
    })),
  ]) {
    const simulation = catchupSimulation(options);
    if (options.platform === "facebook") {
      // The model's Facebook run must reach the provider each time.
      simulation.limiter.pausedUntil = () => null;
    }
    await simulation.drain();
    assert.deepEqual(simulation.retrySeconds, normal);
  }
  assert.match(sql, /p_retry_seconds not between 1 and 86400/u);
  assert.match(sql, /when next_status = 'retry' then now\(\) \+ make_interval\(secs => p_retry_seconds\)/u);
});
