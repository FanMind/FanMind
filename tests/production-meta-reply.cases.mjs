// Replying by click in Production: one workspace, a bounded review access and
// never more than the channel itself allows. Synthetic values only; no network.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { isMetaReplyEnabledForWorkspace, selectMetaReplyBoxes } from "../src/lib/metaReplyPolicy.mjs";
import {
  CHANNEL_ACTIONS, META_REPLY_ACTIONS, META_REPLY_REVIEW_ACTIONS, channelInput,
  metaReplyPlan, metaReplyReadiness, metaReplyReviewState, renderChannelConfiguration,
} from "../scripts/operations/channel-runtime-policy.mjs";
import {
  META_REPLY_LIMIT_MARKERS, assertProductionMetaReplyLimit, assertProductionMetaReplyStorage,
} from "../scripts/operations/production-meta-runtime.mjs";

const OWN = "aaaaaaaa-1111-4111-8111-111111111111";
const REVIEW = "cccccccc-3333-4333-8333-333333333333";
const FOREIGN = "bbbbbbbb-2222-4222-8222-222222222222";
const NOW = Date.parse("2027-01-10T15:00:00Z");
const source = (path) => readFileSync(path, "utf8").replace(/\r\n/gu, "\n");

const ON = { FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_META_REPLY_ENABLED: "true", FANMIND_META_REPLY_WORKSPACE_ID: OWN };
const reviewed = (until, extra = REVIEW) => ({ ...ON, FANMIND_META_REPLY_REVIEW_WORKSPACE_ID: extra, FANMIND_META_REPLY_REVIEW_UNTIL: until });

test("the review workspace may reply only through the named day and only beside a valid own one", () => {
  const allowed = (environment, id = REVIEW, now = NOW) => isMetaReplyEnabledForWorkspace(environment, id, now);
  assert.equal(allowed(reviewed("2027-01-10")), true);
  assert.equal(allowed(reviewed("2027-03-11")), true);
  assert.equal(allowed(reviewed("2027-02-01"), OWN), true);
  assert.equal(allowed(reviewed("2027-02-01"), FOREIGN), false);
  for (const until of [undefined, "", "2027-01-09", "2027-03-12", "2027-02-30", "soon"]) {
    assert.equal(allowed(reviewed(until)), false, String(until));
  }
  // It closes by itself.
  assert.equal(allowed(reviewed("2027-01-10"), REVIEW, Date.parse("2027-01-11T00:00:00Z")), false);
  for (const patch of [{ FANMIND_META_REPLY_ENABLED: "false" }, { FANMIND_META_REPLY_WORKSPACE_ID: undefined },
    { FANMIND_META_REPLY_WORKSPACE_ID: "all" }, { FANMIND_META_REPLY_WORKSPACE_ID: REVIEW }]) {
    const environment = { ...reviewed("2027-02-01"), ...patch };
    assert.equal(allowed(environment, FOREIGN), false, JSON.stringify(patch));
    if (patch.FANMIND_META_REPLY_WORKSPACE_ID !== REVIEW) assert.equal(allowed(environment), false, JSON.stringify(patch));
  }
  // Test systems know no review entry and stay as before.
  const staging = { ...reviewed("2027-02-01"), FANMIND_RUNTIME_ENVIRONMENT: "staging" };
  assert.equal(allowed(staging), false);
  assert.equal(allowed({ ...staging, FANMIND_META_REPLY_WORKSPACE_ID: "" }, FOREIGN), true);
});

test("replying never reaches further than the channel of the message", () => {
  const messages = ["facebook", "instagram"].map((platform) => ({
    direction: "inbound", source_platform: platform, message_type: "dm", source_type: `${platform}_messages`,
    external_message_id: `m-${platform}`, conversation_id: `c-${platform}`,
  }));
  const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const boxes = (environment, id) => selectMetaReplyBoxes(environment, id, messages).map(({ platform }) => platform);
  const reply = reviewed(day(5));
  assert.deepEqual(boxes(reply, OWN), []);
  assert.deepEqual(boxes(reply, REVIEW), []);
  const channels = {
    ...reply,
    FANMIND_FACEBOOK_ENABLED: "true", FANMIND_FACEBOOK_WORKSPACE_ID: OWN,
    FANMIND_INSTAGRAM_ENABLED: "true", FANMIND_INSTAGRAM_WORKSPACE_ID: OWN,
    FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID: REVIEW, FANMIND_INSTAGRAM_REVIEW_UNTIL: day(5),
  };
  assert.deepEqual(boxes(channels, OWN), ["facebook", "instagram"]);
  // Facebook has no review access, so the reviewer replies on Instagram alone.
  assert.deepEqual(boxes(channels, REVIEW), ["instagram"]);
  assert.deepEqual(boxes({ ...channels, FANMIND_INSTAGRAM_ENABLED: "false" }, REVIEW), []);
  assert.deepEqual(boxes({ ...channels, FANMIND_INSTAGRAM_REVIEW_UNTIL: day(-1) }, REVIEW), []);
  assert.deepEqual(boxes({ ...channels, FANMIND_FACEBOOK_ENABLED: "false" }, OWN), ["instagram"]);
});

