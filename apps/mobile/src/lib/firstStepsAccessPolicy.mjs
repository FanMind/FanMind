function futureOrEmpty(value, nowMs) {
  return value === null || value === undefined || Date.parse(value) > nowMs;
}

/**
 * Whether an owner's workspace is activated, so that the first steps can work.
 * Display only, the server decides on its own. Stricter than the server in
 * unclear cases: the card is then hidden.
 */
function isWorkspaceActivatedForFirstSteps(workspace, now = new Date()) {
  const nowMs = now.getTime();
  if (
    !workspace ||
    workspace.workspace_access_mode !== "active" ||
    workspace.billing_suspended_at ||
    !futureOrEmpty(workspace.subscription_effective_end_at, nowMs)
  ) {
    return false;
  }
  const flags = workspace.test_access_flags ?? {};
  if (flags.temporary_processing_access === true) {
    return (
      Date.parse(String(flags.temporary_processing_access_expires_at ?? "")) > nowMs
    );
  }
  return (
    workspace.billing_status === "active" ||
    (workspace.billing_status === "demo_free" &&
      workspace.billing_manual_override === true)
  );
}

export { isWorkspaceActivatedForFirstSteps };
