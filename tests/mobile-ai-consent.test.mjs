import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  AI_CONSENT_TEXT,
  aiConsentStorageKey,
  createAiConsentRecord,
  isValidAiConsentRecord,
  preferredAiConsentLanguage,
} from "../apps/mobile/src/lib/aiConsentPolicy.mjs";
import { assertSecureStorageLogicalKey } from "../apps/mobile/src/lib/secureStorageKeyPolicy.mjs";

const read = (path) => readFile(new URL(`../apps/mobile/${path}`, import.meta.url), "utf8");

test("consent is account-bound, versioned and fail-closed", () => {
  const key = aiConsentStorageKey("0f8fad5b-d9cb-469f-a165-70867728950e");
  assert.equal(assertSecureStorageLogicalKey(key), key);
  assert.equal(aiConsentStorageKey(undefined), null);
  assert.equal(aiConsentStorageKey("a/b"), null);
  assert.equal(isValidAiConsentRecord(createAiConsentRecord()), true);
  for (const raw of [null, "", "true", "{}", "x", '{"version":0,"grantedAt":"2026-12-29T00:00:00Z"}', '{"version":1}']) {
    assert.equal(isValidAiConsentRecord(raw), false);
  }
});

test("consent text exists in German and English and names the recipient", () => {
  assert.equal(preferredAiConsentLanguage("de-AT"), "de");
  assert.equal(preferredAiConsentLanguage("en-US"), "en");
  assert.equal(preferredAiConsentLanguage(undefined), "de");
  assert.deepEqual(Object.keys(AI_CONSENT_TEXT.de), Object.keys(AI_CONSENT_TEXT.en));
  assert.equal(AI_CONSENT_TEXT.de.data.length, AI_CONSENT_TEXT.en.data.length);
  for (const text of Object.values(AI_CONSENT_TEXT)) assert.match(text.intro, /OpenAI/u);
});

test("consent text covers transfer, retention, withdrawal, third parties and controller", () => {
  for (const [language, text] of Object.entries(AI_CONSENT_TEXT)) {
    assert.match(text.transfer, /USA/u);
    assert.match(text.transfer, /30/u);
    assert.match(text.thirdParties, language === "de" ? /sensiblen Daten/u : /sensitive data/u);
    assert.match(text.revoke, language === "de" ? /nicht zurückgeholt/u : /cannot be recalled/u);
    assert.match(text.controller, /Guggenberger/u);
    assert.match(text.data.join(" "), /WhatsApp/u);
    assert.doesNotMatch(Object.values(text).flat().join(" "), /handle/iu);
    assert.match(text.data.join(" "), language === "de" ? /Telefonnummern oder E-Mail-Adressen enthalten/u : /may contain phone numbers or email addresses/u);
    assert.match(text.data[0], language === "de" ? /Benutzername/u : /username/u);
    assert.doesNotMatch(Object.values(text).flat().join(" "), /store: false/u);
  }
});

test("the dialog renders every consent paragraph", async () => {
  const dialog = await read("src/components/AiConsentDialog.tsx");
  for (const field of ["intro", "purpose", "transfer", "thirdParties", "revoke", "controller"]) {
    assert.ok(dialog.includes(`text.${field}}`), field);
  }
});

test("every AI request is guarded by consent before the network call", async () => {
  const [api, detail] = await Promise.all([
    read("src/lib/api.ts"),
    read("app/(app)/contacts/[id].tsx"),
  ]);
  const calls = api.split("export async function ").slice(1);
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.ok(call.indexOf("hasAiConsent(") >= 0);
    assert.ok(call.indexOf("hasAiConsent(") < call.indexOf("fetch("));
  }
  assert.ok(detail.indexOf("setAiConsentVisible(true)") < detail.indexOf("requestReplySuggestions({"));
});