const base = { SUPABASE_SERVICE_ROLE_KEY: "synthetic" };
const plan = (action, values = base, input = {}, encryptionValid = true) => metaReplyPlan(action, values, channelInput({
  CHANNEL_META_REPLY_WORKSPACE_ID: OWN, CHANNEL_META_REPLY_REVIEW_WORKSPACE_ID: REVIEW,
  CHANNEL_META_REPLY_REVIEW_UNTIL: "2027-02-01", ...input,
}), { encryptionValid, now: NOW });

test("the review entry is opened, closed and cleared by its own actions and the switch", () => {
  const values = parseEnv(renderChannelConfiguration("KEEP=1\n", [], plan("enable-meta-reply")));
  const opened = renderChannelConfiguration("KEEP=1\n", [], plan("allow-meta-reply-review-workspace", { ...base, ...values }));
  const stored = { ...base, ...values, ...parseEnv(opened) };
  assert.equal(metaReplyReviewState(stored, NOW), "active");
  assert.equal(isMetaReplyEnabledForWorkspace({ ...stored, FANMIND_RUNTIME_ENVIRONMENT: "production" }, REVIEW, NOW), true);
  assert.equal(renderChannelConfiguration(opened, [], plan("remove-meta-reply-review-workspace", {}, {}, false)), "KEEP=1\n");
  assert.deepEqual(Object.keys(plan("disable-meta-reply", stored)).sort(), Object.keys(stored).filter((name) => name.startsWith("FANMIND_META_REPLY_")).sort());
  // A repeated enable keeps a running entry, switching on again drops a left-over one.
  assert.ok(!("FANMIND_META_REPLY_REVIEW_UNTIL" in plan("enable-meta-reply", stored)));
  assert.ok("FANMIND_META_REPLY_REVIEW_UNTIL" in plan("enable-meta-reply", { ...stored, FANMIND_META_REPLY_ENABLED: undefined }));
  const allow = (patch, input) => () => plan("allow-meta-reply-review-workspace", { ...base, ...values, ...patch }, input);
  assert.throws(allow({ FANMIND_META_REPLY_ENABLED: undefined }), /meta_reply_not_limited_to_one_workspace/u);
  assert.throws(allow({ FANMIND_META_REPLY_WORKSPACE_ID: "all" }), /meta_reply_not_limited_to_one_workspace/u);
  assert.throws(allow({}, { CHANNEL_META_REPLY_REVIEW_WORKSPACE_ID: "all" }), /channel_input_invalid/u);
  assert.throws(allow({}, { CHANNEL_META_REPLY_REVIEW_WORKSPACE_ID: OWN }), /meta_reply_review_workspace_is_own/u);
  assert.throws(allow({ FANMIND_META_REPLY_REVIEW_WORKSPACE_ID: FOREIGN }), /meta_reply_review_configuration_conflict/u);
  for (const until of ["", "2027-01-09", "2027-03-12", "2027-02-30"]) {
    assert.throws(allow({}, { CHANNEL_META_REPLY_REVIEW_UNTIL: until }), /meta_reply_review_until_invalid/u, until);
  }
  assert.deepEqual(metaReplyReadiness(values), { enabled: true, workspace: true });
});

