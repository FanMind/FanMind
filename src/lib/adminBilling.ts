import {
  createStripeCheckoutSession,
  expireStripeCheckoutSession,
  getStripeConfigStatus,
  resolveCheckoutPlan,
} from "@/lib/stripeBilling";
import {
  isAdminCrmAccessWorkspace,
  resolveAdminCrmAccessTransition,
} from "@/lib/adminCrmAccessPolicy.mjs";
import { accessSnapshot, recordAccessLock } from "@/lib/operations";
import { ACCESS_CHANGED, MANUAL_LOCK_REASON, PURCHASE_LOCKED, isPurchaseLocked, accessReached, accessState, accessUnchanged, changeAccessBeforeLock, isAccessLocked, manualLockReason, unlockOptions } from "@/lib/adminAccessLock";
import { isInternalDailyTestBillingRuntimeReady, isInternalDailyTestStripeReady } from "@/lib/internalDailyTestReadinessPolicy.mjs";
import { STRIPE_BILLING_WRITE_FREEZE_CODE } from "@/lib/stripeBillingWriteFreeze.mjs";
import { getStripeClient } from "@/lib/stripeClient";
import { getSupabaseAuthUrl, getSupabaseHeaders, getSupabaseRestUrl } from "@/lib/supabase/config";
import type { SupabaseServerUser } from "@/lib/supabase/server";
import { getPublicDailyTestPlanEnabled } from "@/lib/runtimeProductSettings";

export const INTERNAL_TEST_ACCESS_NOTE = "Interner Testzugang";
export const INTERNAL_DAILY_TEST_OPTION = "internal_daily_test";
export const INTERNAL_DAILY_TEST_NOTE = "Internes Live-Testabo · 1 €/Tag";

export type AdminBillingWorkspace = {
  id: string; name: string; created_at: string | null; owner_user_id: string | null; plan_id: string | null; commercial_option: string | null;
  setup_fee_cents: number | null; monthly_fee_cents: number | null; commitment_months: number | null;
  billing_status: string | null; billing_suspended_at: string | null; billing_suspended_reason: string | null; billing_manual_override: boolean | null;
  billing_last_payment_failed_at: string | null; billing_last_payment_at: string | null; billing_retry_count: number | null; billing_next_retry_at: string | null; billing_grace_until: string | null; billing_admin_note: string | null; billing_updated_at: string | null; billing_updated_by_user_id: string | null;
  test_access_flags: InternalTestAccessFlags | null;
  workspace_access_mode: string | null; subscription_effective_end_at: string | null;
  billing_provider: string | null; payment_collection_method: string | null;
  stripe_customer_id: string | null; stripe_subscription_id: string | null; stripe_checkout_session_id: string | null; stripe_payment_intent_id: string | null; stripe_mandate_id: string | null;
  last_invoice_id: string | null; last_invoice_status: string | null; last_invoice_amount_due_cents: number | null; last_invoice_amount_paid_cents: number | null; last_invoice_hosted_url: string | null; last_invoice_pdf_url: string | null;
};

const ADMIN_BILLING_COLUMNS = "id,name,created_at,owner_user_id,plan_id,commercial_option,setup_fee_cents,monthly_fee_cents,commitment_months,billing_status,billing_provider,payment_collection_method,billing_suspended_at,billing_suspended_reason,billing_manual_override,billing_last_payment_failed_at,billing_last_payment_at,billing_retry_count,billing_next_retry_at,billing_grace_until,billing_admin_note,billing_updated_at,billing_updated_by_user_id,stripe_customer_id,stripe_subscription_id,stripe_checkout_session_id,stripe_payment_intent_id,stripe_mandate_id,last_invoice_id,last_invoice_status,last_invoice_amount_due_cents,last_invoice_amount_paid_cents,last_invoice_hosted_url,last_invoice_pdf_url,test_access_flags,workspace_access_mode,subscription_effective_end_at";

function serviceKey() { return process.env.SUPABASE_SERVICE_ROLE_KEY; }
function validUuid(id: string) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id); }

const AUTH_USERS_PAGE_SIZE = 50;

type SupabaseAdminAuthUser = {
  id?: unknown;
  email?: unknown;
  created_at?: unknown;
  confirmed_at?: unknown;
  email_confirmed_at?: unknown;
  last_sign_in_at?: unknown;
  user_metadata?: unknown;
};

export type AdminRegisteredUser = {
  id: string;
  email: string | null;
  display_name: string | null;
  created_at: string | null;
  email_confirmed_at: string | null;
  last_sign_in_at: string | null;
};

function cleanString(value: unknown, maxLength = 320): string | null {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, maxLength)
    : null;
}

function authUserDisplayName(user: SupabaseAdminAuthUser): string | null {
  const metadata = user.user_metadata && typeof user.user_metadata === "object" && !Array.isArray(user.user_metadata)
    ? user.user_metadata as Record<string, unknown>
    : {};
  return cleanString(metadata.display_name, 160) ?? cleanString(metadata.full_name, 160) ?? cleanString(metadata.organization, 160);
}

function sanitizeAdminRegisteredUser(user: SupabaseAdminAuthUser): AdminRegisteredUser | null {
  const id = cleanString(user.id, 64);
  if (!id || !validUuid(id)) return null;
  return {
    id,
    email: cleanString(user.email),
    display_name: authUserDisplayName(user),
    created_at: cleanString(user.created_at, 64),
    email_confirmed_at: cleanString(user.email_confirmed_at, 64) ?? cleanString(user.confirmed_at, 64),
    last_sign_in_at: cleanString(user.last_sign_in_at, 64),
  };
}

