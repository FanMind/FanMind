export class ChatAdminAiProviderError extends Error { code: string; status?: number; sample?: string; }
export function resolveChatAdminAiProviders(env?: Record<string, string | undefined>): Array<{
  id: string; model: string; url: string; apiKey: string;
}>;
export function generateChatAdminAiReplies(options: {
  env?: Record<string, string | undefined>;
  instructions: string;
  userContent: string;
  feedback?: string | null;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<{ text: string; usage?: { input_tokens: number; output_tokens: number }; provider: string; model: string }>;
