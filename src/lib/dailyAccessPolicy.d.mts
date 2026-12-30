export function parseDailyTestEmails(value: unknown): string[];
export function isDailyAccessAllowed(input?: {
  user?: { email?: string; email_confirmed_at?: string | null } | null;
  isPlatformAdmin?: boolean;
  allowedEmails?: string;
}): boolean;
