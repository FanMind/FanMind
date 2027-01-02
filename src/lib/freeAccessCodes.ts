import "server-only";

import { randomBytes } from "node:crypto";
import { formatFreeAccessCode, freeAccessCodeState } from "@/lib/freeAccessCodePolicy.mjs";
import { getSupabaseHeaders, getSupabaseRestUrl } from "@/lib/supabase/config";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

type FreeAccessCodeRow = {
  id: string;
  code: string;
  access_days: number | null;
  created_at: string;
  revoked_at: string | null;
  redeemed_at: string | null;
};

// Every caller must have checked the platform admin or the signed-in user first.
async function request(path: string, init: { method?: string; body?: unknown } = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) throw new Error("free_access_code_service_role_missing");
  return fetch(getSupabaseRestUrl(path), {
    method: init.method ?? "GET",
    headers: { ...getSupabaseHeaders(key), Prefer: "return=representation" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
}

export async function listFreeAccessCodes() {
  const response = await request(
    "free_access_codes?select=id,code,access_days,created_at,revoked_at,redeemed_at&order=created_at.desc&limit=200",
  );
  if (!response.ok) throw new Error("free_access_code_list_failed");
  const rows = await response.json() as FreeAccessCodeRow[];
  return rows.map((row) => ({ ...row, state: freeAccessCodeState(row) }));
}

export async function createFreeAccessCode(adminUserId: string, accessDays: number | null): Promise<void> {
  const response = await request("free_access_codes?select=id", {
    method: "POST",
    body: { code: formatFreeAccessCode(randomBytes(16)), access_days: accessDays, created_by: adminUserId },
  });
  if (!response.ok) throw new Error("free_access_code_create_failed");
}

/** Returns false when the code was already redeemed or revoked. */
export async function revokeFreeAccessCode(id: string): Promise<boolean> {
  if (!UUID.test(id)) throw new Error("free_access_code_id_invalid");
  const response = await request(
    `free_access_codes?id=eq.${id}&redeemed_at=is.null&revoked_at=is.null&select=id`,
    { method: "PATCH", body: { revoked_at: new Date().toISOString() } },
  );
  if (!response.ok) throw new Error("free_access_code_revoke_failed");
  return (await response.json() as unknown[]).length === 1;
}

export async function redeemFreeAccessCode(userId: string, code: string): Promise<"redeemed" | "invalid" | "account" | "failed"> {
  const response = await request("rpc/redeem_free_access_code", {
    method: "POST", body: { p_user_id: userId, p_code: code },
  });
  if (response.ok) return "redeemed";
  const message = (await response.json().catch(() => null) as { message?: unknown } | null)?.message;
  if (message === "free_access_code_invalid") return "invalid";
  // The grant itself also refuses accounts that belong to another Workspace.
  if (message === "free_access_code_account_not_eligible" ||
    (typeof message === "string" && message.startsWith("admin_crm_access_"))) return "account";
  return "failed";
}

/** Turns an expired free Workspace into an unpaid one that can choose a package. */
export async function releaseExpiredFreeWorkspace(userId: string): Promise<boolean> {
  const response = await request("rpc/release_expired_free_workspace", { method: "POST", body: { p_user_id: userId } });
  return response.ok && await response.json() === true;
}

/** Returns false when the Workspace has no free access. */
export async function setFreeAccessAiLimit(adminUserId: string, workspaceId: string, usd: number): Promise<boolean> {
  if (!UUID.test(workspaceId)) throw new Error("free_access_workspace_id_invalid");
  const response = await request("rpc/set_free_access_ai_limit", {
    method: "POST", body: { p_actor_user_id: adminUserId, p_workspace_id: workspaceId, p_usd: usd },
  });
  if (!response.ok) throw new Error("free_access_ai_limit_failed");
  return await response.json() === true;
}
