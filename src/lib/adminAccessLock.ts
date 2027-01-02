import { freeAccessMonthlyAiCents } from "@/lib/freeAccessCodePolicy.mjs";
import { readBoundedFormDataRequest } from "@/lib/httpMutationPolicy.mjs";

/** The form field that carries the access an admin saw when the page was loaded. */
export const SEEN_ACCESS_FIELD = "seen_access";
export const ACCESS_CHANGED = "access_changed";

type Access = { billing_status: string | null; billing_suspended_at: string | null; test_access_flags?: object | null };

export function isAccessLocked(workspace: Access | null | undefined): boolean {
  return workspace?.billing_status === "manual_suspended" || workspace?.billing_status === "suspended" || Boolean(workspace?.billing_suspended_at);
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

export async function readSeenAccess(request: Request): Promise<string | null> {
  const body = await readBoundedFormDataRequest(request, 2_000);
  const value = body.ok ? body.value?.get(SEEN_ACCESS_FIELD) : null;
  return typeof value === "string" ? value : null;
}
