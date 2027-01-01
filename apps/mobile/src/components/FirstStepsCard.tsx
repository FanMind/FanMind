import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Card, PrimaryButton, SectionTitle, mobileStyles } from "@/components/ui";
import { colors, spacing, typography } from "@/theme/tokens";

const STEPS = [
  {
    title: "Kontakt anlegen",
    text: "Ein Name reicht. Zum Ausprobieren bitte einen erfundenen Namen nehmen.",
  },
  {
    title: "Nachricht einfügen",
    text: "Öffne den Kontakt und schreib unter „Neue Nachricht“, was er dir geschrieben haben könnte.",
  },
  {
    title: "Antwort aussuchen",
    text: "Tippe auf „Drei Antworten vorbereiten“ und kopiere, was dir gefällt. FanMind verschickt nichts von selbst.",
  },
];

/** Start help for a new workspace; `contactId` is null until a contact exists. */
export function FirstStepsCard({ contactId }: { contactId: string | null }) {
  return (
    <Card>
      <SectionTitle eyebrow="Erste Schritte">So funktioniert FanMind</SectionTitle>
      {STEPS.map((step, index) => {
        const done = index === 0 && contactId !== null;
        return (
          <View
            accessible
            accessibilityLabel={`Schritt ${index + 1}: ${step.title}${done ? ", erledigt" : `. ${step.text}`}`}
            key={step.title}
            style={styles.step}
          >
            <Text style={styles.number}>{done ? "✓" : index + 1}</Text>
            <View style={styles.text}>
              <Text style={styles.title}>{step.title}</Text>
              {done ? null : <Text style={mobileStyles.muted}>{step.text}</Text>}
            </View>
          </View>
        );
      })}
      <PrimaryButton
        onPress={() =>
          router.push(contactId ? `/(app)/contacts/${contactId}` : "/(app)/contacts/new")
        }
      >
        {contactId ? "Kontakt öffnen" : "Ersten Kontakt anlegen"}
      </PrimaryButton>
    </Card>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: "row", gap: spacing.md },
  number: {
    width: 24,
    color: colors.cyan,
    fontSize: typography.body,
    fontWeight: "900",
  },
  text: { flex: 1, gap: spacing.xs },
  title: { color: colors.text, fontSize: typography.body, fontWeight: "900" },
});
