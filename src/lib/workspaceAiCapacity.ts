import "server-only";

import { randomUUID } from "node:crypto";
import { isCapacityCheckoutWorkspace } from "@/lib/capacityBillingTarget.mjs";
import {
  markPreparedAiCapacityIndeterminate,
  prepareAiCapacityReservation,
  releasePreparedAiCapacityReservation,
  settlePreparedAiCapacityReservation,
} from "@/lib/aiCapacityRuntime";
import { currentAiCapacityFx } from "@/lib/aiCapacityFx";
import { freeAccessMonthlyAiCents, freeAccessAiCostCents, freeAccessAiMonth, isFreeAiWorkspace } from "@/lib/freeAccessCodePolicy.mjs";
import { isFeatureOn } from "@/lib/featureSwitches";
import { isOwnedByPlatformAdmin } from "@/lib/workspacePlatformOwner";
import { AiCapacityUnavailableError, parseAiCapacityEntitlement } from "@/lib/workspaceAiCapacityPolicy.mjs";
import { getSupabaseApiKeyHeaders, getSupabaseRestUrl } from "@/lib/supabase/config";

// Customers cannot choose a quality level yet, so every capacity customer gets
// the same one. The admin policy can still switch it off centrally.
const QUALITY_MODE = "balanced";
// Reasoning tokens count towards max_output_tokens. Without extra room a
// reasoning model could use up the limit before it writes an answer.
const REASONING_TOKEN_ALLOWANCE = 4_096;
// These answers prove that the provider rejected the request before any work.
const REJECTED_BEFORE_WORK = new Set([400, 401, 403, 404, 422, 429]);

const FREE_USAGE_PAGE = 500;
// The ledger calls have no time limit of their own.
const LEDGER_TIMEOUT_MS = 8_000;

function withinLedgerTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("ai_capacity_ledger_timeout")), LEDGER_TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(timer));
}

type OpenAiRequest = { model: string; max_output_tokens: number } & Record<string, unknown>;

export type WorkspaceAiAttempt<T extends OpenAiRequest> = {
  request: T;
  /** The provider answered. Settles real usage, or frees or holds the amount. */
  answered(result: { ok: boolean; status: number; usage: unknown }): Promise<void>;
  /** The call ended without an answer, so its cost is unknown. Keeps the hold. */
  unanswered(): Promise<void>;
  /** Nothing was sent to the provider. Frees the amount. */
  cancelled(): Promise<void>;
};

