// ChatAdmin reply provider chain: Venice Uncensored first, OpenRouter as
// fallback, Mistral as reserve. Keys come only from server env; a provider
// without a key is skipped, and with no key at all generation fails closed.
// No provider content or key is ever logged here.
const PROVIDER_DEFINITIONS = Object.freeze([
  Object.freeze({ id: "venice", keyEnv: "VENICE_API_KEY", modelEnv: "FANMIND_CHAT_ADMIN_VENICE_MODEL", defaultModel: "venice-uncensored-1-2", url: "https://api.venice.ai/api/v1/chat/completions" }),
  Object.freeze({ id: "openrouter", keyEnv: "OPENROUTER_API_KEY", modelEnv: "FANMIND_CHAT_ADMIN_OPENROUTER_MODEL", defaultModel: "cognitivecomputations/dolphin-mistral-24b-venice-edition", url: "https://openrouter.ai/api/v1/chat/completions" }),
  Object.freeze({ id: "mistral", keyEnv: "MISTRAL_API_KEY", modelEnv: "FANMIND_CHAT_ADMIN_MISTRAL_MODEL", defaultModel: "mistral-large-latest", url: "https://api.mistral.ai/v1/chat/completions" }),
]);

export class ChatAdminAiProviderError extends Error {
  constructor(code, status) { super(code); this.name = "ChatAdminAiProviderError"; this.code = code; if (status) this.status = status; }
}

// The strict JSON schema of the Responses-API path never reaches these
// chat-completions providers, so the output contract is stated explicitly.
// Without it, uncensored models invent their own shapes (keyed variants,
// reply texts as keys, single variants) that semantics must then reject.
export const CHAT_ADMIN_AI_OUTPUT_CONTRACT = [
  "Verbindliches Ausgabeformat: Antworte ausschließlich mit einem JSON-Objekt der Form {\"replies\":[\"kurz\",\"warm\",\"verkaufsstark\"]}.",
  "Exakt drei Einträge in dieser Reihenfolge: 1) kurz und direkt, 2) warm und persönlich, 3) verkaufsstark zum erlaubten Angebot.",
  "Keine anderen Schlüssel, keine Überschriften, kein Text vor oder nach dem JSON-Objekt.",
  "Nenne keinen Preis und keine Zahl mit Währung, wenn die Daten kein konkretes Angebot mit genau diesem Preis enthalten.",
].join(" ");

export function resolveChatAdminAiProviders(env = process.env) {
  return PROVIDER_DEFINITIONS
    .filter(definition => typeof env?.[definition.keyEnv] === "string" && env[definition.keyEnv] !== "")
    .map(definition => ({ ...definition, model: env[definition.modelEnv] || definition.defaultModel, apiKey: env[definition.keyEnv] }));
}

function invalidOutput(raw) {
  const error = new ChatAdminAiProviderError("ai_provider_invalid_output");
  // Bounded model-output sample for diagnostics; never a key or request body.
  error.sample = typeof raw === "string" ? raw.replace(/\s+/gu, " ").slice(0, 240) : "";
  return error;
}

// Find the first balanced, parseable JSON object/array in the raw text.
// Models may surround the JSON with prose; slicing first-brace to last-brace
// would then fail even though a clean JSON value is present.
function parseFirstJsonValue(raw) {
  for (let index = 0; index < raw.length; index++) {
    const open = raw[index];
    if (open !== "{" && open !== "[") continue;
    const close = open === "{" ? "}" : "]";
    let depth = 0, inString = false, escaped = false;
    for (let cursor = index; cursor < raw.length; cursor++) {
      const char = raw[cursor];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === open) depth++;
      else if (char === close) {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(raw.slice(index, cursor + 1)); } catch { break; }
        }
      }
    }
  }
  return undefined;
}

const nonEmptyStrings = values => values.filter(value => typeof value === "string" && value.trim() !== "");