export async function listAdminRegisteredUsers(page = 1): Promise<{ users: AdminRegisteredUser[]; page: number; hasNext: boolean; total: number | null; error: string | null }> {
  const key = serviceKey();
  const safePage = Number.isSafeInteger(page) && page > 0 ? page : 1;
  if (!key) return { users: [], page: safePage, hasNext: false, total: null, error: "Supabase Service Role ist nicht konfiguriert." };
  try {
    const response = await fetch(
      getSupabaseAuthUrl(`/admin/users?page=${safePage}&per_page=${AUTH_USERS_PAGE_SIZE}`),
      { headers: getSupabaseHeaders(key), cache: "no-store" },
    );
    if (!response.ok) return { users: [], page: safePage, hasNext: false, total: null, error: `Registrierte Nutzer konnten nicht geladen werden (${response.status}).` };
    const payload = await response.json() as { users?: SupabaseAdminAuthUser[]; total?: unknown };
    const pageUsers = Array.isArray(payload.users) ? payload.users : [];
    const users = pageUsers.map(sanitizeAdminRegisteredUser).filter((user): user is AdminRegisteredUser => Boolean(user));
    const headerTotal = Number.parseInt(response.headers.get("x-total-count") ?? "", 10);
    const payloadTotal = typeof payload.total === "number" && Number.isSafeInteger(payload.total) && payload.total >= 0 ? payload.total : null;
    const total = Number.isSafeInteger(headerTotal) && headerTotal >= 0 ? headerTotal : payloadTotal;
    return {
      users,
      page: safePage,
      hasNext: total === null ? pageUsers.length === AUTH_USERS_PAGE_SIZE : safePage * AUTH_USERS_PAGE_SIZE < total,
      total,
      error: null,
    };
  } catch {
    return { users: [], page: safePage, hasNext: false, total: null, error: "Registrierte Nutzer konnten nicht geladen werden." };
  }
}

const AUTH_USERS_MAX_PAGES = 20;
const AUTH_USERS_BATCH = 5;

/** Every account, so that the admin can search them. `complete` is false beyond the page limit. */
export async function listAllAdminRegisteredUsers(): Promise<{ users: AdminRegisteredUser[]; complete: boolean; error: string | null }> {
  const first = await listAdminRegisteredUsers();
  const users = new Map(first.users.map((user) => [user.id, user]));
  let { hasNext, error } = first;
  for (let page = 2; hasNext && !error && page <= AUTH_USERS_MAX_PAGES; page += AUTH_USERS_BATCH) {
    const size = Math.min(AUTH_USERS_BATCH, AUTH_USERS_MAX_PAGES - page + 1);
    const batch = await Promise.all(Array.from({ length: size }, (_, index) => listAdminRegisteredUsers(page + index)));
    for (const user of batch.flatMap((result) => result.users)) users.set(user.id, user);
    hasNext = batch.every((result) => result.hasNext);
    error = batch.find((result) => result.error)?.error ?? null;
  }
  return { users: [...users.values()], complete: !hasNext && !error, error };
}

async function getAdminAuthUser(userId: string, key: string): Promise<AdminRegisteredUser | null> {
  const response = await fetch(getSupabaseAuthUrl(`/admin/users/${encodeURIComponent(userId)}`), {
    headers: getSupabaseHeaders(key),
    cache: "no-store",
  });
  if (!response.ok) return null;
  const payload = await response.json() as SupabaseAdminAuthUser & { user?: SupabaseAdminAuthUser };
  return sanitizeAdminRegisteredUser(payload.user ?? payload);
}

async function getAdminOwnedWorkspaces(userId: string, key: string): Promise<AdminBillingWorkspace[] | null> {
  const url = new URL(getSupabaseRestUrl("workspaces"));
  url.searchParams.set("select", ADMIN_BILLING_COLUMNS);
  url.searchParams.set("owner_user_id", `eq.${userId}`);
  url.searchParams.set("limit", "2");
  const response = await fetch(url, { headers: getSupabaseHeaders(key), cache: "no-store" });
  return response.ok ? await response.json() as AdminBillingWorkspace[] : null;
}

function adminCrmWorkspaceHasBillingBinding(workspace: AdminBillingWorkspace): boolean {
  return workspace.plan_id !== "starter" ||
    workspace.commercial_option !== "starter_paid_setup" ||
    workspace.billing_provider !== "manual" ||
    workspace.payment_collection_method !== "none" ||
    Boolean(workspace.stripe_customer_id) ||
    Boolean(workspace.stripe_subscription_id) ||
    Boolean(workspace.stripe_checkout_session_id) ||
    Boolean(workspace.stripe_payment_intent_id) ||
    Boolean(workspace.stripe_mandate_id) ||
    Boolean(workspace.last_invoice_id);
}

const ADMIN_CRM_RPC_ERRORS: Record<string, { status: number; error: string }> = {
  admin_crm_access_user_missing: { status: 404, error: "registered_user_missing" },
  admin_crm_access_email_unconfirmed: { status: 409, error: "registered_user_email_unconfirmed" },
  admin_crm_access_email_missing: { status: 409, error: "registered_user_email_missing" },
  admin_crm_access_commercial_workspace: { status: 409, error: "registered_user_has_commercial_workspace" },
  admin_crm_access_billing_bound: { status: 409, error: "registered_user_workspace_billing_bound" },
  admin_crm_access_workspace_missing: { status: 409, error: "registered_user_workspace_missing" },
};

