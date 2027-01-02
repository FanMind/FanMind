"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";
import { isAdminNumberKey, isFeatureKey, parseAdminNumber, saveAdminNumber, saveFeatureSwitch } from "@/lib/featureSwitches";
import { featureBlockedReason } from "./switchReadiness";

export async function switchFeatureAction(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const key = formData.get("feature");
  const choice = formData.get("enabled");
  let result = "invalid";
  if (isFeatureKey(key) && (choice === "true" || choice === "false") && formData.get("confirmed") === "yes") {
    const enabled = choice === "true";
    if (enabled && (await featureBlockedReason(key))) {
      result = "not_ready";
    } else {
      try {
        saveFeatureSwitch(key, enabled, admin.id);
        result = enabled ? "on" : "off";
        // The menu of every page depends on the switches.
        revalidatePath("/", "layout");
      } catch {
        console.error("feature_switch_save_failed");
        result = "failed";
      }
    }
  }
  redirect(`/admin/settings?switch=${result}`);
}

export async function saveAdminNumberAction(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const key = formData.get("number");
  const value = isAdminNumberKey(key) ? parseAdminNumber(key, formData.get("value")) : null;
  let result = "range";
  if (isAdminNumberKey(key) && value !== null) {
    try {
      saveAdminNumber(key, value, admin.id);
      result = "saved";
    } catch {
      console.error("admin_number_save_failed");
      result = "failed";
    }
  }
  redirect(`/admin/settings?switch=${result}`);
}
