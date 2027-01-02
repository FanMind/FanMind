import "server-only";

import {
  INSTAGRAM_ALL_WORKSPACES,
  isMetaChannelEnabledForWorkspace,
} from "@/lib/channelAvailability.mjs";
import { decryptToken, encryptToken } from "@/lib/facebookIntegration";
import { refreshInstagramLongLivedToken } from "@/lib/instagramIntegration";
import { refreshDueInstagramTokens } from "@/lib/instagramTokenRefreshPolicy.mjs";
import { instagramUnifiedEnabled } from "@/lib/instagramUnifiedPolicy.mjs";
import {
  getWorkspaceProcessingEntitlement,
  listInstagramConnectionsDueForTokenRefresh,
  saveRefreshedInstagramToken,
} from "@/lib/supabase/server";

const state = { resumeAfterId: "" };
let running = false;

/** Started by the timer in src/instrumentation.ts, covers all connected accounts. */
export async function runInstagramTokenRefresh(): Promise<void> {
  const setting = process.env.FANMIND_INSTAGRAM_WORKSPACE_ID;
  const onlyWorkspaceId =
    setting === INSTAGRAM_ALL_WORKSPACES ? undefined : setting?.trim().toLowerCase();
  const isAdmitted = (workspaceId: string) =>
    isMetaChannelEnabledForWorkspace(process.env, "instagram", workspaceId);
  if (
    running ||
    instagramUnifiedEnabled(process.env) ||
    // Without a single workspace in the setting: does it admit any at all?
    !isAdmitted(onlyWorkspaceId ?? "any")
  ) {
    return;
  }
  running = true;
  try {
    const counts = await refreshDueInstagramTokens({
      state,
      loadDue: async (now) =>
        (await listInstagramConnectionsDueForTokenRefresh(now, onlyWorkspaceId)).filter(
          (connection) => isAdmitted(connection.workspace_id),
        ),
      mayProcess: async (connection) => {
        const entitlement = await getWorkspaceProcessingEntitlement(connection.workspace_id);
        if (entitlement.error) throw entitlement.error;
        return entitlement.allowed;
      },
      decrypt: (connection) =>
        decryptToken(connection.page_access_token_encrypted ?? ""),
      refresh: refreshInstagramLongLivedToken,
      encrypt: encryptToken,
      save: saveRefreshedInstagramToken,
    });
    if (counts.failed || counts.deferred) console.error("Instagram token refresh incomplete", counts);
    else if (counts.refreshed) console.info("Instagram token refresh done", counts);
  } catch {
    console.error("Instagram token refresh unavailable", {
      code: "instagram_token_refresh_unavailable",
    });
  } finally {
    running = false;
  }
}
