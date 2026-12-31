export type AiConsentLanguage = "de" | "en";

export type AiConsentText = {
  readonly title: string;
  readonly intro: string;
  readonly dataTitle: string;
  readonly data: readonly string[];
  readonly purpose: string;
  readonly transfer: string;
  readonly thirdParties: string;
  readonly revoke: string;
  readonly controller: string;
  readonly privacy: string;
  readonly accept: string;
  readonly decline: string;
  readonly switchLanguage: string;
};

export const AI_CONSENT_VERSION: number;
export const AI_CONSENT_TEXT: Readonly<Record<AiConsentLanguage, AiConsentText>>;
export function aiConsentStorageKey(userId: unknown): string | null;
export function aiConsentSessionId(accessToken: unknown): string | null;
export function createAiConsentRevocation(): string;
export function createAiConsentRecord(sessionId: string, now?: Date): string;
export function isValidAiConsentRecord(raw: unknown, sessionId: unknown): boolean;
export function preferredAiConsentLanguage(locale: unknown): AiConsentLanguage;
