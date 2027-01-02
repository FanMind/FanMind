import "server-only";

import { recordAiUsageEvent } from "@/lib/aiUsage";
import {
  guardPublicSupportReply,
  parsePublicSupportRequest,
  publicSupportProviderRequest,
  publicSupportProviderText,
} from "@/lib/publicSupportPolicy.mjs";
import { beginWorkspaceAiAttempt } from "@/lib/workspaceAiCapacity";
import { AiCapacityUnavailableError } from "@/lib/workspaceAiCapacityPolicy.mjs";

const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";

export type CreatorSupportReply =
  | { status: 200; reply: string }
  | { status: 402; credit: "credit_exhausted" | "credit_unavailable" }
  | { status: 409 | 503 };

/**
 * Support answer for a customer with a capacity package, paid from that
 * customer's own credit. The provider sees the same public instructions and
 * data as in the public support chat and no account data.
 */
export async function answerCreatorSupport(input: {
  actor: string;
  workspace: { id: string; test_access_flags: Record<string, unknown> };
  requestId: string;
  question: string;
  history: Array<{ role: "user" | "assistant"; text: string }>;
  language: "de" | "en";
  /** Checked again after the credit check, directly before the provider call. */
  stillAllowed: () => Promise<boolean>;
}): Promise<CreatorSupportReply> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return { status: 503 };
  const question = parsePublicSupportRequest({
    question: input.question, history: input.history, language: input.language, consent: true,
  });

  let attempt;
  try {
    attempt = await beginWorkspaceAiAttempt({
      workspace: input.workspace,
      feature: "support",
      attemptKey: `${input.actor}:${input.requestId}`,
      // The credit gate replaces the model with the one of the package.
      request: publicSupportProviderRequest(question, ""),
    });
  } catch (error) {
    if (!(error instanceof AiCapacityUnavailableError)) throw error;
    return { status: 402, credit: error.reason === "exhausted" ? "credit_exhausted" : "credit_unavailable" };
  }
  // Without a package model there is no credit to charge, so nothing may be sent.
  if (!attempt.request.model) return { status: 503 };
  if (!(await input.stillAllowed().catch(() => false))) {
    await attempt.cancelled();
    return { status: 409 };
  }

  const started = Date.now();
  let reply: string | null = null;
  let usage: unknown;
  try {
    // Leaving the page does not stop the call: the provider charges for it
    // anyway, and only a finished call can be settled exactly.
    const response = await fetch(OPENAI_RESPONSES_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(attempt.request),
      signal: AbortSignal.timeout(25_000),
    });
    const data = response.ok ? await response.json() : null;
    usage = data?.usage;
    await attempt.answered({ ok: response.ok, status: response.status, usage });
    if (data) {
      try { reply = guardPublicSupportReply(publicSupportProviderText(data), input.language); } catch { /* unusable answer */ }
    }
  } catch {
    await attempt.unanswered();
  }
  await recordAiUsageEvent({
    workspaceId: input.workspace.id,
    userId: input.actor,
    feature: "website_chat_reply",
    model: attempt.request.model,
    inputChars: attempt.request.input.reduce((sum, message) => sum + message.content.length, 0),
    outputChars: reply?.length ?? 0,
    status: reply ? "ok" : "error",
    errorCode: reply ? null : "creator_support_unavailable",
    latencyMs: Date.now() - started,
    sourceRoute: "/api/support/conversation",
    providerUsage: usage,
  });
  return reply ? { status: 200, reply } : { status: 503 };
}
