"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";
import { isFeatureKey, saveFeatureSwitch } from "@/lib/featureSwitches";
import { isFeatureReady } from "./readiness";

export async function switchFeature(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const key = formData.get("feature");
  const choice = formData.get("enabled");
  let result = "invalid";
  if (isFeatureKey(key) && (choice === "true" || choice === "false")) {
    const enabled = choice === "true";
    if (enabled && !(await isFeatureReady(key))) {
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
  redirect(`/admin/funktionen?result=${result}`);
}
