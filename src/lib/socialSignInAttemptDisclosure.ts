import "server-only";
import { requireAuthorizedWorkspace } from "@/lib/workspaceAuthorization";
import { getSupabaseApiKeyHeaders, getSupabaseRestUrl } from "@/lib/supabase/config";
import { DataDisclosureExportError } from "@/lib/dataDisclosurePagination";

const TABLE = "social_provider_oauth_attempts";
const FIELDS = ["provider", "created_at", "expires_at", "consumed_at"] as const;
// The two identifiers are read only to verify the scope of every returned row.
const SELECT = ["workspace_id", "user_id", ...FIELDS].join(",");
type SignInAttempt = Record<(typeof FIELDS)[number], string | null>;
function unavailable(): never {
  throw new DataDisclosureExportError("Die begonnenen Anmeldungen konnten nicht vollständig für die Datenauskunft geladen werden.");
}

async function readBounded(response: Response): Promise<unknown> {
  if (!response.body) unavailable();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 32768) unavailable();
      chunks.push(value);
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, bytes)));
  } finally { await reader.cancel().catch(() => {}); }
}

// The attempt table is service-role-only. State hash and encrypted verifier are
// never selected; only the signed-in owner's own rows of that Workspace count.
export async function getSocialSignInAttemptsForDisclosure(
  workspaceId: string,
  userId: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
  onUnavailable?: () => void,
): Promise<SignInAttempt[]> {
  async function assertOwner() {
    const context = await requireAuthorizedWorkspace(accessToken);
    if (context.user.id !== userId || context.workspace.id !== workspaceId ||
      context.workspace.owner_user_id !== userId) unavailable();
  }
  await assertOwner();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) unavailable();
  const url = new URL(getSupabaseRestUrl(TABLE));
  url.searchParams.set("workspace_id", `eq.${workspaceId}`);
  url.searchParams.set("user_id", `eq.${userId}`);
  url.searchParams.set("select", SELECT);
  url.searchParams.set("order", "provider.asc");
  url.searchParams.set("limit", "4"); // At most one attempt each for X, TikTok and Threads.
  const response = await fetchImpl(url, {
    headers: getSupabaseApiKeyHeaders(key), cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  if (!response) unavailable();
  const data: unknown = await readBounded(response).catch(() => null);
  if (!response.ok) {
    // Only exactly this absent table counts as "not set up".
    if (response.status === 404 && typeof data === "object" && data !== null &&
      "code" in data && "message" in data &&
      ((data.code === "PGRST205" && data.message === `Could not find the table 'public.${TABLE}' in the schema cache`) ||
       (data.code === "42P01" && (data.message === `relation "public.${TABLE}" does not exist` ||
        data.message === `relation "${TABLE}" does not exist`)))) {
      await assertOwner();
      if (!onUnavailable) unavailable();
      onUnavailable();
      return [];
    }
    unavailable();
  }
  if (!Array.isArray(data) || data.length > 3) unavailable();
  const seen = new Set<string>();
  const rows: SignInAttempt[] = data.map(row => {
    if (!row || typeof row !== "object" || row.workspace_id !== workspaceId || row.user_id !== userId ||
      !["x", "tiktok", "threads"].includes(row.provider) || seen.has(row.provider) ||
      typeof row.created_at !== "string" || typeof row.expires_at !== "string" ||
      (typeof row.consumed_at !== "string" && row.consumed_at !== null)) unavailable();
    seen.add(row.provider);
    // Copy only the four disclosed fields, whatever else the response carries.
    return Object.fromEntries(FIELDS.map(field => [field, row[field]])) as SignInAttempt;
  });
  await assertOwner();
  return rows;
}
