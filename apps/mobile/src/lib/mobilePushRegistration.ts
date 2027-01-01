import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { getMobileEnvironment } from "@/lib/env";
import { configureNotificationChannel } from "@/lib/pushNotifications";

const environment = getMobileEnvironment();
const AUTO_REGISTRATION_DISABLE_TIMEOUT_MS = 750;
const NATIVE_TOKEN_DELETE_TIMEOUT_MS = 1_000;

export type MobilePushRegistrationStatus = {
  enabled: boolean;
  platform: "android" | "ios" | null;
  expiresAt: string | null;
  deliveryEnabled: false;
};

type PushResponsePayload = {
  ok?: boolean;
  status?: MobilePushRegistrationStatus;
  code?: string;
};

// The server messages are written for operators, so the app maps the codes.
function pushErrorMessage(code: string | undefined): string {
  switch (code) {
    case "unauthenticated":
      return "Bitte melde dich erneut an, um Erinnerungen zu verwalten.";
    case "push_token_conflict":
      return "Dieses Handy ist noch mit einem anderen FanMind-Konto verknüpft.";
    case "workspace_required":
    case "public_demo_not_allowed":
      return "Für Erinnerungen brauchst du einen eigenen FanMind-Zugang.";
    default:
      return "Erinnerungen sind im Moment noch nicht verfügbar. Bitte versuche es später noch einmal.";
  }
}

function headers(accessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/json",
    "Content-Type": "application/json",
    "X-FanMind-Client": "mobile",
  };
}

function projectId() {
  const easProjectId = Constants.easConfig?.projectId?.trim();
  const configProjectId = (
    Constants.expoConfig?.extra as
      | { eas?: { projectId?: unknown } }
      | undefined
  )?.eas?.projectId;
  const value =
    easProjectId ||
    (typeof configProjectId === "string" ? configProjectId.trim() : "");
  return value || null;
}

async function callPushApi(
  accessToken: string,
  body: Record<string, unknown>,
  timeoutMs = 10_000,
): Promise<{
  status: MobilePushRegistrationStatus | null;
  error: string | null;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(
      `${environment.apiUrl}/api/mobile/push-registration`,
      {
        method: "POST",
        headers: headers(accessToken),
        body: JSON.stringify(body),
        signal: controller.signal,
      },
    );
    const payload = (await response.json().catch(() => null)) as
      | PushResponsePayload
      | null;
    if (!response.ok || !payload?.status) {
      return {
        status: null,
        error: pushErrorMessage(payload?.code),
      };
    }
    return { status: payload.status, error: null };
  } catch {
    return {
      status: null,
      error: "FanMind ist gerade nicht erreichbar. Bitte prüfe deine Verbindung.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function settleWithin(
  operation: Promise<unknown>,
  timeoutMs: number,
): Promise<void> {
  await new Promise<void>((resolve) => {
    const timeout = setTimeout(resolve, timeoutMs);
    void operation
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(timeout);
        resolve();
      });
  });
}

async function revokeNativePushRegistration() {
  // Local logout must never be held hostage by a stalled Firebase/provider
  // operation. Disable Expo auto-registration first, then attempt token
  // deletion, with both native operations independently time-bounded.
  await settleWithin(
    Notifications.setAutoServerRegistrationEnabledAsync(false),
    AUTO_REGISTRATION_DISABLE_TIMEOUT_MS,
  );
  await settleWithin(
    Notifications.unregisterForNotificationsAsync(),
    NATIVE_TOKEN_DELETE_TIMEOUT_MS,
  );
}

export function getMobilePushRegistrationStatus(accessToken: string) {
  return callPushApi(accessToken, { action: "status" });
}

export async function enableMobilePushRegistration(accessToken: string) {
  const currentProjectId = projectId();
  if (!currentProjectId) {
    return {
      status: null,
      error:
        "Erinnerungen sind in dieser App-Version noch nicht verfügbar.",
    };
  }
  if (Platform.OS !== "android" && Platform.OS !== "ios") {
    return {
      status: null,
      error: "Erinnerungen gibt es nur in der FanMind-App für Android und iPhone.",
    };
  }

  try {
    await configureNotificationChannel();
  } catch {
    return {
      status: null,
      error:
        "Dieses Handy konnte nicht für Erinnerungen vorbereitet werden. Bitte versuche es später noch einmal.",
    };
  }

  let permissions = await Notifications.getPermissionsAsync().catch(() => null);
  if (!permissions) {
    return {
      status: null,
      error: "Die Benachrichtigungseinstellungen deines Handys konnten nicht gelesen werden.",
    };
  }
  if (permissions.status !== "granted") {
    permissions = await Notifications.requestPermissionsAsync().catch(() => null);
  }
  if (!permissions || permissions.status !== "granted") {
    return {
      status: null,
      error:
        "Benachrichtigungen sind nicht erlaubt. Du kannst sie in den Einstellungen deines Handys jederzeit einschalten.",
    };
  }

  let devicePushToken: Notifications.DevicePushToken;
  try {
    devicePushToken = await Notifications.getDevicePushTokenAsync();
  } catch {
    return {
      status: null,
      error:
        "Dieses Handy konnte nicht für Erinnerungen angemeldet werden. Bitte versuche es später noch einmal.",
    };
  }

  let token: Notifications.ExpoPushToken;
  try {
    token = await Notifications.getExpoPushTokenAsync({
      projectId: currentProjectId,
      devicePushToken,
    });
  } catch {
    await revokeNativePushRegistration();
    return {
      status: null,
      error:
        "Dieses Handy konnte nicht für Erinnerungen angemeldet werden. Bitte versuche es später noch einmal.",
    };
  }

  const result = await callPushApi(accessToken, {
    action: "register",
    token: token.data,
    projectId: currentProjectId,
    platform: Platform.OS,
  });

  // A missing or malformed response is indeterminate: the backend may already
  // have persisted the registration. Keep the consented native token intact
  // and revoke it only through an explicit disable/logout path.
  return result;
}

export async function disableMobilePushRegistration(accessToken: string) {
  const [serverResult] = await Promise.all([
    callPushApi(accessToken, { action: "unregister" }),
    revokeNativePushRegistration(),
  ]);
  return serverResult;
}

export async function bestEffortDisableMobilePushRegistration(
  accessToken: string,
) {
  await Promise.allSettled([
    callPushApi(accessToken, { action: "unregister" }, 1_500),
    revokeNativePushRegistration(),
  ]);
}
