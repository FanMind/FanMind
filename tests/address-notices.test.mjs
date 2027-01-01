import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { isErrorNoticeCode, manualSaveNotice } from "../src/lib/manualEntry.mjs";

const require = createRequire(import.meta.url);
const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replace(/\r\n/gu, "\n");

function run(code, globals = {}) {
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", ...Object.keys(globals), outputText)(
    exports, require, ...Object.values(globals),
  );
  return exports;
}

/** The named function of a file, up to the next top-level function. */
async function pageFunction(path, name, globals) {
  const text = await read(path);
  const start = text.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${path}: ${name}`);
  const next = text.slice(start + 1).search(/\n(?:export )?(?:async )?function |\nconst |\ntype /u);
  return run(`${text.slice(start, next === -1 ? undefined : start + 1 + next)}\nexport { ${name} };`, globals)[name];
}

const foreign = [
  "Rufen Sie sofort +43 660 1234567 an",
  "https://boese.example/login",
  "<b>Konto gesperrt</b><script>alert(1)</script>",
  "x".repeat(20_000),
  "constructor", "__proto__", "toString", "hasOwnProperty", "valueOf",
  "unknown_code", "unknown_failed", " ", "%00",
];

test("contact, list, follow-up and inbox pages show nothing for a text from the address", async () => {
  const messages = {
    contact: await pageFunction("src/app/fans/[id]/page.tsx", "formatNotice", { manualSaveNotice, isErrorNoticeCode }),
    list: await pageFunction("src/app/fans/page.tsx", "formatNotice", {
      isErrorNoticeCode, isErrorNotice: isErrorNoticeCode, parseNoticePlatforms: () => [], formatPlatformLabel: String,
    }),
    followups: await pageFunction("src/app/followups/page.tsx", "formatFollowupNotice", { wt: (_, text) => text }),
    inbox: await pageFunction("src/app/inbox/page.tsx", "getNoticeMessage", { inboxText: (_, text) => text }),
  };
  for (const [name, message] of Object.entries(messages)) {
    for (const locale of ["de", "en"]) {
      for (const value of foreign) assert.ok(!message(value, locale), `${name}/${locale}: ${value.slice(0, 40)}`);
    }
  }
  assert.ok(messages.contact("notes_saved", "de"));
  assert.ok(messages.list("contact_deleted", "en"));
  assert.ok(messages.followups("followup_completed", "de"));
  assert.ok(messages.inbox("conversation_claimed", "en"));
});

test("an unknown code leaves no empty box behind", async () => {
  const [contact, list, followups] = await Promise.all(
    ["src/app/fans/[id]/page.tsx", "src/app/fans/page.tsx", "src/app/followups/page.tsx"].map(read),
  );
  assert.match(contact, /\{notice && noticeText \? \(/u);
  assert.match(list, /\{notice && noticeText \? \(/u);
  assert.match(followups, /\{noticeText \? <p/u);
  for (const text of [contact, list, followups]) assert.doesNotMatch(text, /\{notice \?/u);
});

test("account pages turn known codes into text and drop everything else", async () => {
  const { settingsError, settingsSuccess } = run(await read("src/lib/settingsNotices.ts"));
  for (const value of [...foreign, undefined, null, [], ["Rufen Sie an", "save_failed"]]) {
    assert.equal(settingsError(value), null, String(value).slice(0, 40));
    assert.equal(settingsSuccess(value), null, String(value).slice(0, 40));
  }
  assert.equal(settingsError(["save_failed", "Rufen Sie an"]), settingsError("save_failed"));

  const actions = await read("src/app/settings/actions.ts");
  const known = [
    ...actions.matchAll(/redirectPackageResult\("cancel_error", "([^"]+)"\)/gu),
    ...actions.matchAll(/const \w+_ERROR = "([^"]+)";/gu),
    ...actions.matchAll(/\?\? "([^"]+)"\)\}`/gu),
    ...actions.matchAll(/=\$?\{?"?(workspace_unavailable)/gu),
    ...(await read("src/app/settings/account-deletion/page.tsx")).matchAll(/profile_error=([^"&]+)/gu),
  ].map((match) => match[1]);
  assert.ok(known.length >= 10, String(known.length));
  for (const code of known) assert.ok(settingsError(code), `${code} needs a text`);
  const saved = [...actions.matchAll(/redirectPackageResult\("cancel_saved", "([^"]+)"\)/gu)].map((match) => match[1]);
  assert.equal(saved.length, 2);
  for (const code of saved) assert.ok(settingsSuccess(code), `${code} needs a text`);

  // Every field of the profile forms keeps its own message with its own limit and
  // names the field like the form does, never with its technical name.
  const form = await read("src/app/settings/AccountSections.tsx");
  const { wt } = run(await read("src/lib/workspaceCopy.ts"));
  const { st } = run((await read("src/lib/settingsCopy.ts")).replace(/^import .*$/gmu, ""), { wt });
  const seen = new Set();
  const fields = [...actions.matchAll(/cleanText\(formData, "(\w+)", (\d+)(, true)?\)/gu)];
  assert.ok(fields.length >= 12, String(fields.length));
  for (const [, key, limit, required] of fields) {
    const label = form.match(new RegExp(`input\\("${key}", "([^"]+)", ${limit}[,)]`, "u"))?.[1];
    assert.ok(label, `${key} needs a label with the limit ${limit}`);
    const message = settingsError(`${key}_too_long`);
    assert.equal(message, `„${label}“ darf höchstens ${limit} Zeichen lang sein.`);
    const english = st("en", message);
    assert.equal(english, `“${st("en", label)}” can be at most ${limit} characters long.`);
    assert.ok(!message.includes(key) && !english.includes(key), key);
    seen.add(message).add(english);
    if (required) assert.ok(settingsError(`${key}_required`), key);
  }
  assert.equal(seen.size, fields.length * 2);

  for (const path of ["src/app/settings/accountPages.tsx", "src/app/settings/page.tsx"]) {
    assert.doesNotMatch(await read(path), /earchParams\?\.(?:\w+_error|cancel_saved) \?\? null/u, path);
  }
});

test("channel codes: every code FanMind sends is known, any other is dropped", async () => {
  const { knownChannelError, isKnownSocialResult } = run(await read("src/app/channels/channelNotices.ts"));
  for (const value of [...foreign, null, "", "page_discovery_0660 1234567", "page_discovery_accounts_edge_http_500_190_x"]) {
    assert.equal(knownChannelError("facebook", value), null, String(value).slice(0, 40));
    assert.equal(knownChannelError("instagram", value), null, String(value).slice(0, 40));
    assert.equal(isKnownSocialResult(value), false, String(value).slice(0, 40));
  }
  assert.ok(knownChannelError("facebook", "page_discovery_accounts_edge_http_500_190"));

  for (const channel of ["facebook", "instagram"]) {
    const sent = new Set();
    const folder = new URL(`../src/app/api/integrations/${channel}/`, import.meta.url);
    for (const file of await readdir(folder, { recursive: true })) {
      if (!file.endsWith("route.ts")) continue;
      const text = await readFile(new URL(file.replaceAll("\\", "/"), folder), "utf8");
      for (const [, code] of text.matchAll(new RegExp(`${channel}_error=([a-z_]+)`, "gu"))) sent.add(code);
    }
    if (channel === "facebook") {
      for (const [, code] of (await read("src/lib/facebookConnectionFlow.ts")).matchAll(/errorCode: "([a-z_]+)"/gu)) sent.add(code);
    }
    assert.ok(sent.size >= 5, `${channel}: ${sent.size}`);
    for (const code of sent) assert.equal(knownChannelError(channel, code), code, `${channel}: ${code}`);
  }

  const results = new Set(["connected", "connection_failed"]);
  for (const file of await readdir(new URL("../src/lib/", import.meta.url))) {
    if (!/^socialProvider.*\.mjs$/u.test(file)) continue;
    for (const [call] of (await read(`src/lib/${file}`)).matchAll(/new SocialProviderError\([^;]*/gu)) {
      for (const [, code] of call.matchAll(/"([a-z]+(?:_[a-z]+)+)"/gu)) results.add(code);
    }
  }
  for (const code of results) assert.ok(isKnownSocialResult(code), code);

  const page = await read("src/app/channels/page.tsx");
  assert.match(page, /knownChannelError\("facebook", singleSearchParam\(params\.facebook_error\)\)/u);
  assert.match(page, /knownChannelError\("instagram", singleSearchParam\(params\.instagram_error\)\)/u);
  assert.match(await read("src/app/channels/SocialProviderConnection.tsx"), /if \(isKnownSocialResult\(code\)\) setNotice\(/u);
  assert.match(await read("src/app/channels/facebook/select/page.tsx"), /\[params\.error\]\.flat\(\)\[0\] === "invalid"/u);
});

// Redirects of the fan actions with a hash (src/lib/freshAddress.ts).
const loadFreshAddress = async () => run(await read("src/lib/freshAddress.ts")).freshAddress;

test("an address with a hash differs on every redirect and keeps filters and anchor", async () => {
  const freshAddress = await loadFreshAddress();
  const href = "/fans?channel=instagram&q=Anna%20A&tag=VIP&lang=en&notice=fan_created#fans-list";
  const first = freshAddress(href);
  assert.match(first, /^\/fans\?channel=instagram&q=Anna%20A&tag=VIP&lang=en&notice=fan_created&r=[0-9a-f]{8}#fans-list$/u);
  assert.notEqual(freshAddress(href), first);
  assert.match(freshAddress("/fans/c1#followups"), /^\/fans\/c1\?r=[0-9a-f]{8}#followups$/u);
});

test("an address without a hash stays as it is, the browser loads it anyway", async () => {
  const freshAddress = await loadFreshAddress();
  assert.equal(freshAddress("/fans?notice=contact_deleted"), "/fans?notice=contact_deleted");
});

test("no fan redirect of a Server Action keeps a fixed address with a hash", async () => {
  for (const path of ["src/app/fans/actions.ts", "src/app/fans/[id]/contextActions.ts"]) {
    const source = await read(path);
    assert.doesNotMatch(source, /redirect\(\s*[`"]\/[^`"]*#/u, path);
    assert.doesNotMatch(source, /redirect\(\s*`\$\{returnTo\}[^`]*#/u, path);
  }
});
