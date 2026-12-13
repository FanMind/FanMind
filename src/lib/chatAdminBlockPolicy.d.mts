export class ChatAdminBlockError extends Error { code: string; constructor(code: string); }
export const CHAT_ADMIN_FAN_BLOCK_STATES: Readonly<string[]>;
export type ChatAdminFanBlockEvaluation = Readonly<{ status: string; restricted: boolean; canGenerateSuggestions: boolean; canPersist: boolean; canWrite: boolean; canProcessInbound: boolean; decision: string; reason: string }>;
export function normalizeChatAdminFanBlockState(input: unknown): string;
export function evaluateChatAdminFanBlock(input: unknown): ChatAdminFanBlockEvaluation;
export function assertChatAdminFanCanGenerateSuggestions(input: unknown): ChatAdminFanBlockEvaluation;
export function assertChatAdminFanCanPersist(input: unknown): ChatAdminFanBlockEvaluation;
export function assertChatAdminFanCanWrite(input: unknown): ChatAdminFanBlockEvaluation;
export function filterChatAdminSuggestionsForFan(input: unknown, suggestions: unknown[]): Readonly<string[]>;
export function guardChatAdminFanPersistence<T>(input: unknown, record: T): T;
