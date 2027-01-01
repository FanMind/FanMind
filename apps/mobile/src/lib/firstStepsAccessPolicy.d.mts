export type FirstStepsWorkspaceAccess = {
  workspace_access_mode: string | null;
  billing_status: string | null;
  billing_suspended_at: string | null;
  billing_manual_override: boolean | null;
  subscription_effective_end_at: string | null;
  test_access_flags: Record<string, boolean | string> | null;
};

export function isWorkspaceActivatedForFirstSteps(
  workspace: FirstStepsWorkspaceAccess | null,
  now?: Date,
): boolean;
