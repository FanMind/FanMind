import { getSupabaseHeaders, getSupabasePublicConfig, getSupabaseRestUrl } from "@/lib/supabase/config";
import { buildForeignDiscountAlert, PAYMENT_ALERT_SOURCE } from "@/lib/paymentAlerts.mjs";

export type OperationsStatus = "healthy" | "degraded" | "unavailable" | "unknown";
export type NotificationSeverity = "critical" | "warning" | "info" | "resolved";
export type AdminNotification = { id:string; created_at:string; updated_at:string; category:NotificationSeverity; severity:NotificationSeverity; title:string; message:string; source:string|null; status:string; read_at:string|null; acknowledged_at:string|null; technical_reference:string|null };
export type HealthCheck = { component:string; status:OperationsStatus; publicMessage:string; adminMessage?:string; checkedAt:string; latencyMs?:number };
export type ServerErrorGroup = { fingerprint:string; first_seen_at:string; last_seen_at:string; occurrence_count:number; route_path:string; route_type:string; router_kind:string; http_method:string; environment:string; latest_release_commit:string|null; status:string; last_notified_severity:string|null };

function serviceKey() { return process.env.SUPABASE_SERVICE_ROLE_KEY; }
function envFlag(name: string): OperationsStatus { return process.env[name] ? "healthy" : "unknown"; }
function timeoutSignal(ms = 2500) { return AbortSignal.timeout(ms); }
function statusFromResponse(ok: boolean, status: number): OperationsStatus { if (ok) return "healthy"; if (status >= 500) return "unavailable"; return "degraded"; }
function publicCheck(component:string, status:OperationsStatus, publicMessage:string, latencyMs?:number, adminMessage?:string): HealthCheck { return { component, status, publicMessage, adminMessage, checkedAt: new Date().toISOString(), latencyMs }; }

async function timed<T>(fn: () => Promise<T>): Promise<{ value?: T; error?: string; latencyMs:number }> {
  const start = Date.now();
  try { return { value: await fn(), latencyMs: Date.now() - start }; }
  catch (error) { return { error: error instanceof Error ? error.message : "unknown", latencyMs: Date.now() - start }; }
}

export async function runOperationsHealthChecks(admin = false) {
  const checks: HealthCheck[] = [publicCheck("application", "healthy", "FanMind application responds")];
  const config = getSupabasePublicConfig();
  const key = serviceKey();
  checks.push(publicCheck("supabase_config", config ? "healthy" : "unavailable", config ? "Supabase public configuration present" : "Supabase public configuration missing", undefined, admin ? `service_role_configured=${Boolean(key)}` : undefined));

  if (config && key) {
    const db = await timed(async () => fetch(`${getSupabaseRestUrl("workspaces")}?select=id&limit=1`, { headers: getSupabaseHeaders(key), cache: "no-store", signal: timeoutSignal() }));
    checks.push(publicCheck("supabase_database", db.value ? statusFromResponse(db.value.ok, db.value.status) : "unavailable", db.value?.ok ? "Database reachable" : "Database check did not complete cleanly", db.latencyMs, admin ? `status=${db.value?.status ?? "request_failed"}` : undefined));
    const storage = await timed(async () => fetch(`${config.url}/storage/v1/bucket`, { headers: getSupabaseHeaders(key), cache: "no-store", signal: timeoutSignal() }));
    checks.push(publicCheck("supabase_storage", storage.value ? statusFromResponse(storage.value.ok, storage.value.status) : "unavailable", storage.value?.ok ? "Storage API reachable" : "Storage check did not complete cleanly", storage.latencyMs, admin ? `status=${storage.value?.status ?? "request_failed"}` : undefined));
  } else {
    checks.push(publicCheck("supabase_database", "unknown", "Database not checked because configuration is incomplete"));
    checks.push(publicCheck("supabase_storage", "unknown", "Storage not checked because configuration is incomplete"));
  }

  checks.push(publicCheck("stripe_config", envFlag("STRIPE_SECRET_KEY"), process.env.STRIPE_SECRET_KEY ? "Stripe server configuration present" : "Stripe server configuration missing"));
  checks.push(publicCheck("openai_config", envFlag("OPENAI_API_KEY"), process.env.OPENAI_API_KEY ? "OpenAI server configuration present" : "OpenAI server configuration missing"));
  const sharedRateLimitConfigured = (process.env.FANMIND_SHARED_RATE_LIMIT_SECRET?.trim().length ?? 0) >= 32;
  checks.push(publicCheck(
    "shared_rate_limit_config",
    sharedRateLimitConfigured ? "healthy" : "unavailable",
    sharedRateLimitConfigured
      ? "Shared rate-limit server configuration present"
      : "Shared rate-limit server configuration missing",
  ));
  checks.push(publicCheck("email_config", process.env.RESEND_API_KEY || process.env.SMTP_HOST ? "healthy" : "unknown", process.env.RESEND_API_KEY || process.env.SMTP_HOST ? "Email server configuration present" : "Email server configuration missing"));

  const worst = checks.some((c) => c.status === "unavailable") ? "unavailable" : checks.some((c) => c.status === "degraded") ? "degraded" : checks.some((c) => c.status === "unknown") ? "degraded" : "healthy";
  return { status: worst as OperationsStatus, checkedAt: new Date().toISOString(), checks: checks.map((c) => admin ? c : { component:c.component, status:c.status, publicMessage:c.publicMessage, checkedAt:c.checkedAt, latencyMs:c.latencyMs }) };
}

