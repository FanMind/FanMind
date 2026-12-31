import * as Linking from "expo-linking";
import { useState } from "react";
import { Modal, Text, View } from "react-native";

import {
  Card,
  PrimaryButton,
  Screen,
  SecondaryButton,
  mobileStyles,
} from "@/components/ui";
import {
  AI_CONSENT_TEXT,
  preferredAiConsentLanguage,
} from "@/lib/aiConsentPolicy.mjs";

const PRIVACY_URL = "https://fanmind.ch/datenschutz";

export function AiConsentDialog({
  visible,
  busy,
  onAccept,
  onDecline,
}: {
  visible: boolean;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const [language, setLanguage] = useState(() =>
    preferredAiConsentLanguage(Intl.DateTimeFormat().resolvedOptions().locale),
  );
  const text = AI_CONSENT_TEXT[language];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onDecline}>
      <Screen
        title={text.title}
        right={
          <SecondaryButton
            onPress={() => setLanguage(language === "de" ? "en" : "de")}
          >
            {text.switchLanguage}
          </SecondaryButton>
        }
      >
        <Card>
          <Text style={mobileStyles.body}>{text.intro}</Text>
          <Text style={mobileStyles.muted}>{text.dataTitle}</Text>
          <View style={mobileStyles.gap}>
            {text.data.map((entry) => (
              <Text key={entry} style={mobileStyles.body}>{`• ${entry}`}</Text>
            ))}
          </View>
          <Text style={mobileStyles.muted}>{text.purpose}</Text>
          <Text style={mobileStyles.muted}>{text.transfer}</Text>
          <Text style={mobileStyles.muted}>{text.thirdParties}</Text>
          <Text style={mobileStyles.muted}>{text.revoke}</Text>
          <Text style={mobileStyles.muted}>{text.controller}</Text>
          <SecondaryButton onPress={() => void Linking.openURL(PRIVACY_URL)}>
            {text.privacy}
          </SecondaryButton>
        </Card>
        <PrimaryButton busy={busy} onPress={onAccept}>
          {text.accept}
        </PrimaryButton>
        <SecondaryButton disabled={busy} onPress={onDecline}>
          {text.decline}
        </SecondaryButton>
      </Screen>
    </Modal>
  );
}
