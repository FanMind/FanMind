import type { AdminBillingMember, AdminBillingWorkspace, AdminRegisteredUser } from "@/lib/adminBilling";
import { adminCrmAccessLabel, isAdminCrmAccessWorkspace } from "@/lib/adminCrmAccessPolicy.mjs";
import { getBillingStatusLabel } from "@/lib/billing";

export type CustomerStatus = "waiting" | "unconfirmed" | "free" | "paying" | "problem" | "blocked" | "team" | "other" | "unknown";

/** One row per Workspace, plus one row per account that has no Workspace yet. */
export type Customer = {
  key: string;
  account: AdminRegisteredUser | null;
  workspace: AdminBillingWorkspace | null;
  /** Other people's Workspaces this account belongs to, without one of its own. */
  memberOf: AdminBillingWorkspace[];
  status: CustomerStatus;
  label: string;
};

export const CUSTOMER_STATUS_LABELS: Record<CustomerStatus, string> = {
  waiting: "Wartet auf Freischaltung",
  unconfirmed: "E-Mail nicht bestätigt",
  free: "Kostenlos",
  paying: "Zahlt",
  problem: "Zahlungsproblem",
  blocked: "Gesperrt oder abgelaufen",
  team: "Teammitglied",
  other: "Offen",
  unknown: "Gerade nicht abrufbar",
};

/** An unpaid account Workspace can still receive the free CRM access. */
export function isGrantableAccountWorkspace(workspace: AdminBillingWorkspace) {
  return workspace.test_access_flags?.account_workspace === true && !("capacity_checkout" in workspace.test_access_flags);
}

function describe(account: AdminRegisteredUser | null, workspace: AdminBillingWorkspace | null, inTeam: boolean, complete: boolean, now: Date): Pick<Customer, "status" | "label"> {
  const plain = (status: CustomerStatus) => ({ status, label: CUSTOMER_STATUS_LABELS[status] });
  if (!workspace) {
    if (inTeam) return plain("team");
    if (account && !account.email_confirmed_at) return plain("unconfirmed");
    // Without all Workspaces and memberships a missing one proves nothing.
    return plain(complete ? "waiting" : "unknown");
  }
  const access = adminCrmAccessLabel(workspace, now);
  const billing = workspace.billing_status;
  if (access === "Gesperrt" || access === "Befristet abgelaufen") return { status: "blocked", label: access };
  if (billing === "past_due" || billing === "payment_failed") return { status: "problem", label: billing === "past_due" ? "Zahlung überfällig" : "Zahlung fehlgeschlagen" };
  if (isAdminCrmAccessWorkspace(workspace) || access !== "Nicht freigeschaltet") return { status: "free", label: access };
  if (billing === "active") return plain("paying");
  if (billing === "demo_free") return { status: "free", label: "Demo oder Test" };
  if (isGrantableAccountWorkspace(workspace) && account) return plain(account.email_confirmed_at ? "waiting" : "unconfirmed");
  return { status: "other", label: billing ? getBillingStatusLabel(billing) : CUSTOMER_STATUS_LABELS.other };
}

export function buildCustomerList(
  accounts: AdminRegisteredUser[],
  workspaces: AdminBillingWorkspace[],
  members: Pick<AdminBillingMember, "workspace_id" | "user_id">[],
  { workspacesComplete, membersComplete, now = new Date() }: { workspacesComplete: boolean; membersComplete: boolean; now?: Date },
): Customer[] {
  const accountsById = new Map(accounts.map((account) => [account.id, account]));
  const owners = new Set(workspaces.map((workspace) => workspace.owner_user_id));
  const workspacesById = new Map(workspaces.map((workspace) => [workspace.id, workspace]));
  const teams = new Map<string, AdminBillingWorkspace[]>();
  for (const member of members) {
    const workspace = workspacesById.get(member.workspace_id);
    if (workspace) teams.set(member.user_id, [...(teams.get(member.user_id) ?? []), workspace]);
  }
  // An account may own a Workspace that is missing from an incomplete list.
  const memberOf = (account: AdminRegisteredUser) => workspacesComplete ? teams.get(account.id) ?? [] : [];
  const row = (account: AdminRegisteredUser | null, workspace: AdminBillingWorkspace | null, teamOf: AdminBillingWorkspace[] = []): Customer => ({
    key: workspace?.id ?? account?.id ?? "",
    account,
    workspace,
    memberOf: teamOf,
    ...describe(account, workspace, teamOf.length > 0, workspacesComplete && membersComplete, now),
  });
  const since = (customer: Customer) => Date.parse(customer.account?.created_at ?? customer.workspace?.created_at ?? "") || 0;
  return [
    ...workspaces.map((workspace) => row(accountsById.get(workspace.owner_user_id ?? "") ?? null, workspace)),
    ...accounts.filter((account) => !owners.has(account.id)).map((account) => row(account, null, memberOf(account))),
  ].sort((left, right) => Number(right.status === "waiting") - Number(left.status === "waiting") || since(right) - since(left));
}

/** A new grant turns an account row into a Workspace row; both ids find it. */
export function findCustomer(customers: Customer[], id: string | undefined) {
  if (!id) return null;
  return customers.find((customer) => customer.key === id) ?? customers.find((customer) => customer.account?.id === id) ?? null;
}

/** A customer chooses the own name; direction marks and wide gaps in it must not fake what the admin reads. */
export function readableText(value: string): string {
  const text = value
    .replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu, "")
    // Invisible characters next to a gap belong to the gap; elsewhere, as in an emoji, they stay.
    .replace(/[\s\u2800\p{Default_Ignorable_Code_Point}]+/gu, (run) => /[\s\u115F\u1160\u2800\u3164\uFFA0]/u.test(run) ? " " : run)
    .trim();
  return /^\p{Default_Ignorable_Code_Point}*$/u.test(text) ? "" : text;
}

export const normalizeCustomerSearch = (value: string) =>
  value.normalize("NFD").replace(/[\p{M}\p{Default_Ignorable_Code_Point}]/gu, "").replace(/\u2800/gu, " ").toLowerCase().trim();

export function customerSearchText(customer: Customer, members: AdminBillingMember[]) {
  const team = customer.workspace ? members.filter((member) => member.workspace_id === customer.workspace?.id) : [];
  return normalizeCustomerSearch([
    customer.account?.display_name,
    customer.account?.email,
    customer.workspace?.name,
    customer.workspace?.id,
    ...customer.memberOf.map((workspace) => workspace.name),
    ...team.flatMap((member) => [member.display_name, member.email]),
  ].filter(Boolean).join(" "));
}

/** Team members are no customers: they only appear under their own filter and in a search. */
export function filterCustomers<Row extends { status: CustomerStatus; search: string }>(rows: Row[], query: string, status: CustomerStatus | "all"): Row[] {
  const words = normalizeCustomerSearch(query).split(/\s+/u).filter(Boolean);
  return rows.filter((row) => (status === "all" ? row.status !== "team" || words.length > 0 : row.status === status) && words.every((word) => row.search.includes(word)));
}

/** One page of matches. An opened customer stays only while it matches, so nobody acts on the wrong one. */
export function visibleCustomers<Row extends { key: string }>(matches: Row[], limit: number, selectedKey: string | null): Row[] {
  const shown = matches.slice(0, limit);
  const selected = matches.find((row) => row.key === selectedKey);
  return selected && !shown.includes(selected) ? [selected, ...shown] : shown;
}
