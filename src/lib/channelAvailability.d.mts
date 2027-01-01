export const INSTAGRAM_ALL_WORKSPACES: "all";

export function isMetaChannelEnabled(
  environment: Record<string, string | undefined> | undefined,
  channel: string,
): boolean;

export function isInstagramWorkspaceAllowed(
  environment: Record<string, string | undefined> | undefined,
  workspaceId: string | undefined,
): boolean;

export function isMetaChannelEnabledForWorkspace(
  environment: Record<string, string | undefined> | undefined,
  channel: string,
  workspaceId: string | undefined,
): boolean;

export function isInstagramCommentsOffered(
  environment: Record<string, string | undefined> | undefined,
): boolean;
