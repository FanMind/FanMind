import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin";
import { confirmAdminBillingUserEmail } from "@/lib/adminBilling";
import { getSafeAdminRefererPath, redirectAdminHtml, withAdminResult } from "@/lib/adminRedirects";
import { isTrustedFanMindMutationRequest } from "@/lib/httpMutationPolicy.mjs";

export async function POST(request: NextRequest, ctx: RouteContext<"/api/admin/billing/users/[userId]/confirm-email">) {
  if (!isTrustedFanMindMutationRequest(request)) {
    return NextResponse.json({ error: "origin_forbidden" }, { status: 403 });
  }
  await requirePlatformAdmin();
  const { userId } = await ctx.params;
  const result = await confirmAdminBillingUserEmail(userId);
  const htmlRedirect = redirectAdminHtml(request, withAdminResult(getSafeAdminRefererPath(request) ?? "/admin/billing?tab=customers", "crm_access", result.ok ? "saved" : "not-saved"));
  if (htmlRedirect) return htmlRedirect;
  return NextResponse.json(
    result.ok ? { ok: true } : { error: "billing_email_confirmation_failed" },
    { status: result.status },
  );
}
