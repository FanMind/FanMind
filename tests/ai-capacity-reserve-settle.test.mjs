import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  calculateOpenAiSettlementCost,
  convertUsdMicrosToEurMicrocents,
  estimateOpenAiReservationCost,
} from "../src/lib/aiCapacityAccounting.mjs";

const EUR_USD_090_NANOS = 900_000_000;
const FX_VERSION = "ecb-test-2026-09-30";

test("converts provider USD micros to EUR microcents with integer ceiling", () => {
  assert.equal(convertUsdMicrosToEurMicrocents({
    usdMicros: 600,
    eurPerUsdNanos: EUR_USD_090_NANOS,
  }), 54_000);
  assert.equal(convertUsdMicrosToEurMicrocents({
    usdMicros: 1,
    eurPerUsdNanos: 333_333_333,
  }), 34);
});

test("builds conservative OpenAI reservation from pinned catalog and explicit FX snapshot", () => {
  const result = estimateOpenAiReservationCost({
    model: "gpt-6-luna",
    serviceTier: "standard",
    occurredAt: "2026-09-30T12:00:00.000Z",
    estimatedInputTokens: 1_000,
    maxOutputTokens: 2_000,
    eurPerUsdNanos: EUR_USD_090_NANOS,
    fxVersion: FX_VERSION,
  });
  assert.equal(result.providerUsdMicros, 1_225);
  assert.equal(result.reservedEurMicrocents, 110_250);
  assert.equal(result.pricingVersion, "openai-2026-09-30-gpt6-standard-v1");
  assert.equal(result.fxVersion, FX_VERSION);
});

test("settles from actual OpenAI provider usage and preserves cached/reasoning details", () => {
  const result = calculateOpenAiSettlementCost({
    model: "gpt-6-luna",
    serviceTier: "standard",
    occurredAt: "2026-09-30T12:00:00.000Z",
    eurPerUsdNanos: EUR_USD_090_NANOS,
    fxVersion: FX_VERSION,
    providerUsage: {
      input_tokens: 1_000,
      output_tokens: 500,
      total_tokens: 1_500,
      input_tokens_details: {
        cached_tokens: 400,
        cache_write_tokens: 0,
      },
      output_tokens_details: {
        reasoning_tokens: 200,
      },
    },
  });
  assert.equal(result.providerUsdMicros, 314);
  assert.equal(result.actualEurMicrocents, 28_260);
  assert.equal(result.usage.cachedInputTokens, 400);
  assert.equal(result.usage.reasoningOutputTokens, 200);
  assert.equal(result.pricingVersion, "openai-2026-09-30-gpt6-standard-v1");
});

test("settlement fails closed without billing-grade provider usage or FX version", () => {
  assert.throws(() => calculateOpenAiSettlementCost({
    model: "gpt-6-luna",
    occurredAt: "2026-09-30T12:00:00.000Z",
    eurPerUsdNanos: EUR_USD_090_NANOS,
    fxVersion: FX_VERSION,
    providerUsage: null,
  }), { name: "TypeError", message: "capacity_provider_usage_unavailable" });

  assert.throws(() => estimateOpenAiReservationCost({
    model: "gpt-6-luna",
    occurredAt: "2026-09-30T12:00:00.000Z",
    estimatedInputTokens: 1,
    maxOutputTokens: 1,
    eurPerUsdNanos: EUR_USD_090_NANOS,
    fxVersion: "",
  }), { name: "TypeError", message: "capacity_fx_version_required" });
});

test("reserve/settle SQL is service-role-only, idempotent and preserves indeterminate spend", () => {
  const sql = fs.readFileSync("supabase/controlled/ai_capacity_reserve_settle.sql", "utf8");
  assert.match(sql, /create or replace function public\.ai_capacity_grant_credit/u);
  assert.match(sql, /create or replace function public\.ai_capacity_reserve/u);
  assert.match(sql, /create or replace function public\.ai_capacity_settle/u);
  assert.match(sql, /create or replace function public\.ai_capacity_release/u);
  assert.match(sql, /create or replace function public\.ai_capacity_mark_indeterminate/u);
  assert.match(sql, /auth\.role\(\) is distinct from 'service_role'/u);
  assert.match(sql, /pg_advisory_xact_lock/u);
  assert.match(sql, /ai_capacity_reservation_idempotency_conflict/u);
  assert.match(sql, /ai_capacity_settlement_idempotency_conflict/u);
  assert.match(sql, /ai_capacity_insufficient_balance/u);
  assert.match(sql, /ai_capacity_generation_not_replayable/u);
  assert.match(sql, /ai_capacity_policy_revision_conflict/u);
  assert.match(sql, /ai_capacity_admission_closed/u);
  assert.match(sql, /g\.period_end > clock_timestamp\(\)/u);
  assert.match(sql, /provider, model, pricing_version, fx_version, metadata/u);
  assert.match(sql, /ai_capacity_reconciliation_idempotency_conflict/u);
  assert.match(sql, /reservation_reconciliation_required/u);
  assert.match(sql, /ai_capacity_grants_workspace_period_unique/u);
  assert.match(sql, /revoke all on function public\.ai_capacity_reserve[\s\S]*public, anon, authenticated/u);
  assert.match(sql, /grant execute on function public\.ai_capacity_reserve[\s\S]*to service_role/u);
});


