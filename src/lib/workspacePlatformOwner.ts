import "server-only";

import { isPlatformAdminEmail } from "@/lib/admin";
import { getSupabaseAuthUrl, getSupabaseHeaders, getSupabaseRestUrl } from "@/lib/supabase/config";

/**
 * Our own Workspaces: the confirmed owner is listed in FANMIND_ADMIN_EMAILS.
 * Any doubt answers no, so a customer never gets the operator exemption.
 */
export async function isOwnedByPlatformAdmin(workspaceId: string): Promise<boolean> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) return false;
  const read = async (url: string) => {
    const response = await fetch(url, {
      headers: getSupabaseHeaders(key), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error("workspace_owner_unavailable");
    return response.json();
  };
  try {
    const rows = await read(getSupabaseRestUrl(`workspaces?select=owner_user_id&id=eq.${encodeURIComponent(workspaceId)}&limit=1`));
    const ownerId = rows?.[0]?.owner_user_id;
    if (typeof ownerId !== "string" || !ownerId) return false;
    const payload = await read(getSupabaseAuthUrl(`/admin/users/${encodeURIComponent(ownerId)}`));
    const owner = payload?.user ?? payload;
    return owner?.id === ownerId && Boolean(owner.email_confirmed_at) && isPlatformAdminEmail(owner.email);
  } catch {
    return false;
  }
}
