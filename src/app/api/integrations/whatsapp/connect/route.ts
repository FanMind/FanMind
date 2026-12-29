import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { areDemoConnectionsDisabled } from "@/lib/demoMode";
import { encryptToken } from "@/lib/facebookIntegration";
import {
  isTrustedFanMindMutationRequest,
  readBoundedFormDataRequest,
} from "@/lib/httpMutationPolicy.mjs";
import {
  precheckWhatsAppCloudConnection,
  saveWhatsAppCloudConnection,
} from "@/lib/supabase/server";
import { connectWhatsAppNumber, isWhatsAppEnabledForWorkspace } from "@/lib/whatsappCloudSendPolicy.mjs";
import { requireActiveAuthorizedWorkspaceMember } from "@/lib/workspaceAuthorization";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!isTrustedFanMindMutationRequest(request)) {
    return NextResponse.json({ error: "origin_forbidden" }, { status: 403 });
  }
  let authorized;
  try {
    // Owner of an active workspace only.
    authorized = await requireActiveAuthorizedWorkspaceMember();
  } catch {
    redirect("/channels?whatsapp_error=role");
  }
  const { user, workspace } = authorized;
  if (!isWhatsAppEnabledForWorkspace(process.env, workspace.id)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  if (areDemoConnectionsDisabled(user, workspace)) redirect("/channels?whatsapp_error=demo");

  // Counts the real bytes, not only the declared length.
  const body = await readBoundedFormDataRequest(request, 8_000);
  if (!body.ok) {
    return NextResponse.json(
      { error: body.reason },
      { status: body.reason === "payload_too_large" ? 413 : 400 },
    );
  }
  const form = body.value;
  const result = await connectWhatsAppNumber(
    {
      workspaceId: workspace.id,
      userId: user.id,
      phoneNumberId: form.get("phoneNumberId"),
      businessAccountId: form.get("businessAccountId"),
      accessToken: form.get("accessToken"),
      pin: form.get("pin"),
    },
    {
      fetch,
      encryptToken,
      precheck: precheckWhatsAppCloudConnection,
      saveConnection: saveWhatsAppCloudConnection,
    },
  );
  revalidatePath("/channels");
  redirect(
    result.ok
      ? "/channels?connected=whatsapp"
      : `/channels?whatsapp_error=${encodeURIComponent(result.errorCode ?? "save")}`,
  );
}