type AdminCrmAccessResult = { ok: boolean; status: number; error: string | null; workspaceId?: string };

/** A lost connection is a failed change, not an empty error page. */
export async function setAdminRegisteredUserCrmAccess(
  userId: string,
  admin: SupabaseServerUser,
  input: { mode?: unknown; expiresAt?: unknown; seenAccess?: unknown },
): Promise<AdminCrmAccessResult> {
  try {
    return await changeAdminRegisteredUserCrmAccess(userId, admin, input);
  } catch {
    return { ok: false, status: 503, error: "crm_access_database_unreachable" };
  }
}

async function changeAdminRegisteredUserCrmAccess(
  userId: string,
  admin: SupabaseServerUser,
  input: { mode?: unknown; expiresAt?: unknown; seenAccess?: unknown },
): Promise<AdminCrmAccessResult> {
  const key = serviceKey();
  if (!key) return { ok: false, status: 503, error: "Supabase Service Role ist nicht konfiguriert." };
  if (!validUuid(userId)) return { ok: false, status: 400, error: "Ungültige User-ID." };
  const transition = resolveAdminCrmAccessTransition(input);
  if (!transition.ok) return { ok: false, status: 400, error: transition.error };

  const user = await getAdminAuthUser(userId, key);
  if (!user) return { ok: false, status: 404, error: "Registrierter Nutzer wurde nicht gefunden." };
  if (!user.email_confirmed_at) return { ok: false, status: 409, error: "registered_user_email_unconfirmed" };
  if (!user.email) return { ok: false, status: 409, error: "registered_user_email_missing" };

  let rows = await getAdminOwnedWorkspaces(userId, key);
  // A page that was loaded earlier must not overwrite an access its admin never saw.
  if (input.mode !== "blocked" && rows && rows.length <= 1 && !accessUnchanged(rows[0], typeof input.seenAccess === "string" ? input.seenAccess : null)) {
    return rows[0] && isAdminCrmAccessWorkspace(rows[0]) && accessReached(rows[0], transition.values)
      ? { ok: true, status: 200, error: null, workspaceId: rows[0].id }
      : { ok: false, status: 409, error: ACCESS_CHANGED };
  }
  if (rows?.length === 1 && input.mode !== "blocked" && rows[0].test_access_flags?.account_workspace === true) {
    // An unpaid account Workspace becomes the grant's own closed shape first.
    // A paid or admitted Workspace is left unchanged and rejected below.
    await fetch(getSupabaseRestUrl("rpc/prepare_account_workspace_for_admin_crm"), {
      method: "POST",
      headers: getSupabaseHeaders(key),
      body: JSON.stringify({ p_target_user_id: userId }),
      cache: "no-store",
    });
    rows = await getAdminOwnedWorkspaces(userId, key);
  }
  if (!rows) return { ok: false, status: 503, error: "Workspace-Zuordnung konnte nicht geprüft werden." };
  if (rows.length > 1) return { ok: false, status: 409, error: "registered_user_workspace_ambiguous" };
  const workspace = rows[0] ?? null;
  if (!workspace && input.mode === "blocked") return { ok: false, status: 409, error: "registered_user_workspace_missing" };
  if (workspace && workspace.test_access_flags?.admin_crm_access !== true) {
    return { ok: false, status: 409, error: "registered_user_has_commercial_workspace" };
  }
  if (workspace && adminCrmWorkspaceHasBillingBinding(workspace)) {
    return { ok: false, status: 409, error: "registered_user_workspace_billing_bound" };
  }

  const expiresAt = transition.values.test_access_flags.temporary_processing_access_expires_at;
  const response = await fetch(getSupabaseRestUrl("rpc/admin_set_registered_user_crm_access"), {
    method: "POST",
    headers: { ...getSupabaseHeaders(key), Prefer: "return=representation" },
    body: JSON.stringify({
      p_target_user_id: userId,
      p_admin_user_id: admin.id,
      p_admin_email: admin.email ?? null,
      p_mode: input.mode,
      p_expires_at: typeof expiresAt === "string" ? expiresAt : null,
    }),
    cache: "no-store",
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { message?: unknown } | null;
    const mapped = typeof payload?.message === "string" ? ADMIN_CRM_RPC_ERRORS[payload.message] : null;
    return mapped
      ? { ok: false, status: mapped.status, error: mapped.error }
      : { ok: false, status: 503, error: "CRM-Zugangsänderung konnte nicht atomar gespeichert werden." };
  }
  const result = await response.json() as Array<{ workspace_id?: unknown }>;
  const workspaceId = typeof result[0]?.workspace_id === "string" && validUuid(result[0].workspace_id) ? result[0].workspace_id : null;
  if (!workspaceId) return { ok: false, status: 503, error: "CRM-Zugangsänderung lieferte keinen gültigen Workspace." };
  return { ok: true, status: 200, error: null, workspaceId };
}

/** The database answers with at most this many rows. */
export const ADMIN_WORKSPACE_LIST_LIMIT = 1000;

export async function listAdminBillingWorkspaces(): Promise<{ workspaces: AdminBillingWorkspace[]; error: string | null }> {
  const key = serviceKey();
  if (!key) return { workspaces: [], error: "Supabase Service Role ist nicht konfiguriert." };
  try {
    const url = new URL(getSupabaseRestUrl("workspaces"));
    url.searchParams.set("select", ADMIN_BILLING_COLUMNS);
    url.searchParams.set("order", "billing_updated_at.desc.nullslast,name.asc");
    const response = await fetch(url, { headers: getSupabaseHeaders(key), cache: "no-store" });
    if (!response.ok) return { workspaces: [], error: `Workspaces konnten nicht geladen werden (${response.status}). Migration evtl. noch nicht live.` };
    return { workspaces: await response.json() as AdminBillingWorkspace[], error: null };
  } catch { return { workspaces: [], error: "Workspaces konnten nicht geladen werden." }; }
}

/**
 * With `seen` nothing is saved when the access of the Workspace changed since then.
 * `repeatable` marks an action that only sets the access: after a double click it is already done.
 */
export async function updateAdminBillingWorkspace(workspaceId: string, admin: SupabaseServerUser, values: Record<string, unknown>, seen?: string | null, repeatable = false) {
  const key = serviceKey();
  if (!key) return { ok: false, status: 503, error: "Supabase Service Role ist nicht konfiguriert." };
  if (!validUuid(workspaceId)) return { ok: false, status: 400, error: "Ungültige Workspace-ID." };
  const current = await getAdminBillingWorkspace(workspaceId);
  if (!current.workspace) return { ok: false, status: current.error ? 503 : 404, error: current.error ?? "Workspace wurde nicht gefunden." };
  const changedKeys = Object.keys(values);
  if (isAdminCrmAccessWorkspace(current.workspace) && changedKeys.some((keyName) => keyName !== "billing_admin_note")) {
    return { ok: false, status: 409, error: "admin_crm_access_generic_billing_forbidden" };
  }
  const guarded = seen !== undefined;
  const done = (workspace: AdminBillingWorkspace | null) => repeatable && workspace !== null && accessReached(workspace, values)
    ? { ok: true, status: 200, error: null } : { ok: false, status: 409, error: ACCESS_CHANGED };
  if (guarded && !accessUnchanged(current.workspace, seen)) return done(current.workspace);
  const body = { ...values, billing_updated_at: new Date().toISOString(), billing_updated_by_user_id: admin.id };
  const url = new URL(getSupabaseRestUrl("workspaces"));
  url.searchParams.set("id", `eq.${workspaceId}`);
  if (guarded) {
    // The database compares again, in case somebody changes it at this very moment.
    url.searchParams.set("select", "id");
    for (const column of ["billing_status", "billing_suspended_at", "test_access_flags"] as const) {
      const value = current.workspace[column] ?? null;
      url.searchParams.set(column, value === null ? "is.null" : `eq.${typeof value === "string" ? value : JSON.stringify(value)}`);
    }
  }
  const response = await fetch(url, { method: "PATCH", headers: { ...getSupabaseHeaders(key), Prefer: guarded ? "return=representation" : "return=minimal" }, body: JSON.stringify(body), cache: "no-store" }).catch(() => null);
  if (!response?.ok) return { ok: false, status: response?.status ?? 503, error: "Billing-Aktion konnte nicht gespeichert werden." };
  if (guarded) {
    const rows: unknown = await response.json().catch(() => null);
    if (Array.isArray(rows) && rows.length === 0) return done(repeatable ? (await getAdminBillingWorkspace(workspaceId)).workspace : null);
    if (!Array.isArray(rows) || rows.length !== 1) return { ok: false, status: 502, error: "Billing-Aktion wurde nicht bestätigt." };
  }
  return { ok: true, status: 200, error: null };
}

type LockResult = { ok: boolean; status: number; error: string | null; /** False if the change is in force but missing in the log. */ recorded?: boolean };

/** Locks a Workspace by hand and remembers its access, so that unlocking gives back exactly that. */
export async function suspendAdminWorkspace(workspaceId: string, admin: SupabaseServerUser): Promise<LockResult> {
  for (let attempt = 1; ; attempt += 1) {
    const { workspace, error } = await getAdminBillingWorkspace(workspaceId);
    if (!workspace) return { ok: false, status: error ? 503 : 404, error: error ?? "Workspace wurde nicht gefunden." };
    // Locking always works: after three changes at the very same moment without comparing, and unlocking then asks the admin.
    const certain = attempt <= 3;
    const lock = { billing_status: "manual_suspended", billing_suspended_at: new Date().toISOString(), billing_suspended_reason: certain || isPurchaseLocked(workspace) ? manualLockReason(workspace) : MANUAL_LOCK_REASON, billing_manual_override: false };
    const result = await updateAdminBillingWorkspace(workspaceId, admin, lock, certain ? accessState(workspace) : undefined);
    if (result.ok) return { ...result, recorded: await recordAccessLock({ admin, workspaceId, action: "workspace_locked", from: accessSnapshot(workspace), to: accessSnapshot(lock) }) };
    if (!certain || result.error !== ACCESS_CHANGED) return result;
  }
}

export const UNLOCK_CHOICE_NEEDED = "unlock_choice_needed";

/** `locked`: false when there was nothing to unlock, "payment" or "purchase" when that earlier lock applies again. */
export async function unsuspendAdminWorkspace(workspaceId: string, admin: SupabaseServerUser, seen: string | null, choice: string | null): Promise<LockResult & { locked?: false | "payment" | "purchase" }> {
  const { workspace, error } = await getAdminBillingWorkspace(workspaceId);
  if (!workspace) return { ok: false, status: error ? 503 : 404, error: error ?? "Workspace wurde nicht gefunden." };
  if (!isAccessLocked(workspace)) return { ok: true, status: 200, error: null, locked: false };
  if (!accessUnchanged(workspace, seen)) return { ok: false, status: 409, error: ACCESS_CHANGED };
  const { known, choices } = unlockOptions(workspace, (status) => status ?? "");
  const access = known ?? choices.find((item) => item.value === choice)?.access;
  if (!access) return { ok: false, status: 409, error: isPurchaseLocked(workspace) ? PURCHASE_LOCKED : UNLOCK_CHOICE_NEEDED };
  const result = await updateAdminBillingWorkspace(workspaceId, admin, access, seen, true);
  if (!result.ok) return result;
  const recorded = await recordAccessLock({ admin, workspaceId, action: "workspace_unlocked", from: accessSnapshot(workspace), to: accessSnapshot(access), choice: known ? "before" : choice ?? undefined });
  return { ...result, recorded, ...(isAccessLocked({ ...workspace, ...access }) ? { locked: isPurchaseLocked(workspace) ? "purchase" as const : "payment" as const } : {}) };
}

export async function getAdminBillingWorkspace(workspaceId: string): Promise<{ workspace: (AdminBillingWorkspace & { owner_email?: string | null }) | null; error: string | null }> {
  const key = serviceKey();
  if (!key) return { workspace: null, error: "Supabase Service Role ist nicht konfiguriert." };
  if (!validUuid(workspaceId)) return { workspace: null, error: "Ungültige Workspace-ID." };
  try {
    const url = new URL(getSupabaseRestUrl("workspaces"));
    url.searchParams.set("select", ADMIN_BILLING_COLUMNS);
    url.searchParams.set("id", `eq.${workspaceId}`);
    url.searchParams.set("limit", "1");
    const response = await fetch(url, { headers: getSupabaseHeaders(key), cache: "no-store" });
    if (!response.ok) return { workspace: null, error: `Workspace konnte nicht geladen werden (${response.status}).` };
    const rows = await response.json() as AdminBillingWorkspace[];
    const workspace = rows[0];
    if (!workspace) return { workspace: null, error: null };
    let ownerEmail: string | null = null;
    if (workspace.owner_user_id && validUuid(workspace.owner_user_id)) {
      const ownerResponse = await fetch(getSupabaseAuthUrl(`/admin/users/${encodeURIComponent(workspace.owner_user_id)}`), {
        headers: getSupabaseHeaders(key),
        cache: "no-store",
      }).catch(() => null);
      if (ownerResponse?.ok) {
        const ownerPayload = await ownerResponse.json().catch(() => null) as { user?: { email?: unknown }; email?: unknown } | null;
        const candidate = ownerPayload?.user?.email ?? ownerPayload?.email;
        ownerEmail = typeof candidate === "string" && candidate.trim() ? candidate.trim() : null;
      }
    }
    return { workspace: { ...workspace, owner_email: ownerEmail }, error: null };
  } catch { return { workspace: null, error: "Workspace konnte nicht geladen werden." }; }
}

export type StripeInvoiceSummary = { id: string; status?: string | null; created?: string | null; subtotal?: number | null; total_tax_amounts?: number | null; total?: number | null; amount_due?: number | null; hosted_invoice_url?: string | null; invoice_pdf?: string | null };

function stripeInvoiceTaxAmount(invoice: Record<string, unknown>): number | null {
  const taxes = Array.isArray(invoice.total_taxes)
    ? invoice.total_taxes
    : Array.isArray(invoice.total_tax_amounts)
      ? invoice.total_tax_amounts
      : null;
  if (!taxes) return null;
  return taxes.reduce(
    (sum, tax) =>
      sum +
      (typeof (tax as { amount?: unknown }).amount === "number"
        ? (tax as { amount: number }).amount
        : 0),
    0,
  );
}

export async function listStripeInvoicesForWorkspace(workspace: Pick<AdminBillingWorkspace, "stripe_customer_id">): Promise<{ invoices: StripeInvoiceSummary[]; error: string | null }> {
  const stripe = getStripeClient();
  if (!stripe || !workspace.stripe_customer_id) return { invoices: [], error: null };
  try {
    const result = await stripe.invoices.list({
      customer: workspace.stripe_customer_id,
      limit: 10,
    });
    const invoices = result.data as unknown as Array<Record<string, unknown>>;
    return { invoices: invoices.map((invoice) => ({ id: String(invoice.id), status: typeof invoice.status === "string" ? invoice.status : null, created: typeof invoice.created === "number" ? new Date(invoice.created * 1000).toISOString() : null, subtotal: typeof invoice.subtotal === "number" ? invoice.subtotal : null, total_tax_amounts: stripeInvoiceTaxAmount(invoice), total: typeof invoice.total === "number" ? invoice.total : null, amount_due: typeof invoice.amount_due === "number" ? invoice.amount_due : null, hosted_invoice_url: typeof invoice.hosted_invoice_url === "string" ? invoice.hosted_invoice_url : null, invoice_pdf: typeof invoice.invoice_pdf === "string" ? invoice.invoice_pdf : null })), error: null };
  } catch {
    return { invoices: [], error: "Stripe-Rechnungen konnten nicht geladen werden." };
  }
}

export async function startInternalDailyTestCheckout(workspaceId: string, admin: SupabaseServerUser): Promise<{ ok: boolean; status: number; error: string | null; url?: string; sessionId?: string }> {
  if (!(await getPublicDailyTestPlanEnabled())) {
    return { ok: false, status: 403, error: "Die Daily-Beta ist für neue Aufnahmen ausgeschaltet." };
  }
  if (!isInternalDailyTestBillingRuntimeReady()) {
    return { ok: false, status: 503, error: "Die Daily-Billing-Laufzeit ist nicht vollständig freigegeben." };
  }
  const key = serviceKey();
  if (!key) return { ok: false, status: 503, error: "Supabase Service Role ist nicht konfiguriert." };
  const { workspace, error } = await getAdminBillingWorkspace(workspaceId);
  if (!workspace) return { ok: false, status: 404, error: error ?? "Workspace wurde nicht gefunden." };
  if (isAdminCrmAccessWorkspace(workspace)) return { ok: false, status: 409, error: "admin_crm_access_generic_billing_forbidden" };
  if (!isInternalTestWorkspace(workspace)) return { ok: false, status: 403, error: "Das 1-€-Live-Testabo ist nur für klar markierte interne Test-Workspaces erlaubt." };
  if (!isInternalDailyTestStripeReady(getStripeConfigStatus())) {
    return { ok: false, status: 503, error: "Stripe Checkout und Webhook sind für das 1-€-Live-Testabo nicht vollständig konfiguriert." };
  }
  const plan = resolveCheckoutPlan("pilot", INTERNAL_DAILY_TEST_OPTION);
  if (!plan) return { ok: false, status: 503, error: "STRIPE_PRICE_INTERNAL_DAILY_TEST ist nicht konfiguriert." };
  if (!workspace.owner_user_id || !workspace.owner_email) return { ok: false, status: 409, error: "Der Workspace-Owner und seine E-Mail müssen vor dem Stripe-Test eindeutig aufgelöst werden." };
  const session = await createStripeCheckoutSession({ plan, userId: workspace.owner_user_id, workspaceId, userEmail: workspace.owner_email, actor: admin });
  if (session.code === STRIPE_BILLING_WRITE_FREEZE_CODE) {
    return { ok: false, status: 503, error: session.error ?? "Zahlungen sind vorübergehend pausiert. Bitte versuche es gleich erneut." };
  }
  if (!session.url) return { ok: false, status: 502, error: session.error ?? "Stripe Checkout konnte nicht gestartet werden." };
  const persisted = await updateAdminBillingWorkspace(workspaceId, admin, {
    plan_id: "pilot",
    commercial_option: INTERNAL_DAILY_TEST_OPTION,
    setup_fee_cents: 0,
    monthly_fee_cents: 0,
    commitment_months: 0,
    billing_status: "pending_payment_setup",
    payment_collection_method: plan.paymentCollectionMethod,
    billing_manual_override: false,
    billing_admin_note: `${INTERNAL_TEST_ACCESS_NOTE} · ${INTERNAL_DAILY_TEST_NOTE} · Checkout gestartet · ${new Date().toISOString()}`,
    stripe_checkout_session_id: session.id ?? null,
    test_access_flags: { ...normalizeInternalTestAccessFlags(workspace.test_access_flags), internal: true, test: true, billing_disabled: false, stripe_live_daily_test: true },
  }, accessState(workspace));
  if (!persisted.ok) {
    if (session.id) await expireStripeCheckoutSession(session.id);
    return {
      ok: false,
      status: persisted.status,
      error: persisted.error ?? "Der Stripe-Checkout konnte dem Workspace nicht sicher zugeordnet werden.",
    };
  }
  return { ok: true, status: 200, error: null, url: session.url, sessionId: session.id };
}

export async function cancelInternalDailyTestSubscription(workspaceId: string, admin: SupabaseServerUser): Promise<{ ok: boolean; status: number; error: string | null }> {
  const stripe = getStripeClient();
  const { workspace, error } = await getAdminBillingWorkspace(workspaceId);
  if (!workspace) return { ok: false, status: 404, error: error ?? "Workspace wurde nicht gefunden." };
  if (workspace.commercial_option !== INTERNAL_DAILY_TEST_OPTION) return { ok: false, status: 403, error: "Nur interne Live-Testabos können über diese Aktion deaktiviert werden." };
  if (workspace.stripe_subscription_id && !stripe) return { ok: false, status: 503, error: "Stripe ist für die Kündigung nicht konfiguriert." };
  if (stripe && workspace.stripe_subscription_id) {
    try {
      await stripe.subscriptions.update(workspace.stripe_subscription_id, {
        cancel_at_period_end: true,
      });
    } catch {
      return { ok: false, status: 502, error: "Stripe-Subscription konnte nicht deaktiviert werden." };
    }
  }
  if (!workspace.stripe_subscription_id) {
    if (!workspace.stripe_checkout_session_id) {
      return {
        ok: false,
        status: 409,
        error: "Der offene Stripe-Checkout kann nicht eindeutig bestätigt und deaktiviert werden.",
      };
    }
    const checkoutExpired = await expireStripeCheckoutSession(workspace.stripe_checkout_session_id);
    if (!checkoutExpired) {
      return {
        ok: false,
        status: 502,
        error: "Stripe konnte das offene Checkout nicht bestätigt deaktivieren.",
      };
    }
    return updateAdminBillingWorkspace(workspaceId, admin, {
      // Ending the test subscription keeps a lock.
      ...(isAccessLocked(workspace) ? changeAccessBeforeLock(workspace, { billing_status: "demo_free" }) : { billing_status: "demo_free" }),
      payment_collection_method: "none",
      stripe_checkout_session_id: null,
      subscription_cancel_requested_at: new Date().toISOString(),
      subscription_cancel_at_period_end: false,
      billing_admin_note: `${INTERNAL_TEST_ACCESS_NOTE} · ${INTERNAL_DAILY_TEST_NOTE} · Nicht abgeschlossenes Checkout deaktiviert · ${new Date().toISOString()}`,
      test_access_flags: {
        ...normalizeInternalTestAccessFlags(workspace.test_access_flags),
        billing_disabled: true,
        stripe_live_daily_test: false,
      },
    }, accessState(workspace));
  }
  return updateAdminBillingWorkspace(workspaceId, admin, {
    subscription_cancel_requested_at: new Date().toISOString(),
    subscription_cancel_at_period_end: true,
    billing_admin_note: `${INTERNAL_TEST_ACCESS_NOTE} · ${INTERNAL_DAILY_TEST_NOTE} · Kündigung zum Ende des bezahlten Tages vorgemerkt · ${new Date().toISOString()}`,
  });
}

export type AdminBillingMember = {
  id: string;
  workspace_id: string;
  user_id: string;
  role: string | null;
  created_at: string | null;
  email?: string | null;
  display_name?: string | null;
};

type WorkspaceMemberRow = { id: string; workspace_id: string; user_id: string; role: string | null; created_at: string | null };
type ProfileRow = { id: string; email: string | null; display_name: string | null };

export type InternalTestAccessFlags = {
  admin: boolean;
  demo: boolean;
  internal: boolean;
  test: boolean;
  billing_disabled: boolean;
  mail_confirmed: boolean;
  no_expiry: boolean;
  ai_maintenance: boolean;
  stripe_live_daily_test?: boolean;
  admin_crm_access?: boolean;
  account_workspace?: boolean;
  temporary_processing_access?: boolean;
  temporary_processing_access_expires_at?: string;
};

export const INTERNAL_TEST_ACCESS_FLAGS: InternalTestAccessFlags = {
  admin: true,
  demo: true,
  internal: true,
  test: true,
  billing_disabled: true,
  mail_confirmed: true,
  no_expiry: true,
  ai_maintenance: true,
};

export function normalizeInternalTestAccessFlags(flags: Partial<Record<keyof InternalTestAccessFlags, unknown>> | null | undefined): InternalTestAccessFlags {
  return {
    admin: flags?.admin === true,
    demo: flags?.demo === true,
    internal: flags?.internal === true,
    test: flags?.test === true,
    billing_disabled: flags?.billing_disabled === true,
    mail_confirmed: flags?.mail_confirmed === true,
    no_expiry: flags?.no_expiry === true,
    ai_maintenance: flags?.ai_maintenance === true,
    stripe_live_daily_test: flags?.stripe_live_daily_test === true,
    admin_crm_access: flags?.admin_crm_access === true,
    temporary_processing_access: flags?.temporary_processing_access === true,
    temporary_processing_access_expires_at: typeof flags?.temporary_processing_access_expires_at === "string" ? flags.temporary_processing_access_expires_at : undefined,
  };
}

export function isAiMaintenanceInternalTestWorkspace(workspace: Pick<AdminBillingWorkspace, "test_access_flags"> | null | undefined): boolean {
  return normalizeInternalTestAccessFlags(workspace?.test_access_flags).ai_maintenance;
}

export function isInternalTestWorkspace(workspace: Pick<AdminBillingWorkspace, "billing_status" | "billing_admin_note" | "setup_fee_cents" | "monthly_fee_cents" | "test_access_flags"> | null | undefined): boolean {
  if (!workspace) return false;
  const flags = normalizeInternalTestAccessFlags(workspace.test_access_flags);
  const hasInternalFlags = flags.internal && flags.test && (flags.billing_disabled || flags.stripe_live_daily_test === true);
  const hasLegacyNote = (workspace.billing_admin_note ?? "").includes(INTERNAL_TEST_ACCESS_NOTE);
  return (workspace.billing_status === "demo_free" || workspace.billing_status === "active" || workspace.billing_status === "pending_payment_setup" || workspace.billing_status === "pending_sepa_mandate" || workspace.billing_status === "past_due" || workspace.billing_status === "payment_failed") && (hasInternalFlags || hasLegacyNote);
}

export function isInternalTestMember(member: Pick<AdminBillingMember, "email">, workspace: Pick<AdminBillingWorkspace, "billing_status" | "billing_admin_note" | "setup_fee_cents" | "monthly_fee_cents" | "test_access_flags"> | null | undefined): boolean {
  const email = (member.email ?? "").trim().toLowerCase();
  return isInternalTestWorkspace(workspace) || email.endsWith("@fanmind.local") || email.includes("+test") || email.includes("+demo");
}

const PROFILE_CHUNK = 100;

/** `complete` is false when memberships may be missing; `error` also names unreadable names and e-mail addresses. */
export async function listAdminBillingMembers(workspaceId?: string): Promise<{ members: AdminBillingMember[]; complete: boolean; error: string | null }> {
  const key = serviceKey();
  if (!key) return { members: [], complete: false, error: "Supabase Service Role ist nicht konfiguriert." };
  try {
    const memberUrl = new URL(getSupabaseRestUrl("workspace_members"));
    memberUrl.searchParams.set("select", "id,workspace_id,user_id,role,created_at");
    memberUrl.searchParams.set("order", "created_at.desc.nullslast");
    memberUrl.searchParams.set("limit", String(ADMIN_WORKSPACE_LIST_LIMIT));
    if (workspaceId) memberUrl.searchParams.set("workspace_id", `eq.${workspaceId}`);
    const memberResponse = await fetch(memberUrl, { headers: getSupabaseHeaders(key), cache: "no-store" });
    if (!memberResponse.ok) return { members: [], complete: false, error: `Workspace-Mitglieder konnten nicht geladen werden (${memberResponse.status}).` };
    const rows = await memberResponse.json() as WorkspaceMemberRow[];
    const userIds = [...new Set(rows.map((row) => row.user_id).filter(Boolean))];
    const profiles = new Map<string, ProfileRow>();

    // In parts, because all ids together would be too long for one address.
    const parts = Array.from({ length: Math.ceil(userIds.length / PROFILE_CHUNK) }, (_, index) => userIds.slice(index * PROFILE_CHUNK, (index + 1) * PROFILE_CHUNK));
    const loaded = await Promise.all(parts.map(async (ids) => {
      const profileUrl = new URL(getSupabaseRestUrl("profiles"));
      profileUrl.searchParams.set("select", "id,email,display_name");
      profileUrl.searchParams.set("id", `in.(${ids.join(",")})`);
      try {
        const profileResponse = await fetch(profileUrl, { headers: getSupabaseHeaders(key), cache: "no-store" });
        if (!profileResponse.ok) return false;
        for (const profile of await profileResponse.json() as ProfileRow[]) profiles.set(profile.id, profile);
        return true;
      } catch { return false; }
    }));

    return {
      members: rows.map((row) => ({ ...row, email: profiles.get(row.user_id)?.email ?? null, display_name: profiles.get(row.user_id)?.display_name ?? null })),
      complete: rows.length < ADMIN_WORKSPACE_LIST_LIMIT,
      error: loaded.every(Boolean) ? null : "Namen und E-Mail-Adressen einiger Teammitglieder sind gerade nicht abrufbar.",
    };
  } catch { return { members: [], complete: false, error: "Workspace-Mitglieder konnten nicht geladen werden." }; }
}

/** `null` means "could not be read". */
export async function getWorkspaceContactCount(workspaceId: string): Promise<number | null> {
  const key = serviceKey();
  if (!key || !validUuid(workspaceId)) return null;
  const url = new URL(getSupabaseRestUrl("contacts"));
  url.searchParams.set("select", "id");
  url.searchParams.set("workspace_id", `eq.${workspaceId}`);
  const response = await fetch(url, { method: "HEAD", headers: { ...getSupabaseHeaders(key), Prefer: "count=exact" }, cache: "no-store" }).catch(() => null);
  const count = response?.ok ? Number.parseInt(response.headers.get("content-range")?.split("/")[1] ?? "", 10) : Number.NaN;
  return Number.isSafeInteger(count) ? count : null;
}

export async function confirmAdminBillingUserEmail(userId: string): Promise<{ ok: boolean; status: number; error: string | null }> {
  const key = serviceKey();
  if (!key) return { ok: false, status: 503, error: "Supabase Service Role ist nicht konfiguriert." };
  if (!validUuid(userId)) return { ok: false, status: 400, error: "Ungültige User-ID." };

  const response = await fetch(getSupabaseAuthUrl(`/admin/users/${encodeURIComponent(userId)}`), {
    method: "PUT",
    headers: getSupabaseHeaders(key),
    body: JSON.stringify({ email_confirm: true }),
    cache: "no-store",
  }).catch(() => null);

  if (!response?.ok) return { ok: false, status: response?.status ?? 503, error: "E-Mail-Bestätigung konnte serverseitig nicht gesetzt werden." };
  return { ok: true, status: 200, error: null };
}

const INTERNAL_TEST_ACCESS = { billing_status: "demo_free", billing_suspended_at: null, test_access_flags: INTERNAL_TEST_ACCESS_FLAGS };

/** `partly`: the e-mail address is confirmed, but the access could not be saved. */
export async function markWorkspaceAsInternalTestAccess(workspaceId: string, admin: SupabaseServerUser, seen: string | null): Promise<{ ok: boolean; status: number; error: string | null; partly?: boolean }> {
  const key = serviceKey();
  if (!key) return { ok: false, status: 503, error: "Supabase Service Role ist nicht konfiguriert." };
  const current = await getAdminBillingWorkspace(workspaceId);
  if (!current.workspace) return { ok: false, status: current.error ? 503 : 404, error: current.error ?? "Workspace wurde nicht gefunden." };
  if (isAdminCrmAccessWorkspace(current.workspace)) return { ok: false, status: 409, error: "admin_crm_access_generic_billing_forbidden" };
  if (!accessUnchanged(current.workspace, seen)) {
    return isInternalTestWorkspace(current.workspace) && accessReached(current.workspace, INTERNAL_TEST_ACCESS)
      ? { ok: true, status: 200, error: null } : { ok: false, status: 409, error: ACCESS_CHANGED };
  }
  if (isPurchaseLocked(current.workspace)) return { ok: false, status: 409, error: PURCHASE_LOCKED };
  // The note below says that the address is confirmed, so nothing is saved without it.
  if (current.workspace.owner_user_id) {
    const confirmed = await confirmAdminBillingUserEmail(current.workspace.owner_user_id);
    if (!confirmed.ok) return confirmed;
  }
  const note = `${INTERNAL_TEST_ACCESS_NOTE} · Admin/Demo/Internal/Test · Billing deaktiviert · Mail bestätigt · Keine Ablaufzeit · AI Maintenance · ${new Date().toISOString().slice(0, 10)}`;
  const saved = await updateAdminBillingWorkspace(workspaceId, admin, {
    ...INTERNAL_TEST_ACCESS,
    billing_manual_override: true,
    billing_suspended_reason: null,
    billing_retry_count: 0,
    billing_next_retry_at: null,
    billing_grace_until: null,
    setup_fee_cents: 0,
    monthly_fee_cents: 0,
    billing_admin_note: note,
  }, seen, true);
  return saved.ok || !current.workspace.owner_user_id ? saved : { ...saved, partly: true };
}
