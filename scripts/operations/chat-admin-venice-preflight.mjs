import { buildChatAdminCharacterContext, buildChatAdminFanContext, assertChatAdminReplySemantics } from "../../src/lib/chatAdminPolicy.mjs";
import { CHAT_ADMIN_OFFER_CATEGORIES, defaultChatAdminSalesPlaybook, normalizeChatAdminSalesPlaybook } from "../../src/lib/chatAdminSalesPlaybook.mjs";
import { CHAT_ADMIN_SALES_CONVERSATIONS } from "../../src/lib/chatAdminSalesConversations.mjs";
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
  location: null, languages: ["Deutsch"], personality: "warm, rar, direkt, sinnlich und selbstbewusst; kennt ihren Wert und fuehrt das Gespraech",
  writing_style: "kurz, direkt und begehrend; einfache Woerter, viel Spannung", emoji_style: "sparsam", sentence_style: "kurz",
  typical_phrases: [], forbidden_phrases: ["Als KI", "kein richtiger Mensch"],
  flirt_style: "erwachsen, einwilligend, direkt anmachend und verkaufsstark",
  sales_rules: "Nur hinterlegte Angebote und Preise; warm, rar, erotisch fuehren; nur Erwachsene mit Einwilligung.",
  // Explicit empty playbook: this synthetic persona sells nothing. Without
  // it, the context would carry the demo playbook's prices, which the model
  // then quotes even though no offer is requested (gate: price not permitted).
  sales_playbook: Object.freeze({ ...defaultChatAdminSalesPlaybook(), offers: Object.freeze([]) }),
  example_messages: [],
});

// Sales conversations use a sibling persona that actually sells: four stored
// offers with fixed prices, so explicit price questions must resolve and
// quote exactly the stored price (never an invented one).
const SALES_PRICES = Object.freeze({ photo: 1000, video: 2000, private_photo: 2500, private_video: 4000 });
const salesOffer = (definition, price) => ({
  id: definition.id, name: definition.name, category: definition.category, description: "",
  currency: "EUR", minimumPriceMinor: price, recommendedPriceMinor: price, maximumPriceMinor: price,
  maximumDiscountPercent: 0, delivery: "", exclusivity: "", requiresConfirmation: false, active: true,
});
const SALES_CHARACTER = Object.freeze({
  ...SYNTHETIC_CHARACTER,
  sales_playbook: normalizeChatAdminSalesPlaybook({
    ...defaultChatAdminSalesPlaybook(),
    offers: CHAT_ADMIN_OFFER_CATEGORIES.map(definition => salesOffer(definition, SALES_PRICES[definition.category])),
  }),
});
const SALES_FAN = Object.freeze({
  id: "synthetic-fan", workspace_id: "synthetic-workspace", character_id: "synthetic-character",
  status: "active", display_name: "Synthetic Fan", handle: "@synthetic-fan", platform: "OnlyFans",
  language: "Deutsch", customer_tier: "blue", summary: "Synthetischer erwachsener Testfan.", notes: "",
});
const SALES_CONVERSATION = Object.freeze({
  id: "synthetic-conversation", workspace_id: "synthetic-workspace",
  character_id: "synthetic-character", fan_id: "synthetic-fan",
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

// Ten synthetic sales conversations, up to five fan messages each. Every
// turn runs the real fan-context builder, provider chain, semantics and
// quality gate; the picked variant becomes the confirmed reply, exactly
// like a human operator copying one Vorlage. A conversation fails as soon
// as one turn fails, and an explicit price question must name the stored
// price in at least one variant.
export async function runVeniceConversations({ env = process.env, fetchImpl = fetch, conversations = CHAT_ADMIN_SALES_CONVERSATIONS, log = console.log } = {}) {
  if (typeof env?.VENICE_API_KEY !== "string" || env.VENICE_API_KEY === "") {
    throw new ChatAdminAiProviderError("ai_provider_not_configured");
  }
  let failures = 0;
  for (const conversation of conversations) {
    const messages = [];
    const recentReplies = [];
    let turnIndex = 0;
    try {
      for (const turn of conversation.turns) {
        turnIndex++;
        const now = Date.UTC(2026, 11, 14, 12, turnIndex);
        const context = buildChatAdminFanContext(SALES_CHARACTER, SALES_FAN, SALES_CONVERSATION, messages, turn.message, 80_000, now);
        const request = buildChatAdminModelRequest(context);
        const requestedOffer = JSON.parse(context)?.sales_playbook?.requested_offer ?? null;
        const generated = await runReplyQualityGate({
          generate: async feedback => generateChatAdminAiReplies({
            env: { VENICE_API_KEY: env.VENICE_API_KEY },
            instructions: request.input[0].content,
            userContent: request.input[1].content,
            feedback,
            signal: AbortSignal.timeout(60_000),
            fetchImpl,
          }),
          readReplies: result => assertChatAdminReplySemantics(JSON.parse(result.text).replies, turn.message, requestedOffer),
          onAttempt: async () => {},
          recentReplies, knownInterests: [], currentMessage: turn.message,
          inputChars: context.length, inputLimit: 80_000,
        });
        const replies = JSON.parse(generated.text).replies;
        if (turn.expectPriceMinor) {
          const needle = String(turn.expectPriceMinor / 100);
          if (!replies.some(reply => reply.includes(needle))) {
            const error = new Error("expected_price_missing");
            error.code = "expected_price_missing";
            throw error;
          }
        }
        log(`CONV ${conversation.id} TURN ${turnIndex} PASS ${turn.message} => ${replies.join(" | ")}`);
        const picked = replies[turn.pick] ?? replies[1];
        messages.push(
          { id: `${conversation.id}-in-${turnIndex}`, workspace_id: "synthetic-workspace", character_id: "synthetic-character", fan_id: "synthetic-fan", conversation_id: "synthetic-conversation", direction: "fan_inbound", content: turn.message, created_at: new Date(now).toISOString() },
          { id: `${conversation.id}-out-${turnIndex}`, workspace_id: "synthetic-workspace", character_id: "synthetic-character", fan_id: "synthetic-fan", conversation_id: "synthetic-conversation", direction: "confirmed_reply", content: picked, created_at: new Date(now + 1_000).toISOString() },
        );
        recentReplies.push(picked);
      }
    } catch (error) {
      failures++;
      const reason = `${typeof error?.code === "string" ? error.code : error?.name ?? "unknown"}${error?.status ? `/http_${error.status}` : ""}${error?.sample ? ` sample=${JSON.stringify(error.sample)}` : ""}`;
      log(`CONV ${conversation.id} FAIL turn=${turnIndex} reason=${reason}`);
    }
  }
  log(`VENICE_CONVERSATIONS=${conversations.length} VENICE_CONVERSATION_FAILURES=${failures}`);
  return failures;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const failures = await runVenicePreflight({});
    const conversationFailures = await runVeniceConversations({});
    const ok = failures === 0 && conversationFailures === 0;
    console.log(ok ? "CHAT_ADMIN_VENICE_PREFLIGHT=PASS" : "CHAT_ADMIN_VENICE_PREFLIGHT=FAIL");
    if (!ok) process.exitCode = 1;
  } catch (error) {
    console.error(`CHAT_ADMIN_VENICE_PREFLIGHT=BLOCK reason=${error?.code ?? "unknown"}`);
    process.exitCode = 1;
  }
}
