import { isMetaChannelEnabledForWorkspace } from "@/lib/channelAvailability.mjs";
import { areDemoConnectionsDisabled } from "@/lib/demoMode";
import { decryptToken } from "@/lib/facebookIntegration";
import {
  isTrustedFanMindMutationRequest,
  readBoundedJsonRequest,
} from "@/lib/httpMutationPolicy.mjs";
import { unwrapInstagramCredential } from "@/lib/instagramIntegration";
import { instagramUnifiedEnabled } from "@/lib/instagramUnifiedPolicy.mjs";
import { isMetaReplyEnabledForWorkspace, sendMetaReply } from "@/lib/metaReplyPolicy.mjs";
import {
  claimMetaReplySend,
  finishMetaReplySend,
  loadMetaReplyContext,
  saveMetaReplyOutboundMessage,
} from "@/lib/supabase/server";
import { requireActiveAuthorizedWorkspaceMember } from "@/lib/workspaceAuthorization";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" } as const;

// The only way FanMind sends on Facebook or Instagram: a signed-in owner
// clicks the button. No job, webhook or AI code calls this.
export async function POST(request: Request) {
  if (!isTrustedFanMindMutationRequest(request)) return reply("failed", "origin_forbidden", 403);
  let authorized;
  try {
    authorized = await requireActiveAuthorizedWorkspaceMember();
  } catch {
    return reply("failed", "access_denied", 403);
  }
  const { user, workspace } = authorized;
  if (
    !isMetaReplyEnabledForWorkspace(process.env, workspace.id) ||
    areDemoConnectionsDisabled(user, workspace)
  ) {
    return reply("failed", "not_available", 404);
  }
  const parsed = await readBoundedJsonRequest(request, 20_000);
  if (!parsed.ok) return reply("failed", "invalid_request", 400);
  const body = (parsed.value ?? {}) as Record<string, unknown>;

  const result = await sendMetaReply(
    {
      workspaceId: workspace.id,
      userId: user.id,
      conversationId: body.conversationId,
      requestKey: body.requestKey,
      text: body.text,
      confirmed: body.confirmed === true,
    },
    {
      fetch,
      isChannelEnabled: (platform) =>
        isMetaChannelEnabledForWorkspace(process.env, platform, workspace.id),
      decryptToken: (platform, connection) => {
        try {
          const stored = decryptToken(connection.page_access_token_encrypted);
          if (!stored || platform === "facebook") return stored;
          // The unified operator test login has another API and cannot send here.
          return instagramUnifiedEnabled(process.env)
            ? null
            : unwrapInstagramCredential(stored, connection.page_id);
        } catch {
          return null;
        }
      },
      loadContext: loadMetaReplyContext,
      claimSend: claimMetaReplySend,
      finishSend: finishMetaReplySend,
      saveOutbound: saveMetaReplyOutboundMessage,
    },
  );
  if (result.status !== "accepted") {
    console.info("Meta reply not accepted", { errorCode: result.errorCode });
  }
  // The answer is always 200 once authorized: the state is in the body.
  return reply(result.status, result.errorCode, 200);
}

function reply(status: string, errorCode: string | null, httpStatus: number) {
  return Response.json({ status, errorCode }, { status: httpStatus, headers: NO_STORE });
}
