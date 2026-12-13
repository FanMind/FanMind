import assert from "node:assert/strict";
import test from "node:test";
import {
  CHAT_ADMIN_FAN_BLOCK_STATES,
  ChatAdminBlockError,
  assertChatAdminFanCanGenerateSuggestions,
  assertChatAdminFanCanPersist,
  assertChatAdminFanCanWrite,
  evaluateChatAdminFanBlock,
  filterChatAdminSuggestionsForFan,
  guardChatAdminFanPersistence,
  normalizeChatAdminFanBlockState,
} from "../src/lib/chatAdminBlockPolicy.mjs";

function expectCode(code, action) {
  assert.throws(action, (error) => error instanceof ChatAdminBlockError && error.code === code);
}

test("states are exactly active, blocked and reported", () => {
  assert.deepEqual([...CHAT_ADMIN_FAN_BLOCK_STATES], ["active", "blocked", "reported"]);
});

test("unblocked fan keeps suggestions, persistence and write access", () => {
  for (const input of ["active", "unblocked", { status: "active" }, { blocked: false }, { blocked: false, reported: false }]) {
    const result = evaluateChatAdminFanBlock(input);
    assert.equal(result.decision, "allow");
    assert.equal(result.canGenerateSuggestions, true);
    assert.equal(result.canPersist, true);
    assert.equal(result.canWrite, true);
    assert.equal(result.canProcessInbound, true);
    assert.doesNotThrow(() => assertChatAdminFanCanGenerateSuggestions(input));
    assert.doesNotThrow(() => assertChatAdminFanCanPersist(input));
    assert.doesNotThrow(() => assertChatAdminFanCanWrite(input));
  }
  assert.deepEqual(filterChatAdminSuggestionsForFan("active", ["a", "b", "c"]), ["a", "b", "c"]);
  const record = { notes: "keep" };
  assert.equal(guardChatAdminFanPersistence("active", record), record);
});

test("blocked fan gets no suggestions, no persistence and cannot write", () => {
  for (const input of ["blocked", { status: "blocked" }, { blocked: true }, { is_blocked: true }]) {
    const result = evaluateChatAdminFanBlock(input);
    assert.equal(result.status, "blocked");
    assert.equal(result.decision, "block");
    assert.equal(result.canGenerateSuggestions, false);
    assert.equal(result.canPersist, false);
    assert.equal(result.canWrite, false);
    assert.equal(result.canProcessInbound, false);
    expectCode("fan_blocked_no_suggestions", () => assertChatAdminFanCanGenerateSuggestions(input));
    expectCode("fan_blocked_no_persistence", () => assertChatAdminFanCanPersist(input));
    expectCode("fan_blocked_no_write", () => assertChatAdminFanCanWrite(input));
    expectCode("fan_blocked_no_persistence", () => guardChatAdminFanPersistence(input, { notes: "x" }));
  }
  assert.deepEqual(filterChatAdminSuggestionsForFan("blocked", ["a", "b", "c"]), []);
});

test("reported fan gets no suggestions, no persistence and cannot write", () => {
  for (const input of ["reported", { status: "reported" }, { reported: true }, { is_reported: true }]) {
    const result = evaluateChatAdminFanBlock(input);
    assert.equal(result.status, "reported");
    assert.equal(result.decision, "block");
    assert.equal(result.canGenerateSuggestions, false);
    assert.equal(result.canPersist, false);
    assert.equal(result.canWrite, false);
    expectCode("fan_reported_no_suggestions", () => assertChatAdminFanCanGenerateSuggestions(input));
    expectCode("fan_reported_no_persistence", () => assertChatAdminFanCanPersist(input));
    expectCode("fan_reported_no_write", () => assertChatAdminFanCanWrite(input));
  }
  assert.deepEqual(filterChatAdminSuggestionsForFan({ reported: true }, ["a"]), []);
});

test("blocked wins over reported and normalization is case-insensitive", () => {
  assert.equal(normalizeChatAdminFanBlockState(" BLOCKED "), "blocked");
  assert.equal(normalizeChatAdminFanBlockState("Reported"), "reported");
  assert.equal(normalizeChatAdminFanBlockState({ blocked: true, reported: true }), "blocked");
  assert.equal(normalizeChatAdminFanBlockState({ status: "blocked", blocked: true }), "blocked");
  assert.equal(evaluateChatAdminFanBlock({ blocked: true, reported: true }).status, "blocked");
});

test("filtering never mutates the original suggestions", () => {
  const suggestions = ["a", "b"];
  const filtered = filterChatAdminSuggestionsForFan("active", suggestions);
  assert.notEqual(filtered, suggestions);
  assert.deepEqual(suggestions, ["a", "b"]);
});

test("malformed or conflicting state fails closed", () => {
  expectCode("invalid_fan_block_state", () => normalizeChatAdminFanBlockState(""));
  expectCode("invalid_fan_block_state", () => normalizeChatAdminFanBlockState("unknown_state"));
  expectCode("invalid_fan_block_state", () => normalizeChatAdminFanBlockState(null));
  expectCode("invalid_fan_block_state", () => normalizeChatAdminFanBlockState(42));
  expectCode("invalid_fan_block_state", () => normalizeChatAdminFanBlockState({}));
  expectCode("invalid_fan_block_state", () => normalizeChatAdminFanBlockState({ blocked: "yes" }));
  expectCode("invalid_fan_block_state", () => normalizeChatAdminFanBlockState({ status: "active", blocked: true }));
  expectCode("invalid_fan_block_state", () => normalizeChatAdminFanBlockState({ status: "blocked", blocked: false }));
  expectCode("invalid_fan_block_state", () => evaluateChatAdminFanBlock(undefined));
  expectCode("invalid_suggestions", () => filterChatAdminSuggestionsForFan("active", "not-an-array"));
});