async function rest<T>(table: string, query: string, init?: RequestInit): Promise<{ data:T|null; error:string|null }> {
  const key = serviceKey();
  if (!key) return { data: null, error: "SUPABASE_SERVICE_ROLE_KEY is not configured server-side." };
  const response = await fetch(`${getSupabaseRestUrl(table)}${query}`, { ...init, headers: { ...getSupabaseHeaders(key), Prefer: "return=representation", ...(init?.headers ?? {}) }, cache: "no-store" });
  if (!response.ok) return { data:null, error:`${table} returned ${response.status}` };
  return { data: await response.json() as T, error:null };
}

export async function getRecentAdminNotifications(limit = 8) { return rest<AdminNotification[]>("admin_notifications", `?select=*&order=created_at.desc&limit=${limit}`); }
/** The database answers with at most this many rows. */
export const OPEN_ADMIN_WARNINGS_LIMIT = 1000;
const NOT_CLOSED = "not.in.(resolved,dismissed)";
/** When a warning still needs the admin: critical until acknowledged. */
const STILL_OPEN = { critical: ["acknowledged_at", "is.null"], warning: ["read_at", "is.null"] } as const;
/**
 * Only these repeat without saying anything new. Everything else, above all
 * payment cases of different customers, keeps its own row and its own click.
 */
const GROUPED_SOURCES = ["backup_worker"];
const OPEN_WARNING_FILTER = {
  status: NOT_CLOSED,
  or: "(and(severity.eq.critical,acknowledged_at.is.null),and(severity.eq.warning,read_at.is.null))",
};
/**
 * Every warning that still needs the admin, however old it is: a reopened case
 * keeps its first date. Critical ones come first and stay until acknowledged.
 */
export async function getOpenAdminWarnings(limit = OPEN_ADMIN_WARNINGS_LIMIT) {
  const query = new URLSearchParams({
    select: "*",
    ...OPEN_WARNING_FILTER,
    order: "severity.asc,created_at.desc,id.asc",
    limit: String(limit),
  });
  return rest<AdminNotification[]>("admin_notifications", `?${query}`);
}
export type OpenWarningGroup = { latest: AdminNotification; ids: string[]; firstAt: string; lastAt: string; seenUntil: string };
/**
 * One row per identical message of a grouped source, worst and newest first. `more` is true when
 * the list may be cut off, so its numbers are only a minimum.
 */