test("capacity percentage snapshot is server-only and counts held reservations as unavailable", () => {
  const sql = fs.readFileSync("supabase/controlled/ai_capacity_reserve_settle.sql", "utf8");
  assert.match(sql, /create or replace function public\.ai_capacity_balance_snapshot/u);
  assert.match(sql, /state in \('reserved','indeterminate','reconciliation_required'\)/u);
  assert.match(sql, /greatest\(0::bigint, total_granted - consumed - held\)/u);
  assert.match(sql, /floor\([\s\S]*\* 100::numeric[\s\S]*\/ total_granted::numeric/u);
  assert.match(sql, /revoke all on function public\.ai_capacity_balance_snapshot\(uuid\)[\s\S]*public, anon, authenticated/u);
  assert.match(sql, /grant execute on function public\.ai_capacity_balance_snapshot\(uuid\)[\s\S]*to service_role/u);
});

test("capacity usage UI exposes only percentage and explicitly has no free reserve", () => {
  const page = fs.readFileSync("src/app/settings/ai-usage/page.tsx", "utf8");
  assert.match(page, /KI-Kapazität/u);
  assert.match(page, /Verbleibendes Kontingent/u);
  assert.match(page, /remainingPercent/u);
  assert.match(page, /hasCapacityHistory/u);
  assert.match(page, /keine kostenlose oder gedrosselte Reserve/u);
  assert.match(page, /Schnell, Ausgewogen und Premium sind geplant und noch nicht aktiv/u);
  assert.doesNotMatch(page, /kostenlose Reserve verfügbar/u);
});


test("reservation estimate covers worst-case cache-write cost", () => {
  const result = estimateOpenAiReservationCost({
    model: "gpt-6-luna",
    serviceTier: "standard",
    occurredAt: "2026-09-30T12:00:00.000Z",
    estimatedInputTokens: 1_000,
    maxOutputTokens: 0,
    eurPerUsdNanos: EUR_USD_090_NANOS,
    fxVersion: FX_VERSION,
  });
  assert.equal(result.providerUsdMicros, 225);
  assert.equal(result.reservedEurMicrocents, 20_250);
});

test("runtime source marks malformed post-provider usage indeterminate before propagating", () => {
  const runtime = fs.readFileSync("src/lib/aiCapacityRuntime.ts", "utf8");
  assert.match(runtime, /provider_usage_or_pricing_unavailable_after_generation/u);
  assert.match(runtime, /markAiCapacityIndeterminate/u);
  assert.match(runtime, /expectedPolicyRevision/u);
  assert.match(runtime, /ai_capacity_generation_already_reserved/u);
});

test("capacity reservations consume included-period credit before purchased top-up credit", () => {
  const sql = fs.readFileSync("supabase/controlled/ai_capacity_reserve_settle.sql", "utf8");
  const reserveStart = sql.indexOf("create or replace function public.ai_capacity_reserve(");
  const settleStart = sql.indexOf("create or replace function public.ai_capacity_settle(");
  assert.ok(reserveStart >= 0 && settleStart > reserveStart);
  const reserveSql = sql.slice(reserveStart, settleStart);
  assert.match(reserveSql, /order by[\s\S]*case g\.grant_kind when 'included_period' then 0 else 1 end[\s\S]*g\.created_at[\s\S]*g\.id/u);
  assert.match(reserveSql, /g\.grant_kind = 'included_period'[\s\S]*g\.period_end > clock_timestamp\(\)[\s\S]*g\.grant_kind = 'purchased'[\s\S]*g\.expires_at is null or g\.expires_at > clock_timestamp\(\)/u);
});


test("required PostgreSQL CI owns Capacity execution with no optional native step", () => {
  const workflow = fs.readFileSync(".github/workflows/ci-fanmind.yml", "utf8");
  const step = workflow.split("      - name: Prove Capacity grant reserve settle release reconciliation in PostgreSQL 17")[1]?.split("      - name:")[0];
  assert.ok(step, "required native step must exist");
  assert.match(step, /FANMIND_CAPACITY_PG17_REQUIRED: "true"/u);
  assert.match(step, /FANMIND_CREATOR_PG17_CONTAINER_ID: \$\{\{ job\.services\.pg17_source\.id \}\}/u);
  assert.doesNotMatch(step, /continue-on-error:|\n\s+if:/u);
  const scripts = JSON.parse(fs.readFileSync("package.json", "utf8")).scripts;
  const nativeFiles = step.match(/run: node --test --test-concurrency=1 ([^\n]+)/u)?.[1].trim().split(/\s+/u);
  assert.deepEqual(nativeFiles, [
    "tests/ai-capacity-lifecycle-pg17.test.mjs",
    "tests/ai-capacity-staging-preflight.test.mjs",
  ]);
  const portableFiles = [
    "tests/ai-capacity-policy.test.mjs",
    "tests/ai-capacity-reserve-settle.test.mjs",
    "tests/ai-capacity-staging-integration.test.mjs",
  ];
  const fullSuite = scripts["test:ai-capacity"].split(/\s+/u).filter(arg => arg.endsWith(".mjs"));
  assert.deepEqual(fullSuite.sort(), [...portableFiles, ...nativeFiles].sort());
  const operations = scripts["test:operations"].split(/\s+/u);
  for (const path of portableFiles) assert.ok(operations.includes(path), path);
});
