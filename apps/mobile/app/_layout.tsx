import "react-native-url-polyfill/auto";

import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { LOCAL_FOLLOWUP_REMINDERS_ENABLED } from "@/lib/followupReminderPolicy.mjs";
import { AuthProvider } from "@/providers/AuthProvider";
import { FollowupReminderSync } from "@/providers/FollowupReminderSync";
import { NotificationIntentProvider } from "@/providers/NotificationIntentProvider";
import { WorkspaceProvider } from "@/providers/WorkspaceProvider";
import { colors } from "@/theme/tokens";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NotificationIntentProvider>
          <WorkspaceProvider>
            <StatusBar style="light" />
            {LOCAL_FOLLOWUP_REMINDERS_ENABLED ? <FollowupReminderSync /> : null}
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.background },
                animation: "fade",
              }}
            >
              <Stack.Screen name="index" />
              <Stack.Screen name="(auth)" />
              <Stack.Screen name="(app)" />
            </Stack>
          </WorkspaceProvider>
        </NotificationIntentProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
