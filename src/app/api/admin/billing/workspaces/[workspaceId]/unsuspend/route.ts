import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin";
import { ACCESS_CHANGED, PURCHASE_LOCKED, readAccessForm } from "@/lib/adminAccessLock";
import { UNLOCK_CHOICE_NEEDED, unsuspendAdminWorkspace } from "@/lib/adminBilling";
import { redirectAdminHtml, withAdminResult } from "@/lib/adminRedirects";
import { isTrustedFanMindMutationRequest } from "@/lib/httpMutationPolicy.mjs";

export async function POST(request: NextRequest, ctx: RouteContext<"/api/admin/billing/workspaces/[workspaceId]/unsuspend">) {
  if (!isTrustedFanMindMutationRequest(request)) {
    return NextResponse.json({ error: "origin_forbidden" }, { status: 403 });
  }
  const admin = await requirePlatformAdmin();
  const { workspaceId } = await ctx.params;
  const { seen, choice } = await readAccessForm(request);
  const result = await unsuspendAdminWorkspace(workspaceId, admin, seen, choice);
  const message = result.ok
    ? result.locked === false ? "not-locked" : result.locked === "payment" ? "unlocked-unpaid" : result.locked === "purchase" ? "unlocked-purchase" : "saved"
    : result.error === ACCESS_CHANGED ? "changed" : result.error === PURCHASE_LOCKED ? "purchase-open" : result.error === UNLOCK_CHOICE_NEEDED ? "choose" : "not-saved";
  const page = withAdminResult(`/admin/billing/workspaces/${encodeURIComponent(workspaceId)}`, "result", message);
  const htmlRedirect = redirectAdminHtml(request, result.recorded === false ? withAdminResult(page, "history", "missing") : page);
  if (htmlRedirect) return htmlRedirect;
  return NextResponse.json(result.ok ? { ok: true } : { error: "billing_unsuspend_failed" }, { status: result.status });
}
