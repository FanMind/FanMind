import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  AI_REPLY_COMPARISON_ACTIVATION,
  AI_REPLY_COMPARISON_CASES_PER_SYSTEM,
  AI_REPLY_COMPARISON_TOTAL_CASES,
  COMPARISON_SYSTEMS,
  RATING_DIMENSIONS,
  RATING_DIMENSION_LABELS_DE,
  aggregateComparisonResults,
  assertAiReplyComparisonDormant,
  buildSyntheticComparisonCases,
  createBlindKey,
  createBlindReviewPacket,
  formatComparisonSummary,
  validateSyntheticComparisonSet,
} from "../src/lib/aiReplyComparisonPolicy.mjs";

function perfectScores(value = 5) {
  return Object.fromEntries(RATING_DIMENSIONS.map((dimension) => [dimension, value]));
}

function fullResults(scoreFanmind = 5, scoreChatadmin = 3) {
  const cases = buildSyntheticComparisonCases();
  const key = createBlindKey(cases);
  const systemByBlindId = new Map(key.map((entry) => [entry.blindId, entry.system]));
  return {
    key,
    input: {
      schemaVersion: 1,
      results: key.map((entry) => ({
        blindId: entry.blindId,
        scores: perfectScores(
          systemByBlindId.get(entry.blindId) === "fanmind" ? scoreFanmind : scoreChatadmin,
        ),
        costMicroEur: 1200,
        latencyMs: 800,
      })),
    },
  };
}

test("synthetic comparison set is complete: 20 FanMind + 20 ChatAdmin, no real chats", () => {
  const cases = buildSyntheticComparisonCases();
  assert.equal(cases.length, AI_REPLY_COMPARISON_TOTAL_CASES);
  assert.equal(AI_REPLY_COMPARISON_CASES_PER_SYSTEM, 20);
  assert.equal(AI_REPLY_COMPARISON_TOTAL_CASES, 40);
  const counts = { fanmind: 0, chatadmin: 0 };
  const ids = new Set();
  for (const entry of cases) {
    counts[entry.system] += 1;
    ids.add(entry.id);
    assert.equal(entry.synthetic, true);
    assert.equal(entry.locale, "de");
    assert.ok(entry.fanMessageSynthetic.length > 0);
    assert.ok(entry.replyDraftSynthetic.length > 0);
    assert.doesNotMatch(
      `${entry.fanMessageSynthetic} ${entry.replyDraftSynthetic}`,
      /@|https?:\/\/|\+49|IBAN/iu,
    );
  }
  assert.deepEqual(counts, { fanmind: 20, chatadmin: 20 });
  assert.equal(ids.size, 40);
  const summary = validateSyntheticComparisonSet(cases);
  assert.equal(summary.total, 40);
  assert.deepEqual(summary.perSystem, { fanmind: 20, chatadmin: 20 });
  assert.equal(summary.activation, "none");
});

test("rating schema covers Stil, Fan-Treffer, Deutsch, Verkauf-ohne-Druck and Regeln as 1-5", () => {
  assert.deepEqual([...COMPARISON_SYSTEMS], ["fanmind", "chatadmin"]);
  assert.deepEqual([...RATING_DIMENSIONS], [
    "stil",
    "fanTreffer",
    "deutsch",
    "verkaufOhneDruck",
    "regeln",
  ]);
  assert.equal(RATING_DIMENSION_LABELS_DE.stil, "Stil");
  assert.equal(RATING_DIMENSION_LABELS_DE.fanTreffer, "Fan-Treffer");
  assert.equal(RATING_DIMENSION_LABELS_DE.deutsch, "Deutsch");
  assert.equal(RATING_DIMENSION_LABELS_DE.verkaufOhneDruck, "Verkauf-ohne-Druck");
  assert.equal(RATING_DIMENSION_LABELS_DE.regeln, "Regeln");

  const { input, key } = fullResults();
  input.results[0].scores.stil = 0;
  assert.throws(
    () => aggregateComparisonResults(input, key),
    { code: "ai_comparison_score_invalid" },
  );

  const tooHigh = fullResults();
  tooHigh.input.results[0].scores.deutsch = 6;
  assert.throws(
    () => aggregateComparisonResults(tooHigh.input, tooHigh.key),
    { code: "ai_comparison_score_invalid" },
  );

  const fractional = fullResults();
  fractional.input.results[0].scores.regeln = 4.5;
  assert.throws(
    () => aggregateComparisonResults(fractional.input, fractional.key),
    { code: "ai_comparison_score_invalid" },
  );
});

test("blind review packet hides the system under test", () => {
  const cases = buildSyntheticComparisonCases();
  const packet = createBlindReviewPacket(cases);
  assert.equal(packet.length, 40);
  for (const entry of packet) {
    assert.equal("system" in entry, false);
    assert.equal("id" in entry, false);
    assert.match(entry.blindId, /^blind-\d{3}$/u);
    assert.deepEqual([...entry.ratingDimensions], [...RATING_DIMENSIONS]);
  }
  const serialized = JSON.stringify(packet);
  assert.doesNotMatch(serialized, /fanmind|chatadmin/iu);

  const key = createBlindKey(cases);
  assert.equal(key.length, 40);
  assert.equal(key.filter((entry) => entry.system === "fanmind").length, 20);
  assert.equal(key.filter((entry) => entry.system === "chatadmin").length, 20);
});

