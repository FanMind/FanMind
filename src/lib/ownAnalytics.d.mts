import type { PlatformValue } from "@/lib/contactPlatform";

export type AnalyticsContact = {
  id: string;
  display_name: string;
  handle: string | null;
  source_platform: string | null;
  status: string | null;
  internal_notes: string | null;
  created_at: string | null;
};
export type AnalyticsMessage = {
  id: string;
  contact_id: string;
  direction: string;
  message_type: string | null;
  source_platform: string | null;
  source_type: string | null;
  created_at: string | null;
};
export type AnalyticsSums = {
  received: number;
  comments: number;
  replies: number;
  newFans: number;
  writers: number;
};
export type OwnAnalytics = {
  current: AnalyticsSums;
  previous: AnalyticsSums;
  /** Calendar days as UTC midnight. */
  buckets: Array<{ from: Date; to: Date; received: number }>;
  channels: Array<AnalyticsSums & { channel: PlatformValue | "website" }>;
};
export const ANALYTICS_PERIODS: number[];
export function analyticsPeriod(value: unknown): number;
export function dayNumber(value: string | Date): number;
export function analyticsSince(now: Date, days: number): string;
export function buildOwnAnalytics(input: {
  contacts: AnalyticsContact[];
  messages: AnalyticsMessage[];
  days: number;
  now: Date;
  groupKey: (contact: AnalyticsContact) => string;
  normalizePlatform: (value: string | null | undefined) => PlatformValue;
}): OwnAnalytics;
