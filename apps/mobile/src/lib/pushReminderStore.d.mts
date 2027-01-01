import type { MobilePushRegistrationStatus } from "./mobilePushRegistration";

export type PushReminderState = Readonly<{
  status: MobilePushRegistrationStatus | null;
  unavailable: boolean;
  busy: boolean;
  error: string | null;
}>;

type PushReminderCall = (accessToken: string) => Promise<{
  status: MobilePushRegistrationStatus | null;
  error: string | null;
}>;

type PushReminderAction = (
  userId: string | undefined,
  accessToken: string | undefined,
) => Promise<void>;

export function createPushReminderStore(options: {
  load: PushReminderCall;
  enable: PushReminderCall;
  disable: PushReminderCall;
  onChange(state: PushReminderState): void;
}): {
  refresh: PushReminderAction;
  enable: PushReminderAction;
  disable: PushReminderAction;
};

export const EMPTY_PUSH_REMINDER_STATE: PushReminderState;
