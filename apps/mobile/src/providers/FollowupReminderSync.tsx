import { useEffect } from "react";
import { AppState } from "react-native";

import { onFollowupsChanged } from "@/lib/followupChangeSignal.mjs";
import { localFollowupReminders } from "@/lib/localFollowupReminder";
import { useAuth } from "@/providers/AuthProvider";
import { useWorkspace } from "@/providers/WorkspaceProvider";

/** Plans again after loading, after changes and when the app is opened again. */
export function FollowupReminderSync() {
  const { session, loading } = useAuth();
  const { workspace } = useWorkspace();
  const userId = session?.user.id ?? null;
  const workspaceId = workspace?.id ?? null;

  useEffect(() => {
    if (!loading) localFollowupReminders.setOwner(userId);
  }, [loading, userId]);

  useEffect(() => {
    if (loading || !userId || !workspaceId) return;
    const plan = () => void localFollowupReminders.sync(userId, workspaceId);
    plan();
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") plan();
    });
    const stopListening = onFollowupsChanged(plan);
    return () => {
      appState.remove();
      stopListening();
    };
  }, [loading, userId, workspaceId]);

  return null;
}
