import { createAiConsentStore } from "@/lib/aiConsentStore.mjs";
import { secureSessionStorage } from "@/lib/secureStorage";

// Stored per account in SecureStore; the logout purge removes it as well.
const store = createAiConsentStore(secureSessionStorage);

export const hasAiConsent = store.has;
export const grantAiConsent = store.grant;
export const revokeAiConsent = store.revoke;
