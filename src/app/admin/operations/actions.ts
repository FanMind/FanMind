"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";
import { acknowledgeOpenWarnings } from "@/lib/operations";

/** Confirms exactly the messages of one row, as the admin saw them. */
export async function acknowledgeWarningsAction(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const result = formData.get("confirmed") === "yes"
    ? await acknowledgeOpenWarnings({
        ids: String(formData.get("ids") ?? "").split(","),
        severity: String(formData.get("severity") ?? ""),
        seenUntil: String(formData.get("seenUntil") ?? ""),
      }, admin.id)
    : { acknowledged: 0, error: "not_confirmed" };
  revalidatePath("/admin", "layout");
  redirect(`/admin/operations?acknowledged=${result.acknowledged}${result.error ? "&failed=1" : ""}`);
}
