"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isTemporaryDemoUser } from "@/lib/demoMode";
import {
  findWhatsAppPhoneOwners,
  relinkWhatsAppCloudThreads,
  updateContactWhatsAppPhone,
} from "@/lib/supabase/server";
import { saveContactPhone } from "@/lib/whatsappContactPhonePolicy.mjs";
import { isWhatsAppEnabledForWorkspace } from "@/lib/whatsappCloudSendPolicy.mjs";
import { requireContactInActiveAuthorizedWorkspace } from "@/lib/workspaceAuthorization";

export async function saveContactWhatsAppPhone(formData: FormData) {
  const contactId = String(formData.get("contactId") ?? "").trim();
  const { user, workspace, contact } = await requireContactInActiveAuthorizedWorkspace(contactId);
  if (!isWhatsAppEnabledForWorkspace(process.env, workspace.id) || isTemporaryDemoUser(user)) {
    redirect("/fans");
  }
  const result = await saveContactPhone(
    { workspaceId: workspace.id, contactId: contact.id, value: formData.get("phone") },
    {
      findOwner: findWhatsAppPhoneOwners,
      update: updateContactWhatsAppPhone,
      relink: relinkWhatsAppCloudThreads,
    },
  );
  const path = `/fans/${encodeURIComponent(contact.id)}`;
  revalidatePath(path);
  const language = formData.get("lang") === "en" ? "&lang=en" : "";
  redirect(`${path}?whatsapp_phone=${result}${language}`);
}