async function readEntitlement(workspaceId: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) throw new Error("ai_capacity_service_role_missing");
  const query = new URLSearchParams({
    select: "workspace_id,billing_contract_version,package_id,billing_period_key,period_start,period_end,revision,active",
    workspace_id: `eq.${workspaceId}`,
    limit: "2",
  });
  const response = await fetch(getSupabaseRestUrl(`ai_capacity_workspace_entitlements?${query}`), {
    headers: getSupabaseApiKeyHeaders(key, key), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error("ai_capacity_entitlement_unavailable");
  return parseAiCapacityEntitlement(await response.json(), workspaceId, Date.now());
}

// Free customers pay nothing, so FanMind pays their AI. The recorded usage of
// the month is the limit. Calls that run at the same moment can exceed it
// slightly; the short-window rate limits bound that.
async function assertFreeAccessAiBudget(workspaceId: string, limitCents: number) {
  const month = freeAccessAiMonth(Date.now());
  let spent = 0;
  try {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!key) throw new Error("free_access_service_role_missing");
    for (let offset = 0; spent < limitCents; offset += FREE_USAGE_PAGE) {
      const query = new URLSearchParams({
        select: "estimated_cost_cents,estimated_total_tokens",
        workspace_id: `eq.${workspaceId}`,
        created_at: `gte.${month.start}`,
        order: "created_at.asc,id.asc",
        limit: String(FREE_USAGE_PAGE),
        offset: String(offset),
      });
      const response = await fetch(getSupabaseRestUrl(`ai_usage_events?${query}`), {
        headers: getSupabaseApiKeyHeaders(key, key), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) throw new Error("free_access_ai_usage_unavailable");
      const rows: unknown[] = await response.json();
      spent += freeAccessAiCostCents(rows);
      if (rows.length < FREE_USAGE_PAGE) break;
    }
  } catch (error) {
    report("free", error);
    throw new AiCapacityUnavailableError("unavailable");
  }
  if (spent < limitCents) return;
  if (!(await isOwnedByPlatformAdmin(workspaceId))) throw new AiCapacityUnavailableError("exhausted", month.end, true);
}

// Only fixed codes are logged, never provider text, amounts or customer data.
function report(step: string, error: unknown) {
  const code = error instanceof Error && /^[a-z0-9_:]{1,80}$/u.test(error.message) ? error.message : "unexpected";
  console.error("Workspace AI capacity", step, code);
}

/**
 * Must run directly before every paid provider call for a workspace.
 * Workspaces without a capacity package keep their request unchanged; those with
 * free access stop at a monthly amount that FanMind pays. Capacity
 * customers need enough credit first; otherwise this throws and nothing is sent.
 */
export async function beginWorkspaceAiAttempt<T extends OpenAiRequest>(input: {
  workspace: { id: string; test_access_flags?: Record<string, unknown> | null };
  feature: string;
  request: T;
  /** Same key, same credit: a repeated request never starts a second paid call. */
  attemptKey?: string;
}): Promise<WorkspaceAiAttempt<T>> {
  // The admin can stop all workspace AI at once on /admin/settings.
  if (!isFeatureOn("aiReplies")) throw new AiCapacityUnavailableError("paused");
  if (!isCapacityCheckoutWorkspace(input.workspace.test_access_flags)) {
    if (isFreeAiWorkspace(input.workspace.test_access_flags)) await assertFreeAccessAiBudget(input.workspace.id, freeAccessMonthlyAiCents(input.workspace.test_access_flags));
    return { request: input.request, answered: async () => {}, unanswered: async () => {}, cancelled: async () => {} };
  }

  const maxOutputTokens = input.request.max_output_tokens + REASONING_TOKEN_ALLOWANCE;
  let periodEnd: string | null = null;
  let prepared: Awaited<ReturnType<typeof prepareAiCapacityReservation>>;
  try {
    const entitlement = await readEntitlement(input.workspace.id);
    periodEnd = entitlement.periodEnd;
    const fx = await currentAiCapacityFx();
    const reservation = prepareAiCapacityReservation({
      workspaceId: input.workspace.id,
      generationKey: `${input.feature}:${input.attemptKey ?? randomUUID()}`,
      billingPeriodKey: entitlement.billingPeriodKey,
      entitlementRevision: entitlement.revision,
      packageId: entitlement.packageId,
      qualityMode: QUALITY_MODE,
      // One token is at least one byte, so this never underestimates the input.
      estimatedInputTokens: Buffer.byteLength(JSON.stringify(input.request), "utf8") + 2_048,
      maxOutputTokens,
      occurredAt: new Date().toISOString(),
      fx,
    });
    try {
      prepared = await withinLedgerTimeout(reservation);
    } catch (error) {
      // A reservation that still succeeds later was never used, so free it.
      void reservation.then((late) => releasePreparedAiCapacityReservation(late, "cancelled_before_provider_call")).catch(() => {});
      throw error;
    }
  } catch (error) {
    const exhausted = error instanceof Error && error.message === "ai_capacity_insufficient_balance";
    if (!exhausted) report("begin", error);
    throw new AiCapacityUnavailableError(exhausted ? "exhausted" : "unavailable", periodEnd);
  }

  // A failed booking never hides a finished answer from the customer. The
  // reserved amount then stays held until it is reconciled.
  const book = async (step: string, action: () => Promise<unknown>) => {
    try { await withinLedgerTimeout(action()); } catch (error) { report(step, error); }
  };
  return {
    request: {
      ...input.request,
      model: prepared.model,
      max_output_tokens: maxOutputTokens,
      // The price catalog says "standard"; the provider calls that tier "default".
      service_tier: "default",
      reasoning: { effort: prepared.reasoningEffort },
    },
    answered: ({ ok, status, usage }) => book("answered", async () => {
      if (ok) {
        await settlePreparedAiCapacityReservation({
          prepared, providerUsage: usage, occurredAt: new Date().toISOString(), metadata: { feature: input.feature },
        });
      } else if (REJECTED_BEFORE_WORK.has(status)) {
        await releasePreparedAiCapacityReservation(prepared, "provider_rejected_request");
      } else {
        await markPreparedAiCapacityIndeterminate(prepared, "provider_outcome_unknown");
      }
    }),
    unanswered: () => book("unanswered", () =>
      markPreparedAiCapacityIndeterminate(prepared, "provider_outcome_unknown")),
    cancelled: () => book("cancelled", () =>
      releasePreparedAiCapacityReservation(prepared, "cancelled_before_provider_call")),
  };
}
