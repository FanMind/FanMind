import { isTemporaryDemoUser } from "@/lib/demoMode";
import { decryptToken } from "@/lib/facebookIntegration";
import {
  isTrustedFanMindMutationRequest,
  readBoundedJsonRequest,
} from "@/lib/httpMutationPolicy.mjs";
import {
  claimWhatsAppCloudSend,
  finishWhatsAppCloudSend,
  loadWhatsAppCloudReplyContext,
  saveWhatsAppCloudOutboundMessage,
} from "@/lib/supabase/server";
import { isWhatsAppEnabledForWorkspace, sendWhatsAppReply } from "@/lib/whatsappCloudSendPolicy.mjs";
import { requireActiveAuthorizedWorkspaceMember } from "@/lib/workspaceAuthorization";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" } as const;

// The only way FanMind sends on WhatsApp: a signed-in owner clicks the button.
// No job, webhook or AI code calls this.
export async function POST(request: Request) {
  if (!isTrustedFanMindMutationRequest(request)) return reply("failed", "origin_forbidden", 403);
  let authorized;
  try {
    authorized = await requireActiveAuthorizedWorkspaceMember();
  } catch {
    return reply("failed", "access_denied", 403);
  }
  const { user, workspace } = authorized;
  if (!isWhatsAppEnabledForWorkspace(process.env, workspace.id) || isTemporaryDemoUser(user)) {
    return reply("failed", "not_available", 404);
  }
  const parsed = await readBoundedJsonRequest(request, 20_000);
  if (!parsed.ok) return reply("failed", "invalid_request", 400);
  const body = (parsed.value ?? {}) as Record<string, unknown>;

  const result = await sendWhatsAppReply(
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
      decryptToken: (value) => {
        try {
          return decryptToken(value);
        } catch {
          return null;
        }
      },
      loadContext: loadWhatsAppCloudReplyContext,
      claimSend: claimWhatsAppCloudSend,
      finishSend: finishWhatsAppCloudSend,
      saveOutbound: saveWhatsAppCloudOutboundMessage,
    },
  );
  if (result.status !== "accepted") {
    console.info("WhatsApp reply not accepted", { errorCode: result.errorCode });
  }
  // The answer is always 200 once authorized: the state is in the body.
  return reply(result.status, result.errorCode, 200);
}

function reply(status: string, errorCode: string | null, httpStatus: number) {
  return Response.json({ status, errorCode }, { status: httpStatus, headers: NO_STORE });
}