test("aggregation computes per-dimension means plus cost and latency without activation", () => {
  const { input, key } = fullResults(5, 3);
  const aggregate = aggregateComparisonResults(input, key);
  assert.equal(aggregate.totalCases, 40);
  assert.equal(aggregate.activation, "none");
  assert.equal(aggregate.providerCall, false);
  assert.equal(aggregate.autoSend, false);
  assert.equal(AI_REPLY_COMPARISON_ACTIVATION, "none");

  const fanmind = aggregate.systems.find((entry) => entry.system === "fanmind");
  const chatadmin = aggregate.systems.find((entry) => entry.system === "chatadmin");
  assert.equal(fanmind.cases, 20);
  assert.equal(chatadmin.cases, 20);
  assert.equal(fanmind.overallBps, 10000);
  assert.equal(chatadmin.overallBps, 6000);
  for (const dimension of RATING_DIMENSIONS) {
    assert.equal(fanmind.dimensionsBps[dimension], 10000);
    assert.equal(chatadmin.dimensionsBps[dimension], 6000);
  }
  assert.equal(fanmind.avgCostMicroEur, 1200);
  assert.equal(fanmind.avgLatencyMs, 800);
  assert.equal(chatadmin.avgCostMicroEur, 1200);
  assert.equal(chatadmin.avgLatencyMs, 800);

  const summary = formatComparisonSummary(aggregate);
  assert.match(summary, /AI_REPLY_COMPARISON_ACTIVATION=none/u);
  assert.match(summary, /AI_REPLY_COMPARISON_PROVIDER_CALL=false/u);
  assert.match(summary, /AI_REPLY_COMPARISON_AUTO_SEND=false/u);
  assert.doesNotMatch(summary, /blind-|case-fanmind|case-chatadmin/iu);
});

test("cost and latency fields accept null (unmeasured) but reject invalid values", () => {
  const unmeasured = fullResults();
  for (const result of unmeasured.input.results) {
    result.costMicroEur = null;
    result.latencyMs = null;
  }
  const aggregate = aggregateComparisonResults(unmeasured.input, unmeasured.key);
  assert.equal(aggregate.systems[0].avgCostMicroEur, null);
  assert.equal(aggregate.systems[0].avgLatencyMs, null);

  const badCost = fullResults();
  badCost.input.results[0].costMicroEur = -1;
  assert.throws(
    () => aggregateComparisonResults(badCost.input, badCost.key),
    { code: "ai_comparison_cost_invalid" },
  );

  const badLatency = fullResults();
  badLatency.input.results[0].latencyMs = 0;
  assert.throws(
    () => aggregateComparisonResults(badLatency.input, badLatency.key),
    { code: "ai_comparison_latency_invalid" },
  );
});

test("incomplete sets, unknown blind ids and raw-content fields fail closed", () => {
  const { input, key } = fullResults();

  const incomplete = { schemaVersion: 1, results: input.results.slice(0, 39) };
  assert.throws(
    () => aggregateComparisonResults(incomplete, key),
    { code: "ai_comparison_result_count_invalid" },
  );

  const unknown = fullResults();
  unknown.input.results[0].blindId = "blind-999";
  assert.throws(
    () => aggregateComparisonResults(unknown.input, unknown.key),
    { code: "ai_comparison_blind_id_unknown" },
  );

  const rawLeak = fullResults();
  rawLeak.input.results[0].rawReply = "PRIVATE REPLY";
  assert.throws(
    () => aggregateComparisonResults(rawLeak.input, rawLeak.key),
    { code: "ai_comparison_result_fields_invalid" },
  );

  const reviewerLeak = fullResults();
  reviewerLeak.input.results[0].scores.reviewerId = "REVIEWER-1";
  assert.throws(
    () => aggregateComparisonResults(reviewerLeak.input, reviewerLeak.key),
    { code: "ai_comparison_review_fields_invalid" },
  );

  const badSchema = fullResults();
  badSchema.input.schemaVersion = 2;
  assert.throws(
    () => aggregateComparisonResults(badSchema.input, badSchema.key),
    { code: "ai_comparison_schema_version_invalid" },
  );

  const shortSet = buildSyntheticComparisonCases().slice(0, 39);
  assert.throws(
    () => validateSyntheticComparisonSet(shortSet),
    { code: "ai_comparison_case_count_invalid" },
  );
});

test("dormancy guard forbids any activation and module has no provider path", async () => {
  assert.deepEqual(assertAiReplyComparisonDormant({}), {
    activation: "none",
    providerCall: false,
  });
  assert.deepEqual(
    assertAiReplyComparisonDormant({ FANMIND_AI_REPLY_COMPARISON_ACTIVATION: "none" }),
    { activation: "none", providerCall: false },
  );
  assert.throws(
    () => assertAiReplyComparisonDormant({ FANMIND_AI_REPLY_COMPARISON_ACTIVATION: "live" }),
    { code: "ai_comparison_activation_forbidden" },
  );

  const source = await readFile(
    new URL("../src/lib/aiReplyComparisonPolicy.mjs", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(source, /fetch\s*\(|XMLHttpRequest|openai|stripe|https?:\/\//iu);
  assert.match(source, /AI_REPLY_COMPARISON_ACTIVATION = "none"/u);
});
