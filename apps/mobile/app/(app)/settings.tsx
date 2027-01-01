import { useCallback, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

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
  type MobilePushRegistrationStatus,
} from "@/lib/mobilePushRegistration";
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
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushStatus, setPushStatus] =
    useState<MobilePushRegistrationStatus | null>(null);
  const [pushUnavailable, setPushUnavailable] = useState(false);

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

  const loadPushStatus = useCallback(async () => {
    const accessToken = session?.access_token;
    if (!accessToken) return;
    setPushError(null);
    const result = await getMobilePushRegistrationStatus(accessToken);
    // Opening the tab is not a push request, so a failed check stays quiet.
    if (result.status) setPushStatus(result.status);
    setPushUnavailable(!result.status);
  }, [session?.access_token]);

  useFocusEffect(
    useCallback(() => {
      void loadPushStatus();
    }, [loadPushStatus]),
  );

  async function enablePush() {
    const accessToken = session?.access_token;
    if (!accessToken) {
      setPushError("Bitte melde dich erneut an.");
      return;
    }
    setPushBusy(true);
    setPushError(null);
    const result = await enableMobilePushRegistration(accessToken);
    if (result.status) setPushStatus(result.status);
    else setPushError(result.error);
    setPushBusy(false);
  }

  async function disablePush() {
    const accessToken = session?.access_token;
    if (!accessToken) {
      setPushError("Bitte melde dich erneut an.");
      return;
    }
    setPushBusy(true);
    setPushError(null);
    const result = await disableMobilePushRegistration(accessToken);
    if (result.status) setPushStatus(result.status);
    else setPushError(result.error);
    setPushBusy(false);
  }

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
          {pushStatus ? (
            <StatusPill tone={pushStatus.enabled ? "good" : "neutral"}>
              {pushStatus.enabled ? "Vorgemerkt" : "Aus"}
            </StatusPill>
          ) : null}
        </View>
        <Text style={mobileStyles.body}>
          FanMind kann dich später auf diesem Handy an fällige Follow-ups erinnern.
        </Text>
        {pushStatus ? (
          <Text style={mobileStyles.body}>
            Du kannst es schon jetzt dafür vormerken. FanMind speichert dann eine
            verschlüsselte Kennung deines Handys zu deinem Konto.
          </Text>
        ) : null}
        {!pushStatus && pushUnavailable ? (
          <Text style={mobileStyles.body}>
            Das Vormerken ist gerade nicht verfügbar.
          </Text>
        ) : null}
        <Text style={mobileStyles.muted}>
          Im Moment werden noch keine Erinnerungen verschickt. Deine Kontakte
          bekommen davon nie eine Nachricht.
        </Text>
        {pushError ? <Text style={mobileStyles.error}>{pushError}</Text> : null}
        {pushStatus?.enabled ? (
          <SecondaryButton
            disabled={pushBusy}
            onPress={() => void disablePush()}
          >
            Erinnerungen ausschalten
          </SecondaryButton>
        ) : pushStatus ? (
          <PrimaryButton
            busy={pushBusy}
            onPress={() => void enablePush()}
          >
            Handy für Erinnerungen vormerken
          </PrimaryButton>
        ) : null}
      </Card>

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
