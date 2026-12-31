import {
  aiConsentStorageKey,
  createAiConsentRecord,
  isValidAiConsentRecord,
} from "@/lib/aiConsentPolicy.mjs";
import { secureSessionStorage } from "@/lib/secureStorage";

// Stored per account in SecureStore; the logout purge removes it as well.
export async function hasAiConsent(userId: string | undefined): Promise<boolean> {
  const key = aiConsentStorageKey(userId);
  if (!key) return false;
  try {
    return isValidAiConsentRecord(await secureSessionStorage.getItem(key));
  } catch {
    return false;
  }
}

export async function grantAiConsent(userId: string | undefined): Promise<void> {
  const key = aiConsentStorageKey(userId);
  if (!key) throw new Error("ai_consent_user_missing");
  await secureSessionStorage.setItem(key, createAiConsentRecord());
}

export async function revokeAiConsent(userId: string | undefined): Promise<void> {
  const key = aiConsentStorageKey(userId);
  if (!key) throw new Error("ai_consent_user_missing");
  await secureSessionStorage.removeItem(key);
}
