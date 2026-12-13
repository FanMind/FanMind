export class ChatAdminChannelRulesError extends Error { code: string; constructor(code: string); }
export const CHAT_ADMIN_CHANNELS: Readonly<string[]>;
export const CHAT_ADMIN_CONTENT_CATEGORIES: Readonly<string[]>;
export function normalizeChatAdminChannel(value: string): string;
export function normalizeChatAdminContentCategory(value: string): string;
export function getChatAdminChannelRules(channelInput: string): Readonly<{ channel: string; allowed: Readonly<string[]>; blocked: Readonly<string[]> }>;
export type ChatAdminChannelEvaluation = Readonly<{ allowed: boolean; channel: string; category: string; decision: string; reason: string }>;
export function evaluateChatAdminChannelContent(channelOrInput: string | { channel: string; category: string }, categoryInput?: string): ChatAdminChannelEvaluation;
export function isChatAdminChannelContentAllowed(channelOrInput: string | { channel: string; category: string }, categoryInput?: string): boolean;
export function assertChatAdminChannelContentAllowed(channelOrInput: string | { channel: string; category: string }, categoryInput?: string): ChatAdminChannelEvaluation;
