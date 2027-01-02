"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";
import { settlePaymentAlert } from "@/lib/operations";

const PAGE = "/admin/billing";

export async function settlePaymentAlertAction(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const settled = await settlePaymentAlert(String(formData.get("id") ?? ""), admin.id).catch(() => false);
  revalidatePath(PAGE);
  redirect(settled ? PAGE : `${PAGE}?payment_alert=failed`);
}
