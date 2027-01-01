import { useCallback, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

import { FollowupReminderCard } from "@/components/FollowupReminderCard";
import {
  BrandMark,
  Card,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SectionTitle,
  StatusPill,
  mobileStyles,
} from "@/components/ui";
import { hasAiConsent, revokeAiConsent } from "@/lib/aiConsent";
import {
  disableMobilePushRegistration,
  enableMobilePushRegistration,
  getMobilePushRegistrationStatus,
} from "@/lib/mobilePushRegistration";
import { LOCAL_FOLLOWUP_REMINDERS_ENABLED } from "@/lib/followupReminderPolicy.mjs";
import {
  createPushReminderStore,
  EMPTY_PUSH_REMINDER_STATE,
} from "@/lib/pushReminderStore.mjs";
import { useAuth } from "@/providers/AuthProvider";
import { useWorkspace } from "@/providers/WorkspaceProvider";
import { colors, spacing, typography } from "@/theme/tokens";

function roleLabel(role: string | undefined): string {
  if (!role) return "offen";
  return role === "owner" ? "Inhaber" : "Teammitglied";
}

export default function SettingsScreen() {
  const router = useRouter();
  const { session, signOut } = useAuth();
  const { workspace } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [push, setPush] = useState(EMPTY_PUSH_REMINDER_STATE);
  const [pushReminders] = useState(() =>
    createPushReminderStore({
      load: getMobilePushRegistrationStatus,
      enable: enableMobilePushRegistration,
      disable: disableMobilePushRegistration,
      onChange: setPush,
    }),
  );

  const userId = session?.user.id;
  const accessToken = session?.access_token;
  const [aiConsent, setAiConsent] = useState(false);
  const [aiConsentError, setAiConsentError] = useState<string | null>(null);

  // Tabs stay mounted, so the state is re-read whenever the tab gets focus.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void hasAiConsent(userId, accessToken).then((granted) => {
        if (active) setAiConsent(granted);
      });
      return () => {
        active = false;
      };
    }, [accessToken, userId]),
  );

  async function withdrawAiConsent() {
    setAiConsentError(null);
    try {
      await revokeAiConsent(userId);
    } catch {
      setAiConsentError("Bis zum Schließen der App wird nichts mehr an die KI gesendet. Der Widerruf konnte aber nicht dauerhaft gespeichert werden. Bitte melde dich ab: Danach gilt die alte Einwilligung nicht mehr.");
    }
    setAiConsent(false);
  }

  useFocusEffect(
    useCallback(() => {
      void pushReminders.refresh(userId, accessToken);
    }, [accessToken, pushReminders, userId]),
  );

  async function logout() {
    setBusy(true);
    setError(null);
    try {
      await signOut();
    } catch (logoutError) {
      setError(logoutError instanceof Error ? logoutError.message : "Abmeldung fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Konto" subtitle="Anmeldung, Datenschutz und Einstellungen">
      <BrandMark />
      <Card>
        <SectionTitle eyebrow="Angemeldet">Dein Konto</SectionTitle>
        <View style={styles.detailRow}>
          <Text style={styles.label}>E-Mail</Text>
          <Text style={styles.value}>{session?.user.email || "nicht verfügbar"}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.label}>Workspace</Text>
          <Text style={styles.value}>{workspace?.name || "nicht geladen"}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.label}>Rolle</Text>
          <StatusPill tone="accent">{roleLabel(workspace?.role)}</StatusPill>
        </View>
      </Card>

      <Card>
        <View style={mobileStyles.rowBetween}>
          <SectionTitle eyebrow="Kommt später">Erinnerungen</SectionTitle>
          {push.status ? (
            <StatusPill tone={push.status.enabled ? "good" : "neutral"}>
              {push.status.enabled ? "Vorgemerkt" : "Aus"}
            </StatusPill>
          ) : null}
        </View>
        <Text style={mobileStyles.body}>
          FanMind kann dich später auf diesem Handy an fällige Follow-ups erinnern.
        </Text>
        {push.status ? (
          <Text style={mobileStyles.body}>
            Du kannst es schon jetzt dafür vormerken. FanMind speichert dann eine
            verschlüsselte Kennung deines Handys zu deinem Konto.
          </Text>
        ) : null}
        {!push.status && push.unavailable ? (
          <Text style={mobileStyles.body}>
            Ob dieses Handy vorgemerkt ist, lässt sich gerade nicht prüfen.
          </Text>
        ) : null}
        <Text style={mobileStyles.muted}>
          Im Moment werden noch keine Erinnerungen verschickt. Deine Kontakte
          bekommen davon nie eine Nachricht.
        </Text>
        {push.error ? <Text style={mobileStyles.error}>{push.error}</Text> : null}
        {push.status?.enabled ? (
          <SecondaryButton
            disabled={push.busy}
            onPress={() => void pushReminders.disable(userId, accessToken)}
          >
            Erinnerungen ausschalten
          </SecondaryButton>
        ) : push.status ? (
          <PrimaryButton
            busy={push.busy}
            onPress={() => void pushReminders.enable(userId, accessToken)}
          >
            Handy für Erinnerungen vormerken
          </PrimaryButton>
        ) : push.unavailable ? (
          <SecondaryButton
            onPress={() => void pushReminders.refresh(userId, accessToken)}
          >
            Erneut prüfen
          </SecondaryButton>
        ) : null}
      </Card>

      {LOCAL_FOLLOWUP_REMINDERS_ENABLED && userId && workspace ? (
        <FollowupReminderCard key={userId} userId={userId} workspaceId={workspace.id} />
      ) : null}

      <Card>
        <View style={mobileStyles.rowBetween}>
          <SectionTitle eyebrow="KI">KI-Einwilligung / AI consent</SectionTitle>
          <StatusPill tone={aiConsent ? "good" : "neutral"}>
            {aiConsent ? "Erteilt" : "Nicht erteilt"}
          </StatusPill>
        </View>
        <Text style={mobileStyles.muted}>
          Antwortvorschläge senden personenbezogene Daten an OpenAI. Ohne
          Einwilligung wirst du vor der nächsten KI-Nutzung gefragt.
        </Text>
        <Text style={mobileStyles.muted}>
          AI reply suggestions send personal data to OpenAI. Without consent
          you are asked before the next AI use.
        </Text>
        {aiConsentError ? <Text style={mobileStyles.error}>{aiConsentError}</Text> : null}
        {aiConsent ? (
          <SecondaryButton onPress={() => void withdrawAiConsent()}>
            Einwilligung widerrufen / Withdraw
          </SecondaryButton>
        ) : null}
      </Card>

      <Card>
        <SectionTitle eyebrow="Daten auf diesem Handy">Abmelden</SectionTitle>
        <Text style={mobileStyles.muted}>
          Beim Abmelden löscht FanMind deine Anmeldung und die gespeicherte Kontaktübersicht von
          diesem Handy. Die Übersicht ist verschlüsselt und höchstens 24 Stunden alt. Nachrichten,
          Kontaktwissen, KI-Inhalte und Notizen werden nicht auf dem Handy gespeichert.
        </Text>
      </Card>

      <Card style={styles.dangerCard}>
        <SectionTitle eyebrow="Datenschutz">Account und Daten löschen</SectionTitle>
        <Text style={mobileStyles.muted}>
          Leite die vollständige Löschung des FanMind-Logins und der zugehörigen
          nicht aufbewahrungspflichtigen Daten ein. Dieser Prozess ist von einer
          Abo-Kündigung getrennt, zeigt den Bearbeitungsstatus und ist leicht
          auffindbar, ohne Support-E-Mail oder Telefonanruf.
        </Text>
        <SecondaryButton
          onPress={() => void Linking.openURL("https://fanmind.ch/datenschutz")}
        >
          Datenschutzerklärung öffnen
        </SecondaryButton>
        <SecondaryButton onPress={() => router.push("/(app)/account-deletion")}>
          Vollständige Account-Löschung verwalten
        </SecondaryButton>
      </Card>

      {error ? <Text style={mobileStyles.error}>{error}</Text> : null}
      <PrimaryButton busy={busy} onPress={() => void logout()}>
        Abmelden
      </PrimaryButton>
    </Screen>
  );
}

const styles = StyleSheet.create({
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  label: { color: colors.textMuted, fontSize: typography.small },
  value: { flex: 1, color: colors.text, fontSize: typography.small, fontWeight: "800", textAlign: "right" },
  dangerCard: { borderColor: colors.red },
});
