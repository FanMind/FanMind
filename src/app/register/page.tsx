import { isPaymentTermsActivationEnabled } from "@/lib/paymentTermsActivationPolicy.mjs";
import { getPublicDailyTestPlanEnabled } from "@/lib/runtimeProductSettings";
import { canBookDaily } from "@/lib/dailyAccess";
import { getSupabaseServerUser } from "@/lib/supabase/server";
import RegisterClient from "./RegisterClient";

export const dynamic = "force-dynamic";

type RegisterPageProps = {
  searchParams: Promise<{
    lang?: string | string[];
    plan?: string | string[];
    option?: string | string[];
    ref?: string | string[];
    referral_code?: string | string[];
    test_plan?: string | string[];
  }>;
};

export async function generateMetadata({ searchParams }: RegisterPageProps) {
  return (await searchParams).lang === "en"
    ? { title: { absolute: "FanMind – AI CRM for fan communication" } }
    : {};
}

export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const params = await searchParams;
  const paidActivationAvailable = isPaymentTermsActivationEnabled();
  // A login account creates no commercial Workspace. Authenticated setup still
  // requires fresh consent and all existing paid-activation gates.
  const enablePublicDailyTestPlan = await getPublicDailyTestPlanEnabled();
  // Strangers never get the Daily card; only a signed-in, released account.
  const dailyVisible = enablePublicDailyTestPlan &&
    canBookDaily((await getSupabaseServerUser()).data.user);
  return <RegisterClient searchParams={params}
    enablePublicDailyTestPlan={dailyVisible}
    paidActivationAvailable={paidActivationAvailable} />;
}