test("replying is switched on only when the send log answers", async () => {
  const values = { SUPABASE_SERVICE_ROLE_KEY: "synthetic-key" };
  const calls = [];
  await assertProductionMetaReplyStorage(values, async (url, options) => { calls.push([url, options.method]); return Response.json([]); });
  assert.deepEqual(calls, [["https://drqkpdvtbbrrdwmtrodz.supabase.co/rest/v1/meta_reply_send_requests?select=id&limit=1", undefined]]);
  for (const answer of [() => Response.json({ message: "missing" }, { status: 404 }), () => Response.json({}),
    () => Response.json([{}, {}]), () => { throw new Error("synthetic private detail"); }]) {
    await assert.rejects(assertProductionMetaReplyStorage(values, async () => answer()), /^Error: meta_reply_table_unavailable$/u);
  }
});

test("the Production controller checks release and table before writing", () => {
  assert.doesNotThrow(() => assertProductionMetaReplyLimit(source));
  for (const path of Object.keys(META_REPLY_LIMIT_MARKERS)) {
    assert.throws(() => assertProductionMetaReplyLimit((file) => (file === path ? "" : source(file))), /^Error: meta_reply_limit_missing_in_release$/u);
  }
  const controller = source("scripts/operations/production-meta-runtime.mjs");
  const write = controller.indexOf("await productionMetaTransaction(");
  const gate = controller.indexOf("if(action==='enable-meta-reply'||action==='allow-meta-reply-review-workspace'){");
  assert.ok(gate > 0 && gate < controller.indexOf("await assertProductionMetaReplyStorage(values);"));
  assert.ok(controller.indexOf("await assertProductionMetaReplyStorage(values);") < write);
  const workflow = source(".github/workflows/production-meta-runtime.yml");
  for (const name of ["WORKSPACE_ID", "REVIEW_WORKSPACE_ID", "REVIEW_UNTIL"]) {
    const variable = `FANMIND_PRODUCTION_META_REPLY_${name}`;
    const value = name === "REVIEW_UNTIL" ? `vars.${variable}` : `secrets.${variable} || vars.${variable}`;
    assert.ok(workflow.includes(`CHANNEL_META_REPLY_${name}: \${{ ${value} }}`), name);
    assert.ok(new RegExp(`--preserve-env=\\S*CHANNEL_META_REPLY_${name}\\b`, "u").test(workflow), name);
  }
  const listed = workflow.match(/options: \[([^\]]+)\]/u)[1].split(", ");
  const cased = workflow.match(/case "\$ACTION" in ([^)]+)\)/u)[1].split("|");
  assert.deepEqual(cased, listed);
  for (const action of [...META_REPLY_ACTIONS, ...META_REPLY_REVIEW_ACTIONS]) {
    assert.ok(listed.includes(action), action);
    assert.ok(!CHANNEL_ACTIONS.includes(action), action);
  }
});

// Git Bash on Windows; plain "bash" there may be the WSL launcher.
const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";

test("the deployment gate refuses replying without one workspace",
  { skip: process.platform === "win32" && !existsSync(bash) }, () => {
    const script = source("scripts/operations/deploy-isolated-release.sh");
    const gate = script.match(/\nverify_one_workspace_limit\(\) \{\n[\s\S]*?\n\}\n/u)[0];
    const markers = Object.entries(META_REPLY_LIMIT_MARKERS).map(([path, marker]) => `'${path}' '${marker}'`);
    const call = script.indexOf('verify_one_workspace_limit "$RELEASE_DIR" META_REPLY');
    assert.ok(call > 0 && call < script.indexOf('if ! switch_current_link "$RELEASE_DIR"'));
    for (const marker of markers) assert.ok(script.slice(call, call + 500).includes(marker), marker);
    // The running process alone decides here; this checkout carries no .env files.
    const run = (settings) => spawnSync(bash, ["-s"], {
      input: `pm2() { printf '%s' '${JSON.stringify([{ name: "fanmind", pm2_env: settings }])}'; }\n${gate}\n`
        + `FANMIND_PM2_APP_NAME=fanmind; export FANMIND_PM2_APP_NAME\nverify_one_workspace_limit "$PWD/tests" META_REPLY ${markers.join(" ")}\n`,
      encoding: "utf8",
    }).status;
    const on = { FANMIND_META_REPLY_ENABLED: "true" };
    assert.equal(run({}), 0);
    assert.equal(run(on), 11);
    assert.equal(run({ ...on, FANMIND_META_REPLY_WORKSPACE_ID: "all" }), 11);
    assert.equal(run({ ...on, FANMIND_META_REPLY_WORKSPACE_ID: OWN }), 10);
  });
