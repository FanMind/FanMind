import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin";
import { ACCESS_LOCK_CHANGED, readSeenLock } from "@/lib/adminAccessLock";
import { markWorkspaceAsInternalTestAccess } from "@/lib/adminBilling";
import { redirectAdminHtml, withAdminResult } from "@/lib/adminRedirects";
import { isTrustedFanMindMutationRequest } from "@/lib/httpMutationPolicy.mjs";

export async function POST(request: NextRequest, ctx: RouteContext<"/api/admin/billing/workspaces/[workspaceId]/internal-test">) {
  if (!isTrustedFanMindMutationRequest(request)) {
    return NextResponse.json({ error: "origin_forbidden" }, { status: 403 });
  }
  const admin = await requirePlatformAdmin();
  const { workspaceId } = await ctx.params;
  const result = await markWorkspaceAsInternalTestAccess(workspaceId, admin, await readSeenLock(request));
  const htmlRedirect = redirectAdminHtml(request, withAdminResult(`/admin/billing/workspaces/${encodeURIComponent(workspaceId)}`, "result", result.ok ? "saved" : result.error === ACCESS_LOCK_CHANGED ? "changed" : result.partly ? "partly-saved" : "not-saved"));
  if (htmlRedirect) return htmlRedirect;
  return NextResponse.json(result.ok ? { ok: true } : { error: "internal_test_update_failed" }, { status: result.status });
}
