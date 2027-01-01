import "server-only";

import {
  isMetaChannelEnabled,
  isMetaChannelEnabledForWorkspace,
} from "@/lib/channelAvailability.mjs";
import { decryptToken, encryptToken } from "@/lib/facebookIntegration";
import { refreshInstagramLongLivedToken } from "@/lib/instagramIntegration";
import {
  createInstagramTokenRefreshGate,
  refreshDueInstagramTokens,
} from "@/lib/instagramTokenRefreshPolicy.mjs";
import { instagramUnifiedEnabled } from "@/lib/instagramUnifiedPolicy.mjs";
import {
  listInstagramConnectionsDueForTokenRefresh,
  saveRefreshedInstagramToken,
} from "@/lib/supabase/server";

const mayStart = createInstagramTokenRefreshGate();

/**
 * Runs after any Instagram webhook and after opening the channel page. It covers
 * all connected accounts, so a quiet account is renewed by the traffic of others.
 */
export async function runInstagramTokenRefresh(): Promise<void> {
  if (
    !isMetaChannelEnabled(process.env, "instagram") ||
    instagramUnifiedEnabled(process.env) ||
    !mayStart()
  ) {
    return;
  }
  try {
    const counts = await refreshDueInstagramTokens({
      loadDue: async (now) =>
        (await listInstagramConnectionsDueForTokenRefresh(now)).filter(
          (connection) =>
            isMetaChannelEnabledForWorkspace(
              process.env,
              "instagram",
              connection.workspace_id,
            ),
        ),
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
