"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";
import { confirmSwitches, currentSwitchState, getAdminNumber, isAdminNumberKey, isFeatureKey, isFeatureOn, parseAdminNumber, saveAdminNumber, saveFeatureSwitch } from "@/lib/featureSwitches";
import { recordSwitchChange, SWITCHES_CONFIRMED } from "@/lib/operations";
import { featureBlockedReason } from "./switchReadiness";

const failures: Record<string, string> = { feature_switches_unreadable: "unreadable", feature_switches_damaged: "damaged" };

function failed(error: unknown, code: string): string {
  console.error(code);
  return failures[error instanceof Error ? error.message : ""] ?? "failed";
}

/** The history never stops a change: turning off must always work. */
const historyNote = (written: boolean) => (written ? "" : "&history=failed");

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
        const before = isFeatureOn(key);
        const saved = saveFeatureSwitch(key, enabled, admin.id) === "saved";
        const written = await recordSwitchChange({ setting: key, from: before, to: enabled, ...(saved ? {} : { saved: false as const }) }, admin);
        result = `${enabled ? "on" : saved ? "off" : "off_unsaved"}${historyNote(written)}`;
        // The menu of every page depends on the switches.
        revalidatePath("/", "layout");
      } catch (error) {
        result = failed(error, "feature_switch_save_failed");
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
      const before = getAdminNumber(key);
      saveAdminNumber(key, value, admin.id);
      result = `saved${historyNote(await recordSwitchChange({ setting: key, from: before, to: value }, admin))}`;
    } catch (error) {
      result = failed(error, "admin_number_save_failed");
    }
  }
  redirect(`/admin/settings?switch=${result}`);
}

/** Saves the state the admin has just seen. Nothing is turned on or off. */
export async function confirmSwitchesAction(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const state = currentSwitchState();
  let result = "changed";
  if (formData.get("shown") === JSON.stringify(state)) {
    try {
      confirmSwitches(admin.id);
      result = `confirmed${historyNote(await recordSwitchChange({ setting: SWITCHES_CONFIRMED, from: null, to: null, state }, admin))}`;
    } catch (error) {
      result = failed(error, "feature_switch_confirm_failed");
    }
  }
  redirect(`/admin/settings?switch=${result}`);
}
