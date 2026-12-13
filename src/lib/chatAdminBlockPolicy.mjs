// Pure fan block/report gate for ChatAdmin (Jobs 12+14, block part).
// A blocked or reported fan gets no suggestions, no persistence and no
// write path. An active (unblocked) fan keeps the normal manual flow.
// No I/O, no persistence, no sending. Fail closed on malformed state.

export class ChatAdminBlockError extends Error {
  constructor(code) {
    super(code);
    this.name = "ChatAdminBlockError";
    this.code = code;
  }
}

export const CHAT_ADMIN_FAN_BLOCK_STATES = Object.freeze(["active", "blocked", "reported"]);

const STATUS_ALIASES = Object.freeze({
  active: "active",
  unblocked: "active",
  ok: "active",
  allowed: "active",
  blocked: "blocked",
  block: "blocked",
  reported: "reported",
  report: "reported",
  flagged: "reported",
});

function stateFromStatusString(value) {
  const state = STATUS_ALIASES[value.trim().toLowerCase().replace(/[\s-]+/gu, "_")];
  if (!state) throw new ChatAdminBlockError("invalid_fan_block_state");
  return state;
}

// Accepts "active" | "blocked" | "reported", { status }, or
// { blocked: boolean, reported?: boolean }. Conflicting signals throw.
export function normalizeChatAdminFanBlockState(input) {
  if (typeof input === "string") return stateFromStatusString(input);
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ChatAdminBlockError("invalid_fan_block_state");
  }
  const hasStatus = typeof input.status === "string" && input.status.trim() !== "";
  const blockedFlag = input.blocked ?? input.is_blocked ?? input.isBlocked;
  const reportedFlag = input.reported ?? input.is_reported ?? input.isReported;
  if (blockedFlag !== undefined && typeof blockedFlag !== "boolean") {
    throw new ChatAdminBlockError("invalid_fan_block_state");
  }
  if (reportedFlag !== undefined && typeof reportedFlag !== "boolean") {
    throw new ChatAdminBlockError("invalid_fan_block_state");
  }
  const flagState = blockedFlag === true ? "blocked" : reportedFlag === true ? "reported" : "active";
  if (hasStatus) {
    const statusState = stateFromStatusString(input.status);
    const hasTrueFlag = blockedFlag === true || reportedFlag === true;
    const hasFalseFlags = blockedFlag === false || reportedFlag === false;
    if (hasTrueFlag && statusState !== flagState) throw new ChatAdminBlockError("invalid_fan_block_state");
    if (!hasTrueFlag && hasFalseFlags && statusState !== "active") throw new ChatAdminBlockError("invalid_fan_block_state");
    if (!hasTrueFlag && !hasFalseFlags) return statusState;
    return statusState;
  }
  if (blockedFlag === undefined && reportedFlag === undefined) {
    throw new ChatAdminBlockError("invalid_fan_block_state");
  }
  return flagState;
}

export function evaluateChatAdminFanBlock(input) {
  const status = normalizeChatAdminFanBlockState(input);
  const restricted = status !== "active";
  return Object.freeze({
    status,
    restricted,
    canGenerateSuggestions: !restricted,
    canPersist: !restricted,
    canWrite: !restricted,
    canProcessInbound: !restricted,
    decision: restricted ? "block" : "allow",
    reason: restricted ? `fan_${status}` : "fan_active",
  });
}

function assertAllowed(input, action) {
  const result = evaluateChatAdminFanBlock(input);
  if (result.decision === "allow") return result;
  throw new ChatAdminBlockError(`fan_${result.status}_no_${action}`);
}

export function assertChatAdminFanCanGenerateSuggestions(input) {
  return assertAllowed(input, "suggestions");
}

export function assertChatAdminFanCanPersist(input) {
  return assertAllowed(input, "persistence");
}

// A blocked/reported fan must not write into the conversation flow.
export function assertChatAdminFanCanWrite(input) {
  return assertAllowed(input, "write");
}

export function filterChatAdminSuggestionsForFan(input, suggestions) {
  if (!Array.isArray(suggestions)) throw new ChatAdminBlockError("invalid_suggestions");
  const result = evaluateChatAdminFanBlock(input);
  if (result.restricted) return Object.freeze([]);
  return Object.freeze([...suggestions]);
}

export function guardChatAdminFanPersistence(input, record) {
  assertChatAdminFanCanPersist(input);
  return record;
}
