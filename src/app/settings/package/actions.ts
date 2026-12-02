"use server";

import { redirect } from "next/navigation";
import { canManageCapacityPackageChanges, changeCapacityCancellation, changeCapacityPackage } from "@/lib/capacityPackageManagement";
import { canPrepareCapacitySandboxWorkspace } from "@/lib/capacitySandboxWorkspace";
import { getSupabaseServerUser } from "@/lib/supabase/server";

export async function submitCapacityPackageChange(formData: FormData) {
  const { data } = await getSupabaseServerUser();
  if (!data.user) redirect("/login");
  if (!canManageCapacityPackageChanges(data.user)) redirect("/settings/package?capacity_change=unavailable");
  const withdraw = formData.get("changeAction") === "withdraw";
  const schedule = formData.get("changeAction") === "schedule" && formData.get("confirmChange") === "on";
  if (!withdraw && !schedule) redirect("/settings/package?capacity_change=unavailable");
  let result: string;
  try {
    result = await changeCapacityPackage(data.user,formData.get("capacityPackage"),withdraw);
  } catch {
    result = "unavailable";
  }
  redirect(`/settings/package?capacity_change=${result}`);
}

async function setSandboxCancellation(desired: boolean) {
  const { data } = await getSupabaseServerUser();
  if (!data.user) redirect("/login");
  if (!canPrepareCapacitySandboxWorkspace(data.user)) redirect("/settings/package?capacity_cancel=unavailable");
  let result: string;
  try {
    result=await changeCapacityCancellation(data.user,desired);
  } catch {
    result="unavailable";
  }
  redirect(`/settings/package?capacity_cancel=${result}`);
}

export async function requestCapacitySandboxCancellation() {
  await setSandboxCancellation(true);
}

export async function revokeCapacitySandboxCancellation() {
  await setSandboxCancellation(false);
}
