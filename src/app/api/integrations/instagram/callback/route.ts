import { instagramUnifiedEnabled, assertUnifiedOperator, stagingInstagramOAuthContinuation } from "@/lib/instagramUnifiedPolicy.mjs";
import { runMetaInitialImport } from "@/lib/metaInitialImport";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  isMetaChannelEnabled,
  isMetaChannelEnabledForWorkspace,
} from "@/lib/channelAvailability.mjs";
import { areDemoConnectionsDisabled } from "@/lib/demoMode";
import {
  encryptToken,
  isTokenEncryptionConfigured,
  tokenLastFour,
} from "@/lib/facebookIntegration";
import {
  exchangeInstagramCode,
  exchangeInstagramLongLivedToken,
  fetchInstagramProfile,
  instagramStoredToken,
  getInstagramOAuthScopes,
  subscribeInstagramAccount,
  verifyInstagramOAuthState,
} from "@/lib/instagramIntegration";
import { canManageMetaConnections } from "@/lib/metaIntegrationPolicy.mjs";
import {
  getSupabaseServerUser,
  updateInstagramWebhookSubscribed,
  upsertInstagramSocialConnection,
} from "@/lib/supabase/server";
import { requireActiveAuthorizedWorkspace } from "@/lib/workspaceAuthorization";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const appOrigin = getCanonicalAppOrigin(url);
  const code = url.searchParams.get("code");
  const state = verifyInstagramOAuthState(url.searchParams.get("state"));

  const { data } = await getSupabaseServerUser();
  if (!data.user) {
    const continuation = stagingInstagramOAuthContinuation(request,process.env,state);
    if (continuation) return continuation;
    redirect("/login");
  }
  if (!isMetaChannelEnabled(process.env, "instagram")) {
    return redirectToChannels(appOrigin, "instagram_error=channel_unavailable");
  }
  if (!code || !state || state.userId !== data.user.id) {
    return redirectToChannels(appOrigin, "instagram_error=oauth");
  }

  let activeContext;
  try {
    activeContext = await requireActiveAuthorizedWorkspace();
  } catch {
    return redirectToChannels(appOrigin, "instagram_error=workspace_inactive");
  }
  const workspace = activeContext.workspace;
  if (!isMetaChannelEnabledForWorkspace(process.env, "instagram", workspace.id)) {
    return redirectToChannels(appOrigin, "instagram_error=channel_unavailable");
  }
  if (
    activeContext.user.id !== data.user.id ||
    workspace.id !== state.workspaceId
  ) {
    return redirectToChannels(appOrigin, "instagram_error=workspace");
  }
  if (!canManageMetaConnections(workspace.role)) {
    return redirectToChannels(appOrigin, "instagram_error=role");
  }
  if (areDemoConnectionsDisabled(data.user, workspace)) {
    return redirectToChannels(appOrigin, "instagram_error=demo_disabled");
  }

  try {
    if (process.env.INSTAGRAM_LOGIN_MODE === "unified") assertUnifiedOperator(process.env,data.user.id,workspace.id);
    const shortLivedToken = await exchangeInstagramCode(code);
    const token = await exchangeInstagramLongLivedToken(shortLivedToken);
    const profile = await fetchInstagramProfile(token);
    if (!isTokenEncryptionConfigured()) {
      return redirectToChannels(appOrigin, "instagram_error=encryption");
    }
    const encryptedToken = encryptToken(instagramStoredToken(token));
    if (!encryptedToken) {
      return redirectToChannels(appOrigin, "instagram_error=encryption");
    }

    const connectedAt = new Date();
    const tokenExpiresAt = token.expiresIn
      ? new Date(connectedAt.getTime() + token.expiresIn * 1_000).toISOString()
      : null;
    const result = await upsertInstagramSocialConnection({
      workspaceId: state.workspaceId,
      connectedBy: data.user.id,
      externalAccountId: profile.userId,
      externalAccountName: profile.username,
      pageId: profile.userId,
      pageName: profile.username,
      pageAccessTokenEncrypted: encryptedToken,
      tokenLastFour: tokenLastFour(token.accessToken),
      scopes: token.scopes ?? [...getInstagramOAuthScopes(state.connectionType)],
      webhookSubscribed: false,
      oauthLoginType: instagramUnifiedEnabled(process.env) ? "instagram_unified_login" : "instagram_login",
      externalAccountType: "professional",
      tokenExpiresAt,
      permissionsVerifiedAt: token.scopes ? connectedAt.toISOString() : null,
    });
    if (result.error || !result.connection) {
      console.error("Instagram social connection save failed", {
        code: "instagram_connection_save_failed",
        workspaceIdPresent: Boolean(state.workspaceId),
        accountIdPresent: Boolean(profile.userId),
        usernamePresent: Boolean(profile.username),
        hasEncryptedToken: true,
      });
      return redirectToChannels(appOrigin, "instagram_error=save");
    }

    let webhookNotice = "";
    if (state.connectionType !== "instagram_insights" && result.connection) {
      // The connection is already saved: a failed subscription must neither
      // look like a failed login nor stay unnoticed.
      // null: the call broke off, so Meta may or may not have the subscription.
      let subscribed: boolean | null = null;
      try {
        subscribed = await subscribeInstagramAccount(
          profile.userId,
          token.accessToken,
          state.connectionType,
        );
      } catch {
        console.error("Instagram webhook subscription unavailable", {
          code: "instagram_webhook_subscription_failed",
        });
      }
      if (!subscribed) webhookNotice = "&instagram_webhook=failed";
      // An open outcome keeps the stored state of this connection, so a working
      // subscription is not marked as switched off. A clear refusal stores false.
      if (subscribed !== null) {
        const webhookResult = await updateInstagramWebhookSubscribed(
          result.connection.id,
          subscribed,
        );
        if (webhookResult.error) {
          console.error("Instagram webhook status save failed", {
            code: "instagram_webhook_status_save_failed",
            accountIdPresent: true,
            subscribed,
          });
        }
      }
    }

    const initialImport = await runMetaInitialImport(result.connection, state.connectionType);
    revalidatePath("/channels");
    return redirectToChannels(
      appOrigin,
      `connected=${state.connectionType}&meta_import=${initialImport}${webhookNotice}`,
    );
  } catch {
    console.error("Instagram OAuth callback failed", {
      code: "instagram_oauth_callback_failed",
    });
    return redirectToChannels(appOrigin, "instagram_error=callback");
  }
}

function redirectToChannels(appOrigin: string, query: string): Response {
  return Response.redirect(new URL(`/channels?${query}`, appOrigin), 302);
}

function getCanonicalAppOrigin(requestUrl: URL): string {
  for (const value of [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.FANMIND_APP_URL,
    process.env.INSTAGRAM_REDIRECT_URI,
  ]) {
    const origin = parseOrigin(value);
    if (origin) return origin;
  }
  return requestUrl.origin;
}

function parseOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.origin
      : null;
  } catch {
    return null;
  }
}
