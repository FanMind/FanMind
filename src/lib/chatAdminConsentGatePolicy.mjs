// ChatAdmin consent and age gates (Aufgaben 2 and 13): pure, fail-closed.
// A character (model) may only be used when a written consent flag and an
// adult (18+) verification are on file. A fan (customer) may only receive
// explicit (adult) content when an adult verification is on file; a missing
// or unknown state always blocks. This module never verifies anyone itself
// and never stores documents; it only evaluates recorded flags.
export class ChatAdminConsentGateError extends Error {
  constructor(code) {
    super(code);
    this.name = "ChatAdminConsentGateError";
    this.code = code;
  }
}

function fail(code) {
  throw new ChatAdminConsentGateError(code);
}

const VERIFIED = "verified";

function stateOf(input, field) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("consent_gate_input_invalid");
  const value = input[field];
  return typeof value === "string" ? value : "missing";
}

// Model gate: written consent AND adult verification must both be verified.
export function evaluateChatAdminModelGate(character) {
  const consent = stateOf(character, "consent_status");
  const age = stateOf(character, "age_verification_status");
  const blockers = [];
  if (consent !== VERIFIED) blockers.push("model_consent_missing");
  if (age !== VERIFIED) blockers.push("model_age_unverified");
  return Object.freeze({
    allowed: blockers.length === 0,
    blockers: Object.freeze(blockers),
    decision: blockers.length === 0 ? "allow" : "block",
  });
}

export function assertChatAdminModelGate(character) {
  const result = evaluateChatAdminModelGate(character);
  if (!result.allowed) fail(result.blockers[0]);
  return character;
}

// Customer gate for explicit content: only a verified adult passes.
// Non-explicit content is not gated here.
export function evaluateChatAdminCustomerExplicitGate(fan) {
  const age = stateOf(fan, "age_verification_status");
  const allowed = age === VERIFIED;
  return Object.freeze({
    allowed,
    blockers: Object.freeze(allowed ? [] : ["customer_age_unverified"]),
    decision: allowed ? "allow" : "block",
  });
}

export function assertChatAdminCustomerExplicitAllowed(fan) {
  const result = evaluateChatAdminCustomerExplicitGate(fan);
  if (!result.allowed) fail("customer_age_unverified");
  return fan;
}
