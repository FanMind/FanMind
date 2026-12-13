import assert from "node:assert/strict";
import test from "node:test";

import {
  assertChatAdminCustomerExplicitAllowed,
  assertChatAdminModelGate,
  evaluateChatAdminCustomerExplicitGate,
  evaluateChatAdminModelGate,
} from "../src/lib/chatAdminConsentGatePolicy.mjs";

test("model needs written consent and adult verification", () => {
  const ok = { consent_status: "verified", age_verification_status: "verified" };
  assert.equal(evaluateChatAdminModelGate(ok).allowed, true);
  assert.equal(assertChatAdminModelGate(ok), ok);
  assert.deepEqual(
    evaluateChatAdminModelGate({ consent_status: "missing", age_verification_status: "verified" }).blockers,
    ["model_consent_missing"],
  );
  assert.throws(
    () => assertChatAdminModelGate({ consent_status: "verified", age_verification_status: "pending" }),
    /model_age_unverified/u,
  );
});

test("customer explicit content needs a verified adult, missing state blocks", () => {
  assert.equal(evaluateChatAdminCustomerExplicitGate({ age_verification_status: "verified" }).allowed, true);
  assert.equal(evaluateChatAdminCustomerExplicitGate({}).allowed, false);
  assert.throws(
    () => assertChatAdminCustomerExplicitAllowed({ age_verification_status: "missing" }),
    /customer_age_unverified/u,
  );
  assert.throws(() => evaluateChatAdminModelGate(null), /consent_gate_input_invalid/u);
});
