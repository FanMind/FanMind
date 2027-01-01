import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Text } from "react-native";

import {
  Card,
  PrimaryButton,
  SecondaryButton,
  SectionTitle,
  mobileStyles,
} from "@/components/ui";
import { localFollowupReminders } from "@/lib/localFollowupReminder";

export function FollowupReminderCard({
  userId,
  workspaceId,
}: {
  userId: string;
  workspaceId: string;
}) {
  // Null until the choice of this account is read.
  const [optedIn, setOptedIn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void localFollowupReminders.isOptedIn(userId).then((value) => {
        if (active) setOptedIn(value);
      });
      return () => {
        active = false;
      };
    }, [userId]),
  );

  async function change(next: boolean) {
    setBusy(true);
    setError(null);
    const result = next
      ? await localFollowupReminders.enable(userId, workspaceId)
      : await localFollowupReminders.disable(userId);
    // Switched off counts right away, even if it could not be stored.
    if (result.ok || !next) setOptedIn(next);
    setError(result.error);
    setBusy(false);
  }

  return (
    <Card>
      <SectionTitle eyebrow="Auf diesem Handy">Follow-up-Erinnerung</SectionTitle>
      <Text style={mobileStyles.body}>
        Dein Handy kann dich an Tagen mit fälligem Follow-up ungefähr um 9 Uhr
        erinnern. Die Erinnerung enthält keine Namen.
      </Text>
      <Text style={mobileStyles.muted}>
        Geplant wird für 14 Tage mit dem Stand, den die App zuletzt geladen hat.
        Nach dem Abmelden musst du die Erinnerung neu einschalten.
      </Text>
      {error ? <Text style={mobileStyles.error}>{error}</Text> : null}
      {optedIn ? (
        <SecondaryButton disabled={busy} onPress={() => void change(false)}>
          Erinnerung ausschalten
        </SecondaryButton>
      ) : optedIn === false ? (
        <PrimaryButton busy={busy} onPress={() => void change(true)}>
          Erinnerung einschalten
        </PrimaryButton>
      ) : null}
    </Card>
  );
}
