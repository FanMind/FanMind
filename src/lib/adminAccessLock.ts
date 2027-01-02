import { isCapacityCheckoutWorkspace } from "@/lib/capacityBillingTarget.mjs";
import { freeAccessMonthlyAiCents } from "@/lib/freeAccessCodePolicy.mjs";
import { readBoundedFormDataRequest } from "@/lib/httpMutationPolicy.mjs";

/** The form field that carries the access an admin saw when the page was loaded. */
export const SEEN_ACCESS_FIELD = "seen_access";
export const ACCESS_CHANGED = "access_changed";

type Access = { billing_status: string | null; billing_suspended_at: string | null; test_access_flags?: object | null };

export function isAccessLocked(workspace: Access | null | undefined): boolean {
  return workspace?.billing_status === "manual_suspended" || workspace?.billing_status === "suspended" || Boolean(workspace?.billing_suspended_at);
}

type Lockable = Access & {
  billing_suspended_reason?: string | null;
  billing_manual_override?: boolean | null;
  stripe_subscription_id?: string | null;
  stripe_checkout_session_id?: string | null;
};
type AccessBefore = Pick<Lockable, "billing_status" | "billing_suspended_at" | "billing_suspended_reason" | "billing_manual_override">;

/** A lock whose access before is unknown, such as every lock set before 2027-01-02. */
export const MANUAL_LOCK_REASON = "admin_manual";
const REMEMBERED = `${MANUAL_LOCK_REASON}:`;
const RESTORABLE = ["demo_free", "pending_payment_setup", "pending_sepa_mandate", "active", "past_due", "payment_failed", "suspended", "cancelled", "expired"];

const remember = (before: AccessBefore) => REMEMBERED + JSON.stringify([
  before.billing_status ?? null, before.billing_suspended_at ?? null, before.billing_suspended_reason ?? null, before.billing_manual_override === true,
]);

/** The reason of a lock set by hand carries the access before it. Locking again keeps the first one. */
export function manualLockReason(workspace: Lockable): string {
  return workspace.billing_status === "manual_suspended" ? workspace.billing_suspended_reason || MANUAL_LOCK_REASON : remember(workspace as AccessBefore);
}

/** The access before a lock set by hand, or null when it is unknown. */
export function accessBeforeLock(workspace: Lockable | null | undefined): AccessBefore | null {
  const reason = workspace?.billing_status === "manual_suspended" ? workspace.billing_suspended_reason : null;
  if (!reason?.startsWith(REMEMBERED)) return null;
  try {
    const [status, at, why, override, ...rest] = JSON.parse(reason.slice(REMEMBERED.length));
    const text = (value: unknown) => value === null || typeof value === "string";
    if (rest.length || (status !== null && !RESTORABLE.includes(status)) || !text(at) || !text(why) || typeof override !== "boolean") return null;
    return { billing_status: status, billing_suspended_at: at, billing_suspended_reason: why, billing_manual_override: override };
  } catch { return null; }
}

export const PURCHASE_LOCKED = "purchase_locked";

/**
 * A purchase at Stripe is not settled, directly or underneath a lock set by hand. Only the two
 * actions of the payment alert may end this, otherwise the customer could not buy again.
 */
export function isPurchaseLocked(workspace: Lockable | null | undefined): boolean {
  if (!workspace || !isAccessLocked(workspace)) return false;
  const before = accessBeforeLock(workspace);
  return Boolean((before ? before.billing_suspended_reason : workspace.billing_suspended_reason)?.startsWith("stripe_"));
}

/** What changes during a lock also has to hold after it. Nothing to save when the access before is unknown. */
export function changeAccessBeforeLock(workspace: Lockable, change: Partial<AccessBefore>): { billing_suspended_reason?: string } {
  const before = isPurchaseLocked(workspace) ? null : accessBeforeLock(workspace);
  return before ? { billing_suspended_reason: remember({ ...before, ...change }) } : {};
}

/** Stripe may have reported something about this Workspace that a lock discarded. */
export function hasStripePurchase(workspace: Lockable): boolean {
  return Boolean(workspace.stripe_subscription_id || workspace.stripe_checkout_session_id) || isCapacityCheckoutWorkspace(workspace.test_access_flags as Record<string, unknown> | null | undefined);
}

export type UnlockChoice = { value: string; label: string; access: AccessBefore };

/**
 * What unlocking restores. `known` is used without asking. Otherwise the admin picks one of `choices`:
 * the access before is unknown, or Stripe may have reported something that the lock discarded.
 */
export function unlockOptions(workspace: Lockable, statusLabel: (status: string | null) => string): { known: AccessBefore | null; choices: UnlockChoice[] } {
  const before = accessBeforeLock(workspace);
  // An open purchase comes back as it was; without a lock on top there is nothing to unlock here.
  if (isPurchaseLocked(workspace)) return { known: before, choices: [] };
  if (before && !hasStripePurchase(workspace)) return { known: before, choices: [] };
  const to = (billing_status: string, billing_manual_override = false): AccessBefore => ({ billing_status, billing_suspended_at: null, billing_suspended_reason: null, billing_manual_override });
  const internal = (workspace.test_access_flags as Record<string, unknown> | null | undefined)?.internal === true;
  return { known: null, choices: [
    ...(before ? [{ value: "before", label: `Wie vor der Sperre: ${statusLabel(before.billing_status)}`, access: before }] : []),
    ...(internal ? [{ value: "internal", label: "Kostenloser interner Testzugang", access: to("demo_free", true) }] : []),
    { value: "active", label: "Voller Zugang, Zahlung ist in Ordnung", access: to("active") },
    { value: "unpaid", label: "Kein Zugang, muss noch bezahlen", access: to("pending_payment_setup") },
    { value: "cancelled", label: "Kein Zugang, hat gekündigt", access: to("cancelled") },
  ] };
}

/** Everything an admin decides about the access of a Workspace; empty without a Workspace. */
export function accessState(workspace: Access | null | undefined): string {
  if (!workspace) return "";
  const flags = (workspace.test_access_flags ?? {}) as Record<string, unknown>;
  const expiry = flags.temporary_processing_access_expires_at;
  return JSON.stringify([
    workspace.billing_status,
    workspace.billing_suspended_at,
    flags.no_expiry === true,
    flags.temporary_processing_access === true ? Date.parse(String(expiry)) || String(expiry) : null,
    freeAccessMonthlyAiCents(flags),
    flags.internal === true,
    flags.admin_crm_access === true,
    flags.billing_disabled === true,
  ]);
}

/**
 * `null` comes from a page without the field: it still works, but saw no lock and so never lifts one.
 */
export function accessUnchanged(workspace: Access | null | undefined, seen: string | null): boolean {
  return seen === null ? !isAccessLocked(workspace) : accessState(workspace) === seen;
}

/** Saving these values again, as after a double click, would not change the access any more. */
export function accessReached(workspace: Access, values: Record<string, unknown>): boolean {
  return accessState({ ...workspace, ...values }) === accessState(workspace);
}

/** The form field with the choice of an admin who unlocks. */
export const UNLOCK_CHOICE_FIELD = "access_after";

export async function readAccessForm(request: Request): Promise<{ seen: string | null; choice: string | null }> {
  const body = await readBoundedFormDataRequest(request, 2_000);
  const text = (name: string) => {
    const value = body.ok ? body.value?.get(name) : null;
    return typeof value === "string" ? value : null;
  };
  return { seen: text(SEEN_ACCESS_FIELD), choice: text(UNLOCK_CHOICE_FIELD) };
}

export async function readSeenAccess(request: Request): Promise<string | null> {
  return (await readAccessForm(request)).seen;
}
