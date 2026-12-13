import assert from "node:assert/strict";
import test from "node:test";

import {
  CHAT_ADMIN_RETENTION_CONCEPT,
  evaluateChatAdminRetention,
  summarizeChatAdminRetention,
} from "../src/lib/chatAdminRetentionPolicy.mjs";

const NOW = new Date("2026-12-13T00:00:00.000Z");

test("concept never allows deletion execution and needs legal confirmation", () => {
  assert.equal(CHAT_ADMIN_RETENTION_CONCEPT.deletion_execution_allowed, false);
  assert.equal(CHAT_ADMIN_RETENTION_CONCEPT.requires_legal_confirmation, true);
  const result = evaluateChatAdminRetention({ kind: "orders", createdAt: "2010-01-01T00:00:00.000Z" }, NOW);
  assert.equal(result.decision, "review_required");
  assert.equal(result.deletion_execution_allowed, false);
});

test("fresh data is retained, old data only ever becomes review_required", () => {
  assert.equal(evaluateChatAdminRetention({ kind: "fans", createdAt: "2026-12-01T00:00:00.000Z" }, NOW).decision, "retain");
  const summary = summarizeChatAdminRetention([
    { kind: "fans", createdAt: "2026-12-01T00:00:00.000Z" },
    { kind: "conversations", createdAt: "2020-01-01T00:00:00.000Z" },
  ], NOW);
  assert.deepEqual({ retain: summary.retain, review_required: summary.review_required }, { retain: 1, review_required: 1 });
});

test("unknown kind and broken times fail closed", () => {
  assert.throws(() => evaluateChatAdminRetention({ kind: "secrets", createdAt: "2026-01-01T00:00:00.000Z" }, NOW), /retention_kind_unknown/u);
  assert.throws(() => evaluateChatAdminRetention({ kind: "fans", createdAt: "nope" }, NOW), /retention_time_invalid/u);
});
