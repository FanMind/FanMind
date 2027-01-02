import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import {
  isMetaChannelEnabled,
  isMetaChannelEnabledForWorkspace,
} from "@/lib/channelAvailability.mjs";
import { areDemoConnectionsDisabled } from "@/lib/demoMode";
import { completeFacebookOAuthConnection } from "@/lib/facebookConnectionFlow";
import { verifyPendingFacebookPageSelection } from "@/lib/facebookIntegration";
import {
  FACEBOOK_PAGE_SELECTION_COOKIE,
  normalizeFacebookPageSelectionId,
} from "@/lib/facebookPageSelectionPolicy.mjs";
import { isTrustedFanMindMutationRequest, readBoundedFormDataRequest } from "@/lib/httpMutationPolicy.mjs";
import { canManageMetaConnections } from "@/lib/metaIntegrationPolicy.mjs";
import {
  getSupabaseServerUser,
} from "@/lib/supabase/server";
import { requireActiveAuthorizedWorkspace } from "@/lib/workspaceAuthorization";

export const dynamic = "force-dynamic";

const MAX_PAGE_SELECTION_BODY_BYTES = 8_000;

export async function POST(request: NextRequest) {
  if (!isTrustedFanMindMutationRequest(request)) {
    return NextResponse.json({ error: "origin_forbidden" }, { status: 403 });
  }

  const { data } = await getSupabaseServerUser();
  if (!data.user) return redirectResponse("/login");
  if (!isMetaChannelEnabled(process.env, "facebook"))
    return clearAndRedirect(request, "/channels?facebook_error=channel_unavailable");

  let activeContext;
  try {
    activeContext = await requireActiveAuthorizedWorkspace();
  } catch {
    return clearAndRedirect(
      request,
      "/channels?facebook_error=workspace_inactive",
    );
  }
  const workspace = activeContext.workspace;
  if (!isMetaChannelEnabledForWorkspace(process.env, "facebook", workspace.id))
    return clearAndRedirect(request, "/channels?facebook_error=channel_unavailable");
  if (activeContext.user.id !== data.user.id)
    return clearAndRedirect(request, "/channels?facebook_error=workspace");
  if (!canManageMetaConnections(workspace.role))
    return clearAndRedirect(request, "/channels?facebook_error=role");
  if (areDemoConnectionsDisabled(data.user, workspace))
    return clearAndRedirect(request, "/channels?facebook_error=demo_disabled");

  const pending = verifyPendingFacebookPageSelection(
    request.cookies.get(FACEBOOK_PAGE_SELECTION_COOKIE)?.value,
  );
  if (
    !pending ||
    pending.userId !== data.user.id ||
    pending.workspaceId !== workspace.id
  ) {
    return clearAndRedirect(
      request,
      "/channels?facebook_error=page_selection_expired",
    );
  }

  const parsed = await readBoundedFormDataRequest(request, MAX_PAGE_SELECTION_BODY_BYTES);
  if (!parsed.ok && parsed.reason === "payload_too_large") {
    return NextResponse.json({ error: "invalid_request" }, { status: 413 });
  }
  const selectedPageId = normalizeFacebookPageSelectionId(
    parsed.ok ? parsed.value.get("page_id") : null,
  );
  if (!selectedPageId) {
    return redirectResponse("/channels/facebook/select?error=invalid");
  }

  try {
    const result = await completeFacebookOAuthConnection({
      workspaceId: workspace.id,
      connectedBy: data.user.id,
      connectionType: pending.connectionType,
      userAccessToken: pending.userAccessToken,
      selectedPageId,
    });
    if (!result.ok) {
      if (result.errorCode === "page_selection_invalid") {
        return redirectResponse("/channels/facebook/select?error=invalid");
      }
      return clearAndRedirect(
        request,
        `/channels?facebook_error=${result.errorCode}&type=${pending.connectionType}`,
      );
    }

    revalidatePath("/channels");
    return clearAndRedirect(
      request,
      `/channels?connected=${result.connectedType}&meta_import=${result.initialImport}`,
    );
  } catch {
    return clearAndRedirect(
      request,
      "/channels?facebook_error=callback",
    );
  }
}

// Relative on purpose: behind the reverse proxy `request.url` is the internal
// address, which CSP `form-action 'self'` blocks after the form POST.
function redirectResponse(path: string): NextResponse {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}

function clearAndRedirect(request: NextRequest, path: string): NextResponse {
  const response = redirectResponse(path);
  response.cookies.set(FACEBOOK_PAGE_SELECTION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 0,
  });
  return response;
}
