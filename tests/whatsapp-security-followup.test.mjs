import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { readBoundedFormDataRequest } from "../src/lib/httpMutationPolicy.mjs";
import {
  isWhatsAppCloudWorkspaceAllowed,
  validateWhatsAppCloudSignature,
  validateWhatsAppCloudVerifyToken,
  whatsappCloudMinimumSecretLength,
} from "../src/lib/whatsappCloudInboundPolicy.mjs";

test("the 24 hour window counts only messages of the sending connection", async () => {
  const source = await readFile("src/lib/supabase/server.ts", "utf8");
  const start = source.indexOf("export async function loadWhatsAppCloudReplyContext");
  const body = source.slice(start, source.indexOf("type WhatsAppSendRow", start));
  assert.match(body, /\["whatsapp_social_connection_id", connection\.data\.id\]/u);
});

test("production needs a verify token and app secret of at least 24 characters", () => {
  const minimumLength = whatsappCloudMinimumSecretLength({ FANMIND_RUNTIME_ENVIRONMENT: "production" });
  assert.equal(minimumLength, 24);
  assert.equal(whatsappCloudMinimumSecretLength({ FANMIND_RUNTIME_ENVIRONMENT: "staging" }), 1);
  for (const [length, ok] of [[23, false], [24, true]]) {
    const secret = "x".repeat(length);
    const rawBody = Buffer.from("{}");
    const signatureHeader = `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
    assert.equal(validateWhatsAppCloudVerifyToken({ configuredToken: secret, receivedToken: secret, minimumLength }).ok, ok);
    assert.equal(validateWhatsAppCloudSignature({ rawBody, signatureHeader, configuredAppSecret: secret, minimumLength }).ok, ok);
  }
});

test("the workspace limit applies to incoming messages before anything is written", async () => {
  const staging = { FANMIND_RUNTIME_ENVIRONMENT: "staging" };
  assert.equal(isWhatsAppCloudWorkspaceAllowed(staging, "a"), true);
  assert.equal(isWhatsAppCloudWorkspaceAllowed({ ...staging, FANMIND_WHATSAPP_WORKSPACE_ID: "a" }, "a"), true);
  assert.equal(isWhatsAppCloudWorkspaceAllowed({ ...staging, FANMIND_WHATSAPP_WORKSPACE_ID: "a" }, "b"), false);
  // Production, also without a runtime name: only one valid ID admits anybody.
  const own = "11111111-1111-4111-8111-111111111111";
  for (const production of [{}, { FANMIND_RUNTIME_ENVIRONMENT: "production" }]) {
    for (const value of [undefined, "", "a", "all", `${own},${own}`]) {
      const environment = { ...production, FANMIND_WHATSAPP_WORKSPACE_ID: value };
      for (const asked of [own, value]) {
        assert.equal(isWhatsAppCloudWorkspaceAllowed(environment, asked), false, String(value));
      }
    }
    const limited = { ...production, FANMIND_WHATSAPP_WORKSPACE_ID: own };
    assert.equal(isWhatsAppCloudWorkspaceAllowed(limited, own), true);
    assert.equal(isWhatsAppCloudWorkspaceAllowed(limited, "22222222-2222-4222-8222-222222222222"), false);
  }
  const source = await readFile("src/lib/whatsappWebhook.ts", "utf8");
  const check = source.indexOf("!isWhatsAppCloudWorkspaceAllowed(");
  assert.ok(check > 0 && check < source.indexOf("await linkWhatsAppCloudContactThread("));
});

test("the connect form is limited by the bytes actually sent", async () => {
  const request = new Request("https://fanmind.invalid/", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: `accessToken=${"a".repeat(9_000)}`,
  });
  assert.equal((await readBoundedFormDataRequest(request, 8_000)).reason, "payload_too_large");
  const route = await readFile("src/app/api/integrations/whatsapp/connect/route.ts", "utf8");
  assert.match(route, /readBoundedFormDataRequest\(request, 8_000\)/u);
  assert.doesNotMatch(route, /request\.formData\(\)/u);
});
