import "server-only";

import {
  isInstagramWorkspaceAllowed,
  isMetaChannelEnabled,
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

/** Started by the timer in src/instrumentation.ts, covers all connected accounts. */
export async function runInstagramTokenRefresh(): Promise<void> {
  const onlyWorkspaceId = process.env.FANMIND_INSTAGRAM_WORKSPACE_ID?.trim().toLowerCase();
  if (
    !isMetaChannelEnabled(process.env, "instagram") ||
    instagramUnifiedEnabled(process.env) ||
    !isInstagramWorkspaceAllowed(process.env, onlyWorkspaceId)
  ) {
    return;
  }
  try {
    const counts = await refreshDueInstagramTokens({
      loadDue: (now) => listInstagramConnectionsDueForTokenRefresh(now, onlyWorkspaceId),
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
    if (counts.failed) console.error("Instagram token refresh incomplete", counts);
    else if (counts.refreshed) console.info("Instagram token refresh done", counts);
  } catch {
    console.error("Instagram token refresh unavailable", {
      code: "instagram_token_refresh_unavailable",
    });
  }
}