function repliesFromParsed(parsed) {
  if (Array.isArray(parsed)) {
    const direct = nonEmptyStrings(parsed);
    if (direct.length >= 3) return direct.slice(0, 3);
  }
  if (!parsed || typeof parsed !== "object") return null;
  if (Array.isArray(parsed.replies)) {
    const direct = nonEmptyStrings(parsed.replies);
    if (direct.length >= 3) return direct.slice(0, 3);
  }
  // Some models invert the shape: the reply texts are the keys and short
  // labels ("Kurz", "Warm", ...) are the values. The keys are the replies.
  const inverted = Object.entries(parsed)
    .filter(([key, value]) => typeof value === "string" && value.trim().length <= 24 && key.trim().length >= 15)
    .map(([key]) => key.trim());
  if (inverted.length >= 3) return inverted.slice(0, 3);
  // Keyed variants (direct/warm/sales, A:[...] and similar): take string
  // leaves in key order. Semantics and the quality gate still validate
  // every reply afterwards, so tolerance here cannot smuggle text.
  const collected = [];
  const collect = value => {
    if (typeof value === "string") { if (value.trim() !== "") collected.push(value); }
    else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === "object") Object.values(value).forEach(collect);
  };
  collect(parsed);
  return collected.length >= 3 ? collected.slice(0, 3) : null;
}

function normalizeRepliesText(raw) {
  if (typeof raw !== "string" || raw.trim() === "") throw invalidOutput(raw);
  const parsed = parseFirstJsonValue(raw);
  if (parsed !== undefined) {
    const replies = repliesFromParsed(parsed);
    if (replies) return JSON.stringify({ replies });
  }
  // Some uncensored models ignore JSON mode and answer with a plain list.
  // Accept exactly a bounded list shape; semantics and quality gates still
  // validate every reply afterwards, so tolerance here cannot smuggle text.
  const lines = raw.split(/\r?\n/u)
    .map(line => line.trim().replace(/^(?:\d+[.)]|[-*•])\s*/u, "").replace(/^["„]|["“]$/gu, "").trim())
    .filter(line => line !== "" && !/^(?:hier|sure|okay|gerne)[\s\S]{0,40}:$/iu.test(line));
  if (lines.length >= 3) return JSON.stringify({ replies: lines.slice(0, 3) });
  throw invalidOutput(raw);
}

export async function generateChatAdminAiReplies({ env = process.env, instructions, userContent, feedback = null, signal, fetchImpl = fetch } = {}) {
  const providers = resolveChatAdminAiProviders(env);
  if (!providers.length) throw new ChatAdminAiProviderError("ai_provider_not_configured");
  let lastError = null;
  for (const provider of providers) {
    try {
      const response = await fetchImpl(provider.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${provider.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: provider.model,
          messages: [
            { role: "system", content: `${instructions}\n\n${CHAT_ADMIN_AI_OUTPUT_CONTRACT}` },
            { role: "user", content: userContent },
            ...(feedback ? [{ role: "user", content: feedback }] : []),
          ],
          temperature: 0.7,
          max_tokens: 1200,
          response_format: { type: "json_object" },
        }),
        signal,
        cache: "no-store",
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new ChatAdminAiProviderError(response.status === 401 || response.status === 403 ? "ai_provider_auth_failed" : response.status === 429 ? "ai_provider_rate_limited" : "ai_provider_failed", response.status);
      }
      const text = normalizeRepliesText(payload?.choices?.[0]?.message?.content ?? "");
      const usage = payload?.usage && Number.isFinite(payload.usage.prompt_tokens)
        ? { input_tokens: payload.usage.prompt_tokens, output_tokens: payload.usage.completion_tokens }
        : undefined;
      return { text, usage, provider: provider.id, model: provider.model };
    } catch (error) {
      if (error?.name === "AbortError" || error?.name === "TimeoutError") throw error;
      lastError = error;
    }
  }
  throw lastError ?? new ChatAdminAiProviderError("ai_provider_failed");
}
