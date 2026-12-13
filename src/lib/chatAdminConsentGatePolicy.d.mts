export class ChatAdminConsentGateError extends Error { code: string; constructor(code: string); }
export type ChatAdminGateResult = Readonly<{ allowed: boolean; blockers: Readonly<string[]>; decision: string }>;
export function evaluateChatAdminModelGate(character: { consent_status?: string; age_verification_status?: string }): ChatAdminGateResult;
export function assertChatAdminModelGate<T>(character: T): T;
export function evaluateChatAdminCustomerExplicitGate(fan: { age_verification_status?: string }): ChatAdminGateResult;
export function assertChatAdminCustomerExplicitAllowed<T>(fan: T): T;
