import { createAiConsentStore } from "@/lib/aiConsentStore.mjs";
import { invalidateSecureItem, secureSessionStorage } from "@/lib/secureStorage";

// Stored per account in SecureStore; the logout purge removes it as well.
const store = createAiConsentStore({
  getItem: secureSessionStorage.getItem,
  setItem: secureSessionStorage.setItem,
  removeItem: secureSessionStorage.removeItem,
  invalidateItem: invalidateSecureItem,
});

export const hasAiConsent = store.has;
export const grantAiConsent = store.grant;
export const revokeAiConsent = store.revoke;
