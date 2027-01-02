import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin";
import { getSafeAdminRedirectUrl } from "@/lib/adminRedirects";
import {
  isTrustedFanMindMutationRequest,
  readBoundedFormDataRequest,
} from "@/lib/httpMutationPolicy.mjs";
import { DAILY_SETTING, recordSwitchChange } from "@/lib/operations";
import {
  getPublicDailyTestPlanEnabled,
  markPublicDailyTestPlanCleanupComplete,
  setPublicDailyTestPlanEnabled,
} from "@/lib/runtimeProductSettings";
import { isInternalDailyTestWorkspaceProvisioningReady } from "@/lib/supabase/server";
import { expireOpenInternalDailyTestCheckoutSessions, getStripeConfigStatus } from "@/lib/stripeBilling";
import { isInternalDailyTestBillingRuntimeReady, isInternalDailyTestStripeReady } from "@/lib/internalDailyTestReadinessPolicy.mjs";
import { isPaymentTermsActivationEnabled } from "@/lib/paymentTermsActivationPolicy.mjs";

const MAX_DAILY_TEST_PLAN_BODY_BYTES = 1_000;

export async function POST(request: NextRequest) {
  if (!isTrustedFanMindMutationRequest(request)) {
    return NextResponse.json({ error: "origin_forbidden" }, { status: 403 });
  }
  const admin = await requirePlatformAdmin();
  const parsedBody = await readBoundedFormDataRequest(
    request,
    MAX_DAILY_TEST_PLAN_BODY_BYTES,
  );
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.reason === "payload_too_large" ? "payload_too_large" : "invalid_request" },
      { status: parsedBody.reason === "payload_too_large" ? 413 : 400 },
    );
  }
  const formData = parsedBody.value;
  const enabled = formData.get("enabled") === "true";
  const back = (result: string, historyWritten = true) => {
    const destination = getSafeAdminRedirectUrl(request, "/admin/settings");
    destination.searchParams.set("daily_test_plan", result);
    if (!historyWritten) destination.searchParams.set("history", "failed");
    return NextResponse.redirect(destination, { status: 303 });
  };

  if (
    enabled &&
    (
      !(await isInternalDailyTestWorkspaceProvisioningReady()) ||
      !isInternalDailyTestStripeReady(getStripeConfigStatus()) ||
      !isInternalDailyTestBillingRuntimeReady() ||
      !isPaymentTermsActivationEnabled()
    )
  ) {
    return back("not_ready");
  }

  const updatedBy = admin.email ?? admin.id;
  const before = await getPublicDailyTestPlanEnabled();
  let revision: string;
  try {
    ({ revision } = await setPublicDailyTestPlanEnabled(enabled, updatedBy));
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    return back(reason === "daily_beta_cleanup_required" ? "disabled_cleanup_required" : reason === "daily_beta_update_in_progress" ? "busy" : "failed");
  }
  // The history never stops a change: turning off must always work.
  const written = before === enabled || await recordSwitchChange({ setting: DAILY_SETTING, from: before, to: enabled }, admin);

  if (!enabled) {
    try {
      if (!(await expireOpenInternalDailyTestCheckoutSessions())) return back("disabled_cleanup_required", written);
      await markPublicDailyTestPlanCleanupComplete(revision, updatedBy);
    } catch {
      return back("disabled_cleanup_required", written);
    }
  }
  return back(enabled ? "enabled" : "disabled", written);
}