export function groupOpenWarnings(warnings: AdminNotification[]): { groups: OpenWarningGroup[]; more: boolean } {
  const groups = new Map<string, OpenWarningGroup>();
  for (const warning of warnings) {
    const key = GROUPED_SOURCES.includes(warning.source ?? "")
      ? JSON.stringify([warning.severity, warning.source, warning.title, warning.message])
      : warning.id;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { latest: warning, ids: [warning.id], firstAt: warning.created_at, lastAt: warning.created_at, seenUntil: warning.updated_at });
      continue;
    }
    group.ids.push(warning.id);
    if (warning.created_at < group.firstAt) group.firstAt = warning.created_at;
    if (warning.created_at > group.lastAt) {
      group.lastAt = warning.created_at;
      group.latest = warning;
    }
    if (warning.updated_at > group.seenUntil) group.seenUntil = warning.updated_at;
  }
  return {
    groups: [...groups.values()].sort((left, right) =>
      left.latest.severity.localeCompare(right.latest.severity) || right.lastAt.localeCompare(left.lastAt)),
    more: warnings.length >= OPEN_ADMIN_WARNINGS_LIMIT,
  };
}

const ACKNOWLEDGE_CHUNK = 100;
const WARNING_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u;

/**
 * Acknowledges only the given messages, and of those only what is still open
 * and unchanged since the admin saw it: a case that came back stays open.
 */
