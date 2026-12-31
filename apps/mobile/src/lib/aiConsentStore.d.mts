export type AiConsentStorage = {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
  removeItem(key: string): Promise<void> | void;
  invalidateItem(key: string): Promise<void> | void;
};

export type AiConsentStore = {
  has(userId: string | undefined, accessToken: string | undefined): Promise<boolean>;
  grant(userId: string | undefined, accessToken: string | undefined): Promise<void>;
  revoke(userId: string | undefined): Promise<void>;
};

export function createAiConsentStore(storage: AiConsentStorage): AiConsentStore;
