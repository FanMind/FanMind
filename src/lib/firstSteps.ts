/** The three steps that show a new owner what FanMind does, based on saved data only. */
import { allowsManualMessages } from "@/lib/manualEntry.mjs";

export type FirstStepKey = "fan" | "message" | "reply";

export type FirstStep = {
  key: FirstStepKey;
  done: boolean;
  /** Null while an earlier step is missing. */
  href: string | null;
  /** Messages can only be added to fans without a channel, and none exists yet. */
  needsManualFan?: boolean;
};

export type FirstStepContact = { id: string; source_platform: string | null };

export type FirstStepSignals = {
  /** Fan of the newest incoming message, null without any message. */
  messageContactId: string | null;
  hasMessage: boolean;
  hasReply: boolean;
};

/** With more fans than this the workspace is in use and needs no introduction. */
export const FIRST_STEPS_MAX_CONTACTS = 5;

export const NO_FIRST_STEP_SIGNALS: FirstStepSignals = {
  messageContactId: null,
  hasMessage: false,
  hasReply: false,
};

export function getFirstSteps(
  contacts: readonly FirstStepContact[],
  signals: FirstStepSignals,
): FirstStep[] {
  const firstContact = contacts[0]?.id ?? null;
  // The fan of the newest message may be archived; then any listed fan will do.
  const replyContact =
    contacts.find((contact) => contact.id === signals.messageContactId)?.id ??
    firstContact;
  const manualContact = contacts.find((contact) =>
    allowsManualMessages(contact, []),
  );
  const needsManualFan =
    firstContact !== null && !manualContact && !signals.hasMessage;
  const fanHref = (id: string | null) => (id ? `/fans/${id}` : null);

  return [
    { key: "fan", done: firstContact !== null, href: "/fans#new-fan-modal" },
    {
      key: "message",
      done: signals.hasMessage,
      href: needsManualFan
        ? "/fans#new-fan-modal"
        : fanHref(manualContact?.id ?? null),
      needsManualFan,
    },
    {
      key: "reply",
      done: signals.hasReply,
      href: signals.hasMessage ? fanHref(replyContact) : null,
    },
  ];
}

export function mayShowFirstSteps(
  role: string | null | undefined,
  contactCount: number,
): boolean {
  return (
    role?.trim().toLowerCase() === "owner" &&
    contactCount <= FIRST_STEPS_MAX_CONTACTS
  );
}
