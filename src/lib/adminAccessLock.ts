import { readBoundedFormDataRequest } from "@/lib/httpMutationPolicy.mjs";

/** The form field that carries the lock an admin saw when the page was loaded. */
export const SEEN_LOCK_FIELD = "seen_lock";
export const ACCESS_LOCK_CHANGED = "access_lock_changed";

/** Names the current lock of a Workspace; empty without one. Every new lock gets another name. */
export function accessLock(workspace: { billing_status: string | null; billing_suspended_at: string | null } | null | undefined): string {
  return workspace?.billing_status === "manual_suspended" || workspace?.billing_status === "suspended" ? workspace.billing_suspended_at ?? "locked" : "";
}

/** A missing or unreadable field means that no lock was seen, so it never lifts one. */
export async function readSeenLock(request: Request): Promise<string> {
  const body = await readBoundedFormDataRequest(request, 2_000);
  const value = body.ok ? body.value?.get(SEEN_LOCK_FIELD) : null;
  return typeof value === "string" ? value : "";
}
