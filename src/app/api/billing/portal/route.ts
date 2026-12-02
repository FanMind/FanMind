import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { isTrustedMutationRequest, readBoundedJsonRequest } from "@/lib/httpMutationPolicy.mjs";
import { getSupabaseServerUser, type WorkspaceDashboardRow } from "@/lib/supabase/server";
import { getSupabaseHeaders, getSupabaseRestUrl, SUPABASE_ACCESS_TOKEN_COOKIE } from "@/lib/supabase/config";
import { isDemoWorkspace, isPublicDemoWorkspace } from "@/lib/demoMode";
import { isAdminCrmAccessWorkspace } from "@/lib/adminCrmAccessPolicy.mjs";
import { stripeCustomerPortalConfigured, createWorkspaceStripePortal } from "@/lib/stripeCustomerPortal.mjs";
import { getStripeClient } from "@/lib/stripeClient";
import { findWorkspaceIdByStripeReferences } from "@/lib/stripeBilling";
import { consumeSharedRateLimit } from "@/lib/sharedRateLimit";

const reply = (code: string, status: number) => NextResponse.json({ code,
  error: "Das Rechnungsportal ist derzeit nicht verfügbar. Bitte erneut versuchen oder FanMind kontaktieren." },
{ status, headers: { "Cache-Control": "no-store" } });

type InvoiceWorkspace = Pick<WorkspaceDashboardRow,
  "id" | "owner_user_id" | "stripe_customer_id" | "billing_status" | "test_access_flags">;

async function loadOwnedInvoiceWorkspace(ownerId: string, accessToken: string): Promise<InvoiceWorkspace | null> {
  const url = new URL(getSupabaseRestUrl("workspaces"));
  url.searchParams.set("select", "id,owner_user_id,stripe_customer_id,billing_status,test_access_flags");
  url.searchParams.set("owner_user_id", `eq.${ownerId}`);
  url.searchParams.set("limit", "2");
  const response = await fetch(url, {
    headers: getSupabaseHeaders(accessToken), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("workspace_lookup_unavailable");
  const rows: unknown = await response.json();
  return Array.isArray(rows) && rows.length === 1 ? rows[0] as InvoiceWorkspace : null;
}

export async function POST(request: NextRequest) {
  if (!isTrustedMutationRequest(request, [process.env.NEXT_PUBLIC_APP_URL])) return reply("origin_forbidden", 403);
  if (!stripeCustomerPortalConfigured()) return reply("portal_unavailable", 503);
  try {
    const accessToken = (await cookies()).get(SUPABASE_ACCESS_TOKEN_COOKIE)?.value;
    if (!accessToken) return reply("unauthenticated", 401);
    const { data } = await getSupabaseServerUser(accessToken);
    if (!data.user) return reply("unauthenticated", 401);
    if (isPublicDemoWorkspace({ userEmail: data.user.email, user: data.user })) return reply("portal_forbidden", 403);
    const parsed = await readBoundedJsonRequest(request, 1024);
    if (!parsed.ok) return reply("invalid_request", parsed.reason === "payload_too_large" ? 413 : 400);
    if (!parsed.value || typeof parsed.value !== "object" || Array.isArray(parsed.value) ||
        Object.keys(parsed.value).length) return reply("invalid_request", 400);
    const workspace = await loadOwnedInvoiceWorkspace(data.user.id, accessToken);
    if (!workspace || workspace.owner_user_id !== data.user.id || !workspace.stripe_customer_id ||
        isDemoWorkspace(workspace) || isAdminCrmAccessWorkspace(workspace)) return reply("portal_forbidden", 403);
    const limit = await consumeSharedRateLimit({ scope: "stripe_customer_portal", subject: workspace.id,
      maxRequests: 5, windowMs: 60000 });
    if (!limit.allowed) return reply("rate_limited", 429);
    const stripe = getStripeClient();
    if (!stripe) return reply("portal_unavailable", 503);
    const session = await createWorkspaceStripePortal({ workspaceId: workspace.id,
      customerId: workspace.stripe_customer_id }, { stripe, findWorkspace: findWorkspaceIdByStripeReferences });
    return NextResponse.json(session, { headers: { "Cache-Control": "no-store" } });
  } catch { return reply("portal_unavailable", 503); }
}
