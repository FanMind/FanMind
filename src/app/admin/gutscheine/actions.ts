"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";
import { isFreeAccessCodesEnabled, parseFreeAccessDuration, parseFreeAccessMonthlyAiUsd } from "@/lib/freeAccessCodePolicy.mjs";
import { createFreeAccessCode, revokeFreeAccessCode, setFreeAccessAiLimit } from "@/lib/freeAccessCodes";
import { createStartCode, revokeStartCode } from "@/lib/capacityStartCodes.mjs";
import { isStripeBillingWriteFrozen } from "@/lib/stripeBillingWriteFreeze.mjs";
import { getStripeClient } from "@/lib/stripeClient";
import { getStripeSecretKeyMode } from "@/lib/stripeKeyPolicy.mjs";

const PAGE = "/admin/gutscheine";
const KNOWN = new Set(["coupon", "limit", "used"]);

async function run(done: string, change: (stripe: NonNullable<ReturnType<typeof getStripeClient>>) => Promise<void>) {
  await requirePlatformAdmin();
  const stripe = getStripeClient();
  let result = done;
  if (!stripe || isStripeBillingWriteFrozen()) result = "locked";
  else {
    try {
      await change(stripe);
    } catch (error) {
      result = error instanceof Error && KNOWN.has(error.message) ? error.message : "failed";
    }
  }
  revalidatePath(PAGE);
  redirect(`${PAGE}?result=${result}`);
}

export async function createStartCodeAction(formData: FormData) {
  await run("start-created", (stripe) => createStartCode(stripe, {
    requestId: String(formData.get("requestId") ?? ""),
    priceId: process.env.STRIPE_PRICE_CAPACITY_99?.trim(),
    livemode: getStripeSecretKeyMode(process.env.STRIPE_SECRET_KEY) === "live",
  }));
}

export async function revokeStartCodeAction(formData: FormData) {
  await run("revoked", (stripe) => revokeStartCode(stripe, String(formData.get("id") ?? "")));
}

async function runFree(change: (adminUserId: string) => Promise<string>) {
  const admin = await requirePlatformAdmin();
  let result = "free-off";
  if (isFreeAccessCodesEnabled()) {
    try {
      result = await change(admin.id);
    } catch {
      result = "failed";
    }
  }
  revalidatePath(PAGE);
  redirect(`${PAGE}?result=${result}`);
}

export async function createFreeAccessCodeAction(formData: FormData) {
  await runFree(async (adminUserId) => {
    const duration = parseFreeAccessDuration(formData.get("mode"), formData.get("days"));
    if (!duration) return "days";
    await createFreeAccessCode(adminUserId, duration.accessDays);
    return "created";
  });
}

export async function revokeFreeAccessCodeAction(formData: FormData) {
  await runFree(async () => await revokeFreeAccessCode(String(formData.get("id") ?? "")) ? "revoked" : "used");
}

// Used in the customer list, next to the access buttons.
export async function setFreeAccessAiLimitAction(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const usd = parseFreeAccessMonthlyAiUsd(formData.get("usd"));
  const saved = isFreeAccessCodesEnabled() && usd !== null &&
    await setFreeAccessAiLimit(admin.id, String(formData.get("workspaceId") ?? ""), usd).catch(() => false);
  const workspaceId = String(formData.get("workspaceId") ?? "");
  if (formData.get("view") === "workspace" && /^[0-9a-f-]{36}$/u.test(workspaceId)) {
    revalidatePath(`/admin/billing/workspaces/${workspaceId}`);
    redirect(`/admin/billing/workspaces/${workspaceId}?result=${saved ? "ai-limit-saved" : "ai-limit-failed"}`);
  }
  const page = Number(formData.get("usersPage"));
  revalidatePath("/admin/billing");
  redirect(`/admin/billing?tab=customers&users_page=${Number.isInteger(page) && page > 0 ? page : 1}&crm_access=${saved ? "updated" : "failed"}`);
}
