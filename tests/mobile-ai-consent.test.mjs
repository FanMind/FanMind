import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

import ts from "typescript";

import {
  AI_CONSENT_TEXT,
  aiConsentSessionId,
  aiConsentStorageKey,
  createAiConsentRecord,
  isValidAiConsentRecord,
  preferredAiConsentLanguage,
} from "../apps/mobile/src/lib/aiConsentPolicy.mjs";
import { createAiConsentStore } from "../apps/mobile/src/lib/aiConsentStore.mjs";
import { assertSecureStorageLogicalKey } from "../apps/mobile/src/lib/secureStorageKeyPolicy.mjs";

const USER = "0f8fad5b-d9cb-469f-a165-70867728950e";
const token = (sessionId, extra = {}) =>
  `h.${Buffer.from(JSON.stringify({ session_id: sessionId, ...extra })).toString("base64url")}.s`;
const LOGIN_1 = token("11111111-0000-4000-8000-000000000001");
const LOGIN_2 = token("22222222-0000-4000-8000-000000000002");

// The real secureStorage.ts runs on a simulated device store, because its
// setItem deletes before it writes and a simpler fake would hide that.
const device = { values: new Map(), fail: { get: false, set: false, remove: false } };
globalThis.__fanmindConsentDevice = device;
const STUBS = {
  "expo-secure-store": `
    const { values, fail } = globalThis.__fanmindConsentDevice;
    export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1;
    export async function getItemAsync(key) { if (fail.get) throw new Error("get"); return values.get(key) ?? null; }
    export async function setItemAsync(key, value) { if (fail.set) throw new Error("set"); values.set(key, value); }
    export async function deleteItemAsync(key) { if (fail.remove) throw new Error("remove"); values.delete(key); }`,
  "@/lib/legacySecureStoreNative": `
    const { fail } = globalThis.__fanmindConsentDevice;
    export async function readLegacySecureStoreValue() { if (fail.legacy) throw new Error("legacy"); return null; }
    export async function deleteLegacySecureStoreValue() {}`,
};
const SOURCE = new URL("../apps/mobile/src/", import.meta.url);
// Transpiled here because the CI Node version neither strips types nor has registerHooks.
const dataModule = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const secureStorageModule = ts
  .transpileModule(await readFile(new URL("lib/secureStorage.ts", SOURCE), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  .outputText.replace(/(from\s+)"([^"]+)"/g, (_, from, specifier) => {
    const target = STUBS[specifier]
      ? dataModule(STUBS[specifier])
      : new URL(specifier.replace(/^@\//, ""), SOURCE).href;
    return `${from}"${target}"`;
  });
const secureStoragePath = join(await mkdtemp(join(tmpdir(), "fanmind-consent-")), "secureStorage.mjs");
await writeFile(secureStoragePath, secureStorageModule);
const { clearSecureLocalStorage, invalidateSecureItem, secureSessionStorage } = await import(
  pathToFileURL(secureStoragePath).href
);

function fakeStorage() {
  device.values.clear();
  Object.assign(device.fail, { get: false, set: false, remove: false, legacy: false });
  return { ...secureSessionStorage, invalidateItem: invalidateSecureItem, fail: device.fail };
}

const read = (path) => readFile(new URL(`../apps/mobile/${path}`, import.meta.url), "utf8");

test("consent is account-bound, versioned and fail-closed", () => {
  const key = aiConsentStorageKey("0f8fad5b-d9cb-469f-a165-70867728950e");
  assert.equal(assertSecureStorageLogicalKey(key), key);
  assert.equal(aiConsentStorageKey(undefined), null);
  assert.equal(aiConsentStorageKey("a/b"), null);
  assert.equal(isValidAiConsentRecord(createAiConsentRecord("s1"), "s1"), true);
  assert.equal(isValidAiConsentRecord(createAiConsentRecord("s1"), "s2"), false);
  assert.equal(isValidAiConsentRecord(createAiConsentRecord(undefined), undefined), false);
  for (const raw of [null, "", "true", "{}", "x", '{"version":0,"grantedAt":"2026-12-29T00:00:00Z"}', '{"version":1}']) {
    assert.equal(isValidAiConsentRecord(raw, "s1"), false);
  }
});

test("the login session is read from the access token or treated as missing", () => {
  assert.equal(aiConsentSessionId(LOGIN_1), "11111111-0000-4000-8000-000000000001");
  assert.equal(aiConsentSessionId(token("s1", { name: "Jürgen ✓ ÿ?>" })), "s1");
  for (const bad of [undefined, null, "", "x", "a.b.c", token(undefined), token("a/b"), token(7)]) {
    assert.equal(aiConsentSessionId(bad), null);
  }
});

test("consent is limited to the account and login that granted it", async () => {
  const store = createAiConsentStore(fakeStorage());
  assert.equal(await store.has(USER, LOGIN_1), false);
  await assert.rejects(store.grant(USER, undefined));
  await store.grant(USER, LOGIN_1);
  assert.equal(await store.has(USER, LOGIN_1), true);
  assert.equal(await store.has("another-user", LOGIN_1), false);
  assert.equal(await store.has(USER, undefined), false);
});

test("withdrawal holds when the record cannot be deleted, also after a restart", async () => {
  const storage = fakeStorage();
  const store = createAiConsentStore(storage);
  await store.grant(USER, LOGIN_1);
  storage.fail.remove = true;
  await store.revoke(USER);
  assert.equal(await store.has(USER, LOGIN_1), false);
  assert.equal(await createAiConsentStore(storage).has(USER, LOGIN_1), false);
});

test("withdrawal reports a completely failing storage and still blocks AI", async () => {
  const storage = fakeStorage();
  const store = createAiConsentStore(storage);
  await store.grant(USER, LOGIN_1);
  storage.fail.remove = true;
  storage.fail.set = true;
  await assert.rejects(store.revoke(USER));
  storage.fail.set = false;
  assert.equal(await store.has(USER, LOGIN_1), false);
  assert.equal(await createAiConsentStore(storage).has(USER, LOGIN_2), false);
});

test("a record left behind by a failed logout purge does not count after the next login", async () => {
  const storage = fakeStorage();
  const store = createAiConsentStore(storage);
  await store.grant(USER, LOGIN_1);
  storage.fail.remove = true;
  await assert.rejects(clearSecureLocalStorage());
  storage.fail.remove = false;
  assert.equal(await store.has(USER, LOGIN_2), false);
  assert.equal(await createAiConsentStore(storage).has(USER, LOGIN_2), false);
  await store.grant(USER, LOGIN_2);
  assert.equal(await store.has(USER, LOGIN_2), true);
});

test("a failed grant or read never counts as consent", async () => {
  const storage = fakeStorage();
  const store = createAiConsentStore(storage);
  // The record is written, then the cleanup of older data fails.
  storage.fail.legacy = true;
  await assert.rejects(store.grant(USER, LOGIN_1));
  storage.fail.legacy = false;
  assert.equal(await store.has(USER, LOGIN_1), false);
  assert.equal(await createAiConsentStore(storage).has(USER, LOGIN_1), false);
  await store.grant(USER, LOGIN_1);
  storage.fail.get = true;
  assert.equal(await store.has(USER, LOGIN_1), false);
});

test("the account tab links the privacy policy", async () => {
  assert.match(await read("app/(app)/settings.tsx"), /openURL\("https:\/\/fanmind\.ch\/datenschutz"\)/u);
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
