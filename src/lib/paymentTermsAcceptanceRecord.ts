import "server-only";

import { CURRENT_PAYMENT_TERMS_VERSION } from "@/lib/paymentTermsActivationPolicy.mjs";
import { getSupabaseApiKeyHeaders } from "@/lib/supabase/config";

// Writes the consent into the existing Workspace columns with the server-only
// service role. Call this only from a request in which the authenticated owner
// has just confirmed the current version; never from stored Auth user_metadata.
// The provisioning RPCs still write an older fixed revision, so the current one
// is recorded here. A failure leaves checkout closed.
export async function recordWorkspacePaymentTermsAcceptance(
  workspaceId: string,
  userId: string,
  now = new Date(),
): Promise<boolean> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/u, "");
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey || !workspaceId || !userId) return false;

  const query = new URLSearchParams({
    id: `eq.${workspaceId}`,
    owner_user_id: `eq.${userId}`,
    select: "id",
  });

  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/workspaces?${query}`, {
      method: "PATCH",
      headers: {
        ...getSupabaseApiKeyHeaders(serviceRoleKey),
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        payment_terms_version: CURRENT_PAYMENT_TERMS_VERSION,
        payment_terms_accepted_at: now.toISOString(),
        payment_terms_accepted_by_user_id: userId,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return false;
    const rows = (await response.json().catch(() => null)) as unknown;
    return Array.isArray(rows) && rows.length === 1;
  } catch {
    return false;
  }
}
