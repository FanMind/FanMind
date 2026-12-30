// In-app notice for the Workspace owner: analyses were switched off and need a
// new confirmation. The table is created by a controlled SQL file, so every
// failure (including "not installed") means "no notice" and never breaks a page.
const TABLE = "workspace_analysis_disabled_notices";

function ownedWorkspaceId(userId, workspace) {
  if (!userId || !workspace?.id) return null;
  if (workspace.role !== "owner" || workspace.member_safe_projection) return null;
  if (workspace.owner_user_id && workspace.owner_user_id !== userId) return null;
  return workspace.id;
}

export async function readAnalysisDisabledNotice({ userId, workspace, accessToken, select }) {
  const workspaceId = ownedWorkspaceId(userId, workspace);
  if (!workspaceId || !accessToken) return false;
  const result = await select(TABLE, accessToken, "workspace_id", [["workspace_id", workspaceId]], 1, true);
  return !result.error && result.data?.workspace_id === workspaceId;
}

export async function dismissAnalysisDisabledNotice({ userId, workspace, accessToken, remove }) {
  const workspaceId = ownedWorkspaceId(userId, workspace);
  if (!workspaceId || !accessToken) return false;
  const result = await remove(TABLE, accessToken, [["workspace_id", workspaceId]]);
  return !result.error;
}
