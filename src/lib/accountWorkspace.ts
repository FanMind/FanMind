import "server-only";

import { cookies } from "next/headers";
import { isTemporaryDemoUser } from "@/lib/demoMode";
import { getSupabaseHeaders, getSupabaseRestUrl, SUPABASE_ACCESS_TOKEN_COOKIE } from "@/lib/supabase/config";
import type { SupabaseServerUser } from "@/lib/supabase/server";

// Creates or returns the caller's own unpaid Workspace. The database derives
// the Owner from the session token; no package, price or consent is submitted.
export async function ensureAccountWorkspace(user: SupabaseServerUser): Promise<boolean> {
  const accessToken = (await cookies()).get(SUPABASE_ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken || isTemporaryDemoUser(user)) return false;
  const metadata = user.user_metadata;
  const name = [metadata?.organization, metadata?.display_name, metadata?.full_name]
    .find((value): value is string => typeof value === "string" && value.trim().length > 0);
  try {
    const response = await fetch(getSupabaseRestUrl("rpc/ensure_current_user_account_workspace"), {
      method: "POST",
      headers: { ...getSupabaseHeaders(accessToken), "Content-Type": "application/json" },
      body: JSON.stringify({ p_workspace_name: name?.trim().slice(0, 160) ?? null }),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return false;
    const rows: unknown = await response.json();
    return Array.isArray(rows) && rows.length === 1 && typeof rows[0]?.workspace_id === "string";
  } catch {
    return false;
  }
}

export function isUnpaidAccountWorkspace(workspace: {
  plan_id?: unknown;
  commercial_option?: unknown;
  billing_status?: unknown;
} | null | undefined): boolean {
  return workspace?.plan_id === "pilot" && workspace.commercial_option === "pilot_only" &&
    workspace.billing_status === "pending_payment_setup";
}
