import {
  aiConsentSessionId,
  aiConsentStorageKey,
  createAiConsentRecord,
  isValidAiConsentRecord,
} from "./aiConsentPolicy.mjs";

// Consent is bound to one account and one login session. A new login therefore
// always asks again, even if the logout purge could not delete the old record.
export function createAiConsentStore(storage) {
  // Accounts whose consent must not be used while the app runs, whatever the
  // storage still contains. Only a completed new grant lifts the block.
  const blocked = new Set();

  return Object.freeze({
    async has(userId, accessToken) {
      const key = aiConsentStorageKey(userId);
      const sessionId = aiConsentSessionId(accessToken);
      if (!key || !sessionId || blocked.has(key)) return false;
      try {
        const raw = await storage.getItem(key);
        return !blocked.has(key) && isValidAiConsentRecord(raw, sessionId);
      } catch {
        return false;
      }
    },

    async grant(userId, accessToken) {
      const key = aiConsentStorageKey(userId);
      const sessionId = aiConsentSessionId(accessToken);
      if (!key || !sessionId) throw new Error("ai_consent_session_missing");
      blocked.add(key);
      try {
        await storage.setItem(key, createAiConsentRecord(sessionId));
      } catch (error) {
        // The record may have been written before the failure. The user is told
        // that nothing was saved, so it must not count after a restart either.
        try {
          await storage.invalidateItem(key);
        } catch {
          // The block above still holds while the app runs.
        }
        throw error;
      }
      blocked.delete(key);
    },

    async revoke(userId) {
      const key = aiConsentStorageKey(userId);
      if (!key) throw new Error("ai_consent_session_missing");
      blocked.add(key);
      try {
        await storage.removeItem(key);
      } catch {
        // Deleting failed: void the record in place so it stays invalid after a
        // restart. If that fails too, the caller must tell the user.
        await storage.invalidateItem(key);
      }
    },
  });
}
