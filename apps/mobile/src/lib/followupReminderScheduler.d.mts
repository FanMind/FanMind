import type {
  PlannedReminder,
  ReminderFollowup,
} from "./followupReminderPolicy.mjs";

export type FollowupReminderResult = { ok: boolean; error: string | null };

export declare function createFollowupReminderScheduler(input: {
  enabled: boolean;
  storage: {
    getItem(key: string): string | null | Promise<string | null>;
    setItem(key: string, value: string): unknown;
    removeItem(key: string): unknown;
  };
  notifications: {
    prepare(): Promise<unknown>;
    hasPermission(): Promise<boolean>;
    requestPermission(): Promise<boolean>;
    listScheduled(): Promise<string[]>;
    schedule(reminder: PlannedReminder): Promise<unknown>;
    cancel(identifier: string): Promise<unknown>;
    listDelivered(): Promise<string[]>;
    dismiss(identifier: string): Promise<unknown>;
  };
  /** Null when the follow-ups could not be loaded completely. */
  loadFollowups(
    workspaceId: string,
    window: { from: string; to: string },
  ): Promise<ReminderFollowup[] | null>;
  now?: () => Date;
  stopTimeoutMs?: number;
}): {
  isOptedIn(userId: string | null | undefined): Promise<boolean>;
  sync(userId: string, workspaceId: string): Promise<void>;
  setOwner(userId: string | null): void;
  enable(userId: string, workspaceId: string): Promise<FollowupReminderResult>;
  disable(userId: string): Promise<FollowupReminderResult>;
  stop(): Promise<void>;
};