export async function acknowledgeOpenWarnings(
  seen: { ids: string[]; severity: string; seenUntil: string },
  userId: string,
): Promise<{ acknowledged: number; error: string | null }> {
  const ids = [...new Set(seen.ids)];
  if (!ids.length || ids.length > OPEN_ADMIN_WARNINGS_LIMIT || !ids.every((id) => WARNING_ID.test(id)) ||
    (seen.severity !== "critical" && seen.severity !== "warning") || !TIMESTAMP.test(seen.seenUntil)) {
    return { acknowledged: 0, error: "admin_warnings_invalid" };
  }
  const now = new Date().toISOString();
  const body = JSON.stringify({ read_at: now, read_by_user_id: userId, acknowledged_at: now, acknowledged_by_user_id: userId });
  const [openColumn, openValue] = STILL_OPEN[seen.severity];
  let acknowledged = 0;
  for (let index = 0; index < ids.length; index += ACKNOWLEDGE_CHUNK) {
    const query = new URLSearchParams({
      select: "id",
      id: `in.(${ids.slice(index, index + ACKNOWLEDGE_CHUNK).join(",")})`,
      severity: `eq.${seen.severity}`,
      updated_at: `lte.${seen.seenUntil}`,
      source: `in.(${GROUPED_SOURCES.join(",")})`,
      // No `or` here: older PostgREST versions refuse it on a change.
      status: NOT_CLOSED,
      [openColumn]: openValue,
    });
    const result = await rest<Array<{ id: string }>>("admin_notifications", `?${query}`, { method: "PATCH", body })
      .catch(() => ({ data: null, error: "admin_notifications_unreachable" }));
    if (!result.data) return { acknowledged, error: result.error };
    acknowledged += result.data.length;
  }
  return { acknowledged, error: null };
}
export type OpenWarningLevel = "critical" | "warning" | "none" | "unknown";
/** The worst open warning of all, not only of the newest messages. */
export async function getOpenWarningLevel(): Promise<OpenWarningLevel> {
  const { data } = await getOpenAdminWarnings(1).catch(() => ({ data: null }));
  if (!data) return "unknown";
  if (!data.length) return "none";
  return data[0].severity === "critical" ? "critical" : "warning";
}
export async function getUnreadAdminNotificationCount() { const result = await rest<AdminNotification[]>("admin_notifications", `?select=id&read_at=is.null&limit=1000`); return { count: result.data?.length ?? 0, error: result.error }; }
/** With `seenUntil` only if the message is unchanged since the admin saw it. Nobody takes over an earlier confirmation. */
export async function markAdminNotificationRead(id: string, userId: string, acknowledge = false, seenUntil?: string) {
  if (seenUntil !== undefined && !TIMESTAMP.test(seenUntil)) return { data: null, error: "admin_notification_invalid" };
  const body: Record<string,string> = { read_at: new Date().toISOString(), read_by_user_id: userId };
  if (acknowledge) { body.acknowledged_at = body.read_at; body.acknowledged_by_user_id = userId; }
  const result = await rest<AdminNotification[]>("admin_notifications", `?id=eq.${encodeURIComponent(id)}${seenUntil ? `&updated_at=lte.${encodeURIComponent(seenUntil)}` : ""}${acknowledge ? "&acknowledged_at=is.null" : ""}`, { method:"PATCH", body: JSON.stringify(body) });
  return result.data?.length === 0 ? { data: null, error: seenUntil ? "admin_notification_changed" : "admin_notification_not_found" } : result;
}
export type PaymentAlertRow = { id:string; created_at:string; technical_reference:string|null; metadata:Record<string,unknown>|null };
/** Throws when nothing was stored, so that Stripe sends the event again. */
export async function recordForeignDiscountAlert(details: Parameters<typeof buildForeignDiscountAlert>[0]) {
  const result = await rest("admin_notifications", "?on_conflict=id", { method:"POST", body: JSON.stringify(buildForeignDiscountAlert(details)), headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, signal: timeoutSignal(5000) });
  if (result.error) throw new Error("payment_alert_not_stored");
}
export async function getOpenPaymentAlerts() { return rest<PaymentAlertRow[]>("admin_notifications", `?select=id,created_at,technical_reference,metadata&source=eq.${PAYMENT_ALERT_SOURCE}&acknowledged_at=is.null&order=created_at.asc&limit=50`, { signal: timeoutSignal(5000) }); }
export async function getPaymentAlert(id: string, settled = false) { return (await rest<PaymentAlertRow[]>("admin_notifications", `?select=id,created_at,technical_reference,metadata&source=eq.${PAYMENT_ALERT_SOURCE}&acknowledged_at=${settled ? "not.is.null" : "is.null"}&id=eq.${encodeURIComponent(id)}`, { signal: timeoutSignal(5000) })).data?.[0] ?? null; }
/** Who decided on a purchase with a foreign discount. Written before the action, which stops if this fails, and again with its `result`. */
export async function recordPaymentAlertDecision(input: { admin: { id: string; email?: string | null }; workspaceId: string; invoiceId: string; action: string; result?: { status: string; success: boolean } }) {
  const result = await rest("operations_audit_log", "", { method:"POST", body: JSON.stringify({ actor_user_id: input.admin.id, actor_email: input.admin.email ?? null, action: input.action, target_table: "workspaces", target_id: input.workspaceId, severity: "warning", outcome: !input.result ? "noop" : input.result.success ? "success" : "failure", technical_reference: input.invoiceId, metadata: input.result ? { stage: "finished", status: input.result.status } : { stage: "requested" } }), signal: timeoutSignal(5000) });
  if (result.error) throw new Error("payment_alert_decision_not_stored");
}
/** Also true when it was already settled, for example by a second click. */
export async function settlePaymentAlert(id: string, userId: string) {
  const { data, error } = await markAdminNotificationRead(id, userId, true);
  if (error !== "admin_notification_not_found") return data?.length === 1;
  return (await rest<Array<{ id: string }>>("admin_notifications", `?select=id&id=eq.${encodeURIComponent(id)}&acknowledged_at=not.is.null`)).data?.length === 1;
}
/** The access without any customer data. */
type AccessSnapshot = { status: string | null; paymentLock: boolean; override: boolean };
export function accessSnapshot(access: { billing_status: string | null; billing_suspended_at: string | null; billing_manual_override?: boolean | null }): AccessSnapshot {
  return { status: access.billing_status, paymentLock: access.billing_status !== "manual_suspended" && Boolean(access.billing_suspended_at), override: access.billing_manual_override === true };
}
/** Who locked or unlocked a Workspace by hand. False if this could not be written; the change itself stays in force. */
export async function recordAccessLock(input: { admin: { id: string; email?: string | null }; workspaceId: string; action: "workspace_locked" | "workspace_unlocked"; from: AccessSnapshot; to: AccessSnapshot; choice?: string }): Promise<boolean> {
  const body = { actor_user_id: input.admin.id, actor_email: input.admin.email ?? null, action: input.action, target_table: "workspaces", target_id: input.workspaceId, severity: "warning", outcome: "success", metadata: { from: input.from, to: input.to, ...(input.choice ? { choice: input.choice } : {}) } };
  const result = await rest("operations_audit_log", "", { method:"POST", body: JSON.stringify(body), signal: timeoutSignal(5000) }).catch(() => ({ error: "unavailable" }));
  if (result.error) console.error("admin_access_history_failed");
  return !result.error;
}
const SWITCH_CHANGED = "admin_setting_changed";
export const SWITCHES_CONFIRMED = "all";
/** Daily keeps its own file and is only listed in the history. */
export const DAILY_SETTING = "dailyBeta";
/** `saved: false` holds only until a restart. */
export type SwitchChange = { setting: string; from: boolean | number | null; to: boolean | number | null; saved?: false; state?: Record<string, boolean | number | null> };
export type SwitchHistoryEntry = { id: string; created_at: string; actor_email: string | null; metadata: Partial<SwitchChange> | null };
/** False if the history could not be written. The change itself stays in force. */
export async function recordSwitchChange(change: SwitchChange, admin: { id: string; email?: string | null }): Promise<boolean> {
  const body = { actor_user_id: admin.id, actor_email: admin.email ?? null, action: SWITCH_CHANGED, target_table: "feature_switches", severity: "info", outcome: "success", technical_reference: change.setting, metadata: change };
  const result = await rest("operations_audit_log", "", { method:"POST", body: JSON.stringify(body), signal: timeoutSignal(5000) }).catch(() => ({ error: "unavailable" }));
  if (result.error) console.error("admin_setting_history_failed");
  return !result.error;
}
/** The newest change of each setting; empty if the history cannot be read. */
export async function getLatestSwitchChanges(): Promise<Array<Partial<SwitchChange> & { setting: string }>> {
  const result = await rest<Array<{ metadata: Partial<SwitchChange> | null }>>("operations_audit_log", `?select=metadata&action=eq.${SWITCH_CHANGED}&order=created_at.desc&limit=1000`, { signal: timeoutSignal(5000) }).catch(() => ({ data: null }));
  const latest = new Map<string, Partial<SwitchChange> & { setting: string }>();
  for (const { metadata } of result.data ?? []) {
    const setting = metadata?.setting;
    if (!setting) continue;
    // "Stand so übernehmen" settles everything before it.
    if (setting === SWITCHES_CONFIRMED) {
      for (const key of Object.keys(metadata.state ?? {})) if (!latest.has(key)) latest.set(key, { setting: key });
    } else if (!latest.has(setting)) latest.set(setting, { ...metadata, setting });
  }
  return [...latest.values()];
}
/** Newest first; null if the history cannot be read. */
export async function getSwitchHistory(limit = 10): Promise<SwitchHistoryEntry[] | null> {
  const result = await rest<SwitchHistoryEntry[]>("operations_audit_log", `?select=id,created_at,actor_email,metadata&action=eq.${SWITCH_CHANGED}&order=created_at.desc&limit=${limit}`, { signal: timeoutSignal(5000) }).catch(() => ({ data: null }));
  return result.data;
}
export async function getRecentServerErrorGroups(limit = 8) {
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 50);
  return rest<ServerErrorGroup[]>(
    "server_error_groups",
    `?select=fingerprint,first_seen_at,last_seen_at,occurrence_count,route_path,route_type,router_kind,http_method,environment,latest_release_commit,status,last_notified_severity&order=last_seen_at.desc&limit=${safeLimit}`,
  );
}

export async function getOperationsOverviewData() {
  const [notifications, healthEvents, jobs, backups, audits, serverErrors] = await Promise.all([
    getRecentAdminNotifications(6),
    rest<Record<string,unknown>[]>("system_health_events", "?select=*&order=created_at.desc&limit=6"),
    rest<Record<string,unknown>[]>("admin_operation_jobs", "?select=*&order=priority.asc,requested_at.asc&limit=12"),
    rest<Record<string,unknown>[]>("backup_runs", "?select=*&order=started_at.desc&limit=12"),
    rest<Record<string,unknown>[]>("operations_audit_log", "?select=*&order=created_at.desc&limit=6"),
    getRecentServerErrorGroups(8),
  ]);
  return { notifications, healthEvents, jobs, backups, audits, serverErrors };
}
