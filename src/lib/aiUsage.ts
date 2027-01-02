import { getSupabaseHeaders, getSupabaseRestUrl } from "@/lib/supabase/config";
import { normalizeOpenAiResponseUsage } from "@/lib/aiUsageProviderMetrics.mjs";

export type AiUsageFeature = "reply_suggestions" | "website_chat_reply" | "fan_analysis" | "conversation_summary" | "memory_suggestion" | "followup_suggestion" | "campaign_draft_preview";
export type AiUsageStatus = "ok" | "error" | "skipped";

export type RecordAiUsageEventInput = {
  eventId?: string;
  workspaceId: string;
  userId?: string | null;
  contactId?: string | null;
  feature: AiUsageFeature;
  model: string;
  inputChars: number;
  outputChars?: number;
  status: AiUsageStatus;
  errorCode?: string | null;
  latencyMs?: number | null;
  sourceRoute?: string | null;
  provider?: string;
  providerUsage?: unknown;
};

const DEFAULT_CURRENCY = "USD";
const USAGE_TIMEOUT_MS = 5_000;

export function getFanMindAiModel(): string {
  return process.env.FANMIND_AI_MODEL?.trim() || "gpt-5.2";
}

export function estimateTokensFromChars(chars: number): number {
  return Math.max(0, Math.ceil(Math.max(0, chars) / 4));
}

function modelPricePerMillionTokens(model: string, direction: "input" | "output"): number {
  const normalized = model.toUpperCase().replace(/[^A-Z0-9]/g, "_");
  const specific = process.env[`FANMIND_AI_PRICE_${normalized}_${direction.toUpperCase()}_PER_MILLION_CENTS`];
  const fallback = process.env[`FANMIND_AI_PRICE_${direction.toUpperCase()}_PER_MILLION_CENTS`];
  const parsed = Number(specific ?? fallback ?? 0);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function estimateAiCostCents(inputTokens: number, outputTokens: number, model: string): number {
  const inputCost = (inputTokens / 1_000_000) * modelPricePerMillionTokens(model, "input");
  const outputCost = (outputTokens / 1_000_000) * modelPricePerMillionTokens(model, "output");
  return Number((inputCost + outputCost).toFixed(6));
}

export async function recordAiUsageEvent(input: RecordAiUsageEventInput): Promise<void> {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    console.error("AI usage event not stored", "service_role_missing");
    return;
  }
  if (input.eventId !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(input.eventId)) return;

  const inputChars = Math.max(0, Math.round(input.inputChars));
  const outputChars = Math.max(0, Math.round(input.outputChars ?? 0));
  const providerUsage = normalizeOpenAiResponseUsage(input.providerUsage);
  const recordedInputTokens =
    providerUsage?.inputTokens ?? estimateTokensFromChars(inputChars);
  const recordedOutputTokens =
    providerUsage?.outputTokens ?? estimateTokensFromChars(outputChars);
  const recordedTotalTokens =
    providerUsage?.totalTokens ?? recordedInputTokens + recordedOutputTokens;

  const body = {
    ...(input.eventId === undefined ? {} : { id: input.eventId }),
    workspace_id: input.workspaceId,
    user_id: input.userId ?? null,
    contact_id: input.contactId ?? null,
    feature: input.feature,
    model: input.model,
    provider: input.provider ?? "openai",
    input_chars: inputChars,
    output_chars: outputChars,
    estimated_input_tokens: recordedInputTokens,
    estimated_output_tokens: recordedOutputTokens,
    estimated_total_tokens: recordedTotalTokens,
    estimated_cost_cents: estimateAiCostCents(
      recordedInputTokens,
      recordedOutputTokens,
      input.model,
    ),
    currency: process.env.FANMIND_AI_USAGE_CURRENCY?.trim() || DEFAULT_CURRENCY,
    status: input.status,
    error_code: input.errorCode ?? null,
    latency_ms: input.latencyMs == null ? null : Math.max(0, Math.round(input.latencyMs)),
    source_route: input.sourceRoute ?? null,
  };

  // The monthly limit of free customers adds up these rows, so a lost row would
  // give away AI. The second try leaves out the contact, which may have been
  // deleted or merged meanwhile. Counting one call twice is the safer mistake.
  let failure = "";
  for (const row of [body, { ...body, contact_id: null }]) {
    try {
      const response = await fetch(getSupabaseRestUrl("ai_usage_events"), {
        method: "POST",
        headers: { ...getSupabaseHeaders(serviceKey), Prefer: "return=minimal" },
        body: JSON.stringify(row),
        cache: "no-store",
        signal: AbortSignal.timeout(USAGE_TIMEOUT_MS),
      });
      if (response.ok) return;
      // Only a duplicate of the event's own ID means that it is already stored.
      // A missing contact or Workspace answers 409 as well.
      if (response.status === 409 && input.eventId) {
        const conflict = (await response.json().catch(() => null)) as { code?: unknown } | null;
        if (conflict?.code === "23505") return;
      }
      failure = `status_${response.status}`;
    } catch {
      failure = "unreachable";
    }
  }
  // Usage logging must never break the user-facing AI workflow. Fixed codes only.
  console.error("AI usage event not stored", failure);
}
