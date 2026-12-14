import { buildChatAdminCharacterContext, assertChatAdminReplySemantics } from "../../src/lib/chatAdminPolicy.mjs";
import { defaultChatAdminSalesPlaybook } from "../../src/lib/chatAdminSalesPlaybook.mjs";
import { buildChatAdminModelRequest } from "../../src/lib/chatAdminModelPolicy.mjs";
import { runReplyQualityGate } from "../../src/lib/replyQualityPolicy.mjs";
import { generateChatAdminAiReplies, ChatAdminAiProviderError } from "../../src/lib/chatAdminAiProvider.mjs";
import { CHAT_ADMIN_PERSONA_EXAMPLES } from "../../src/lib/chatAdminPersonaExamples.mjs";
import { fileURLToPath } from "node:url";

// Live Venice quality preflight with a synthetic adult test persona only.
// No database, no customer data, no other provider. The key comes from the
// staging environment secret VENICE_API_KEY and is never printed.
const SYNTHETIC_CHARACTER = Object.freeze({
  id: "synthetic-character", workspace_id: "synthetic-workspace", revision: 1, status: "active",
  display_name: "Synthetic Model", public_age: 29,
  bio: "Fiktive erwachsene Testpersona fuer einen technischen Qualitaetstest.",
  location: null, languages: ["Deutsch"], personality: "warm, rar, verspielt",
  writing_style: "kurz, natuerlich, warm", emoji_style: "sparsam", sentence_style: "kurz",
  typical_phrases: [], forbidden_phrases: ["Als KI", "kein richtiger Mensch"],
  flirt_style: "erwachsen, einwilligend, anmachend",
  sales_rules: "Keine erfundenen Preise, kein Druck, nur Erwachsene.",
  // Explicit empty playbook: this synthetic persona sells nothing. Without
  // it, the context would carry the demo playbook's prices, which the model
  // then quotes even though no offer is requested (gate: price not permitted).
  sales_playbook: Object.freeze({ ...defaultChatAdminSalesPlaybook(), offers: Object.freeze([]) }),
  example_messages: [],
});

export async function runVenicePreflight({ env = process.env, fetchImpl = fetch, examples = CHAT_ADMIN_PERSONA_EXAMPLES, log = console.log } = {}) {
  if (typeof env?.VENICE_API_KEY !== "string" || env.VENICE_API_KEY === "") {
    throw new ChatAdminAiProviderError("ai_provider_not_configured");
  }
  let failures = 0;
  for (const [index, example] of examples.entries()) {
    const context = buildChatAdminCharacterContext(SYNTHETIC_CHARACTER, example.message);
    const request = buildChatAdminModelRequest(context);
    try {
      const generated = await runReplyQualityGate({
        generate: async feedback => generateChatAdminAiReplies({
          env: { VENICE_API_KEY: env.VENICE_API_KEY },
          instructions: request.input[0].content,
          userContent: request.input[1].content,
          feedback,
          signal: AbortSignal.timeout(60_000),
          fetchImpl,
        }),
        readReplies: result => assertChatAdminReplySemantics(JSON.parse(result.text).replies, example.message, null),
        onAttempt: async () => {},
        recentReplies: [], knownInterests: [], currentMessage: example.message,
        inputChars: context.length, inputLimit: 80_000,
      });
      const replies = JSON.parse(generated.text).replies;
      log(`CASE ${index + 1} PASS ${example.message} => ${replies.join(" | ")}`);
    } catch (error) {
      failures++;
      const reason = `${typeof error?.code === "string" ? error.code : error?.name ?? "unknown"}${error?.status ? `/http_${error.status}` : ""}${error?.sample ? ` sample=${JSON.stringify(error.sample)}` : ""}`;
      log(`CASE ${index + 1} FAIL ${example.message} reason=${reason}`);
    }
  }
  log(`VENICE_PREFLIGHT_CASES=${examples.length} VENICE_PREFLIGHT_FAILURES=${failures}`);
  return failures;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const failures = await runVenicePreflight({});
    console.log(failures === 0 ? "CHAT_ADMIN_VENICE_PREFLIGHT=PASS" : "CHAT_ADMIN_VENICE_PREFLIGHT=FAIL");
    if (failures !== 0) process.exitCode = 1;
  } catch (error) {
    console.error(`CHAT_ADMIN_VENICE_PREFLIGHT=BLOCK reason=${error?.code ?? "unknown"}`);
    process.exitCode = 1;
  }
}
