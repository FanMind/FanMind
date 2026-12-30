import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { isTrustedFanMindMutationRequest } from "@/lib/httpMutationPolicy.mjs";
import {
  disconnectWhatsAppCloudInboundConnection,
  getWorkspaceSocialConnections,
} from "@/lib/supabase/server";
import { requireAuthorizedWorkspaceMember } from "@/lib/workspaceAuthorization";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Stays available with the switch off, so a stored token can always be removed.
export async function POST(request: NextRequest) {
  if (!isTrustedFanMindMutationRequest(request)) {
    return NextResponse.json({ error: "origin_forbidden" }, { status: 403 });
  }
  let authorized;
  try {
    authorized = await requireAuthorizedWorkspaceMember();
  } catch {
    redirect("/login");
  }
  const { workspace } = authorized;
  if (workspace.role.trim().toLowerCase() !== "owner") redirect("/channels?whatsapp_error=role");

  const { connections } = await getWorkspaceSocialConnections(workspace.id);
  const connection = connections.find(
    (entry) => entry.platform === "whatsapp" && entry.status === "connected",
  );
  const result = connection
    ? await disconnectWhatsAppCloudInboundConnection({
        workspaceId: workspace.id,
        socialConnectionId: connection.id,
      })
    : null;
  revalidatePath("/channels");
  redirect(
    result?.disconnected
      ? "/channels?disconnected=whatsapp"
      : "/channels?whatsapp_error=disconnect",
  );
}
