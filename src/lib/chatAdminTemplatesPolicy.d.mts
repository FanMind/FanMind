export class ChatAdminTemplateError extends Error { code: string; constructor(code: string); }
export const CHAT_ADMIN_TEMPLATE_CURRENCIES: Readonly<string[]>;
export const CHAT_ADMIN_TEMPLATE_PLACEHOLDERS: Readonly<string[]>;
export type ChatAdminTemplate = Readonly<{ id: string; label: string; body: string; requiredPlaceholders: Readonly<string[]>; optionalPlaceholders: Readonly<string[]> }>;
export const CHAT_ADMIN_TEMPLATES: ReadonlyArray<ChatAdminTemplate>;
export function listChatAdminTemplates(): ReadonlyArray<ChatAdminTemplate>;
export function getChatAdminTemplate(templateId: string): ChatAdminTemplate;
export function extractChatAdminTemplatePlaceholders(body: string): string[];
export function validateChatAdminTemplateBody(body: string): Readonly<{ valid: true; placeholders: string[] }>;
export function renderChatAdminTemplate(templateId: string, values?: Record<string, unknown>): string;
