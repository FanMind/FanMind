import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { isMetaChannelEnabled } from "../src/lib/channelAvailability.mjs";
import { isWhatsAppEnabledForWorkspace } from "../src/lib/whatsappCloudSendPolicy.mjs";

const channels = { facebook: "FANMIND_FACEBOOK_ENABLED", instagram: "FANMIND_INSTAGRAM_ENABLED" };
const source = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

for (const [channel, name] of Object.entries(channels)) {
  test(`${channel} is off in Production until its own switch is on`, () => {
    for (const environment of [{}, { FANMIND_RUNTIME_ENVIRONMENT: "production" }, { NODE_ENV: "development" }]) {
      assert.equal(isMetaChannelEnabled(environment, channel), false);
      assert.equal(isMetaChannelEnabled({ ...environment, [name]: "true" }, channel), true);
      assert.equal(isMetaChannelEnabled({ ...environment, [name]: "1" }, channel), false);
    }
    const other = Object.values(channels).find((entry) => entry !== name);
    assert.equal(isMetaChannelEnabled({ FANMIND_RUNTIME_ENVIRONMENT: "production", [other]: "true" }, channel), false);
  });

  test(`${channel} stays on for test systems without a new setting`, () => {
    for (const runtime of ["staging", "test", "development"]) {
      assert.equal(isMetaChannelEnabled({ FANMIND_RUNTIME_ENVIRONMENT: runtime }, channel), true);
      assert.equal(isMetaChannelEnabled({ FANMIND_RUNTIME_ENVIRONMENT: runtime, [name]: "false" }, channel), false);
    }
  });
}

test("WhatsApp keeps its own switch, off without it", () => {
  assert.equal(isWhatsAppEnabledForWorkspace({ FANMIND_RUNTIME_ENVIRONMENT: "production" }, "w"), false);
  assert.equal(isWhatsAppEnabledForWorkspace({ FANMIND_WHATSAPP_ENABLED: "true" }, "w"), true);
  assert.equal(isMetaChannelEnabled({ FANMIND_RUNTIME_ENVIRONMENT: "staging" }, "whatsapp"), false);
});

test("every route that connects or sends checks the switch, receiving and removing do not", async () => {
  const guarded = [
    ["src/app/api/integrations/facebook/start/route.ts", "facebook"],
    ["src/app/api/integrations/facebook/callback/route.ts", "facebook"],
    ["src/app/api/integrations/facebook/select/route.ts", "facebook"],
    ["src/app/channels/facebook/select/page.tsx", "facebook"],
    ["src/app/api/integrations/instagram/start/route.ts", "instagram"],
    ["src/app/api/integrations/instagram/callback/route.ts", "instagram"],
  ];
  for (const [path, channel] of guarded) {
    assert.ok((await source(path)).includes(`if (!isMetaChannelEnabled(process.env, "${channel}"))`), path);
  }
  assert.match(await source("src/app/api/integrations/meta/send/route.ts"), /isChannelEnabled: \(platform\) => isMetaChannelEnabled\(process\.env, platform\)/u);
  for (const path of [
    "src/app/api/webhooks/meta/route.ts",
    "src/app/api/integrations/facebook/disconnect/route.ts",
    "src/app/api/integrations/instagram/disconnect/route.ts",
    "src/app/api/integrations/whatsapp/disconnect/route.ts",
  ]) {
    assert.doesNotMatch(await source(path), /isMetaChannelEnabled|isWhatsAppEnabledForWorkspace/u, path);
  }
});
