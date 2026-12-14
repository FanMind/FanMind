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

export function resolveChatAdminAiProviders(env = process.env) {
  return PROVIDER_DEFINITIONS
    .filter(definition => typeof env?.[definition.keyEnv] === "string" && env[definition.keyEnv] !== "")
    .map(definition => ({ ...definition, model: env[definition.modelEnv] || definition.defaultModel, apiKey: env[definition.keyEnv] }));
}

function normalizeRepliesText(raw) {
  if (typeof raw !== "string" || raw.trim() === "") throw new ChatAdminAiProviderError("ai_provider_invalid_output");
  const start = raw.indexOf("{"), end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new ChatAdminAiProviderError("ai_provider_invalid_output");
  let parsed;
  try { parsed = JSON.parse(raw.slice(start, end + 1)); } catch { throw new ChatAdminAiProviderError("ai_provider_invalid_output"); }
  if (!Array.isArray(parsed?.replies)) throw new ChatAdminAiProviderError("ai_provider_invalid_output");
  return JSON.stringify({ replies: parsed.replies });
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
            { role: "system", content: instructions },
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
