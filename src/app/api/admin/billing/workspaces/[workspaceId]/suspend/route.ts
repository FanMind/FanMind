import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin";
import { suspendAdminWorkspace } from "@/lib/adminBilling";
import { redirectAdminHtml, withAdminResult } from "@/lib/adminRedirects";
import { isTrustedFanMindMutationRequest } from "@/lib/httpMutationPolicy.mjs";

export async function POST(request: NextRequest, ctx: RouteContext<"/api/admin/billing/workspaces/[workspaceId]/suspend">) {
  if (!isTrustedFanMindMutationRequest(request)) {
    return NextResponse.json({ error: "origin_forbidden" }, { status: 403 });
  }
  const admin = await requirePlatformAdmin();
  const { workspaceId } = await ctx.params;
  const result = await suspendAdminWorkspace(workspaceId, admin);
  const page = withAdminResult(`/admin/billing/workspaces/${encodeURIComponent(workspaceId)}`, "result", result.ok ? "saved" : "not-saved");
  const htmlRedirect = redirectAdminHtml(request, result.recorded === false ? withAdminResult(page, "history", "missing") : page);
  if (htmlRedirect) return htmlRedirect;
  return NextResponse.json(result.ok ? { ok: true } : { error: "billing_suspend_failed" }, { status: result.status });
}
