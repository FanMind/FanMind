import { handleSocialRequest } from "@/lib/socialProviderFlow.mjs";
import { socialProviderStore } from "@/lib/socialProviderStore.mjs";
import type { SupabaseServerUser, WorkspaceDashboardRow } from "@/lib/supabase/server";

/**
 * Channels with a connected TikTok, X or Threads account. It asks the same handler as
 * the dialog, with the same checks, so card and dialog cannot disagree.
 */
export async function getConnectedSocialChannels(
  user: SupabaseServerUser,
  workspace: WorkspaceDashboardRow,
  demo: boolean,
): Promise<string[]> {
  if (demo) return [];
  const channels = await Promise.all(
    [["tiktok", "tiktok"], ["x", "twitter"], ["threads", "threads"]].map(async ([provider, channel]) => {
      const response = await handleSocialRequest({
        request: new Request("https://fanmind.invalid/status"),
        provider,
        action: "status",
        store: socialProviderStore(),
        authorize: async () => ({ user, workspace, demo }),
      });
      const status = await response.json();
      return status.connected === true ? channel : null;
    }),
  );
  return channels.filter((channel): channel is string => channel !== null);
}
