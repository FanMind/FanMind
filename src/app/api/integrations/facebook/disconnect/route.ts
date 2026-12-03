import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import {
  disconnectFacebookSocialConnection,
  getSupabaseServerUser,
  getUserWorkspaceDashboard,
} from "@/lib/supabase/server";
import { areDemoConnectionsDisabled } from "@/lib/demoMode";
import { isTrustedFanMindMutationRequest } from "@/lib/httpMutationPolicy.mjs";
import { canManageMetaConnections } from "@/lib/metaIntegrationPolicy.mjs";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isTrustedFanMindMutationRequest(request)) {
    return NextResponse.json({ error: "origin_forbidden" }, { status: 403 });
  }
  const { data } = await getSupabaseServerUser();
  if (!data.user) redirect("/login");

  const workspaceResult = await getUserWorkspaceDashboard(data.user);
  if (!workspaceResult.workspace)
    redirect("/channels?facebook_error=workspace");
  if (!canManageMetaConnections(workspaceResult.workspace.role))
    redirect("/channels?facebook_error=role");
  if (areDemoConnectionsDisabled(data.user, workspaceResult.workspace))
    redirect("/channels?facebook_error=demo_disabled");

  const workspaceId = workspaceResult.workspace.id;
  const { connection, error } = await disconnectFacebookSocialConnection(workspaceId);
  revalidatePath("/channels");
  if (
    error ||
    connection?.workspace_id !== workspaceId ||
    connection.platform !== "facebook" ||
    connection.status !== "disconnected" ||
    connection.webhook_subscribed !== false ||
    connection.page_access_token_encrypted !== null ||
    connection.token_last_four !== null
  ) {
    redirect("/channels?facebook_error=disconnect_unconfirmed");
  }
  redirect("/channels?disconnected=facebook");
}
