import Link from "next/link";
import { setFreeAccessAiLimitAction } from "@/app/admin/gutscheine/actions";
import { SEEN_ACCESS_FIELD, accessState } from "@/lib/adminAccessLock";
import { getWorkspaceContactCount, isInternalTestWorkspace, listAdminBillingMembers, type AdminBillingMember, type AdminBillingWorkspace } from "@/lib/adminBilling";
import { CUSTOMER_STATUS_LABELS, customerSearchText, findCustomer, isGrantableAccountWorkspace, readableText, type Customer, type CustomerStatus } from "@/lib/adminCustomerList";
import { isAdminCrmAccessWorkspace } from "@/lib/adminCrmAccessPolicy.mjs";
import { FREE_ACCESS_MAX_MONTHLY_AI_USD, FREE_ACCESS_MONTHLY_AI_USD_CENTS, freeAccessMonthlyAiCents, isFreeAccessCodesEnabled } from "@/lib/freeAccessCodePolicy.mjs";
import { ConfirmedAction } from "./ConfirmedAction";
import { CustomerList } from "./CustomerList";
import buttons from "./adminBilling.module.css";
import styles from "./adminCustomers.module.css";

type PlanLabel = (workspace: AdminBillingWorkspace) => string;
type Notice = { ok: boolean; text: string } | null;

function date(value?: string | null) {
  return value ? new Date(value).toLocaleDateString("de-AT", { timeZone: "Europe/Vienna" }) : "—";
}

const customerName = ({ account, workspace }: Customer) =>
  readableText(workspace?.name || "") || readableText(account?.display_name || "") || account?.email || "Ohne Namen";

/** Our own tests, not a customer whom the admin gave free access. */
const isInternalTest = ({ workspace }: Customer) => isInternalTestWorkspace(workspace) && !isAdminCrmAccessWorkspace(workspace);

function NoticeLine({ notice }: { notice: Notice }) {
  return notice ? <p role="status" className={styles.notice} data-tone={notice.ok ? "ok" : "bad"}>{notice.text}</p> : null;
}

/** What this page shows, so that the server can refuse when somebody changed the access meanwhile. */
const SeenAccess = ({ workspace }: { workspace: AdminBillingWorkspace | null }) => <input type="hidden" name={SEEN_ACCESS_FIELD} value={accessState(workspace)} />;

function FreeAccess({ userId, workspace }: { userId: string; workspace: AdminBillingWorkspace | null }) {
  const action = `/api/admin/billing/users/${userId}/crm-access`;
  return (
    <>
      <form action={action} method="post"><input type="hidden" name="mode" value="permanent" /><SeenAccess workspace={workspace} /><button className={buttons.buttonPrimary}>Dauerhaft kostenlos</button></form>
      <form action={action} method="post" className={styles.field}>
        <input type="hidden" name="mode" value="temporary" />
        <SeenAccess workspace={workspace} />
        <label>Kostenlos bis<input name="expires_at" type="date" required /></label>
        <button className={buttons.buttonSecondary}>Befristet kostenlos</button>
      </form>
    </>
  );
}

function CustomerActions({ customer }: { customer: Customer }) {
  const { account, workspace, status } = customer;
  const ownerId = account?.id ?? workspace?.owner_user_id;
  const who = { name: customerName(customer), email: account?.email ?? null };
  if (status === "team") {
    return (
      <div className={styles.actions}>
        {customer.memberOf.map((team) => <Link key={team.id} className={buttons.buttonSecondary} href={`/admin/billing/workspaces/${team.id}`}>Arbeitsbereich „{team.name || "Ohne Namen"}“ öffnen</Link>)}
      </div>
    );
  }
  if (status === "unknown") return <p>Der Zugang ist gerade nicht abrufbar. Bitte lade die Seite später neu.</p>;
  if (workspace && isAdminCrmAccessWorkspace(workspace) && ownerId) {
    return (
      <div className={styles.actions}>
        <FreeAccess userId={ownerId} workspace={workspace} />
        {isFreeAccessCodesEnabled() ? <p className={styles.hint}>Freischalten und Verlängern setzen die KI-Grenze wieder auf {FREE_ACCESS_MONTHLY_AI_USD_CENTS / 100} US-Dollar im Monat.</p> : null}
        {isFreeAccessCodesEnabled() ? (
          <form action={setFreeAccessAiLimitAction} className={styles.field}>
            <input type="hidden" name="workspaceId" value={workspace.id} />
            <SeenAccess workspace={workspace} />
            <label>KI in $ pro Monat<input name="usd" type="number" min={0} max={FREE_ACCESS_MAX_MONTHLY_AI_USD} step={1} required defaultValue={freeAccessMonthlyAiCents(workspace.test_access_flags) / 100} /></label>
            <button className={buttons.buttonSecondary}>KI-Grenze speichern</button>
          </form>
        ) : null}
        {workspace.billing_status === "manual_suspended" ? null : (
          <ConfirmedAction who={who} label="Zugang sperren" yes="Ja, sperren" question="Die Person kommt danach nicht mehr in FanMind. Ihre Daten bleiben erhalten." action={`/api/admin/billing/users/${ownerId}/crm-access`}>
            <input type="hidden" name="mode" value="blocked" />
          </ConfirmedAction>
        )}
      </div>
    );
  }
  if (!workspace || isGrantableAccountWorkspace(workspace)) {
    if (!account) return <p>Das Konto ist gerade nicht abrufbar. Bitte lade die Seite später neu.</p>;
    return account.email_confirmed_at
      ? <div className={styles.actions}><FreeAccess userId={account.id} workspace={workspace} /></div>
      : <p>Die Person muss zuerst ihre E-Mail-Adresse bestätigen.</p>;
  }
  const suspended = workspace.billing_status === "manual_suspended" || workspace.billing_status === "suspended";
  return (
    <div className={styles.actions}>
      <Link className={buttons.buttonPrimary} href={`/admin/billing/workspaces/${workspace.id}`}>{suspended ? "Öffnen und entsperren" : "Zahlungen und Vertrag"}</Link>
      {isInternalTestWorkspace(workspace) ? null : (
        <ConfirmedAction who={who} label="Als internen Testzugang freischalten" yes="Ja, freischalten" question="Der Arbeitsbereich wird kostenlos und gilt als interner Test." action={`/api/admin/billing/workspaces/${workspace.id}/internal-test`}><SeenAccess workspace={workspace} /></ConfirmedAction>
      )}
      {suspended ? null : (
        <ConfirmedAction who={who} label="Zugang sperren" yes="Ja, sperren" question="Die Person kommt danach nicht mehr in FanMind. Ihre Daten bleiben erhalten." action={`/api/admin/billing/workspaces/${workspace.id}/suspend`} />
      )}
    </div>
  );
}

async function CustomerDetail({ customer, planLabel, notice }: { customer: Customer; planLabel: PlanLabel; notice: Notice }) {
  const { account, workspace } = customer;
  const [fans, team] = workspace
    ? await Promise.all([getWorkspaceContactCount(workspace.id), listAdminBillingMembers(workspace.id)])
    : [null, { members: [] as AdminBillingMember[], complete: true, error: null }];
  const facts = [
    ["Angemeldet am", date(account?.created_at ?? workspace?.created_at)],
    ["Zuletzt angemeldet", date(account?.last_sign_in_at)],
    ["E-Mail", account ? account.email_confirmed_at ? "Bestätigt" : "Nicht bestätigt" : "Gerade nicht abrufbar"],
    ...(workspace ? [
      ["Paket", planLabel(workspace)],
      ...(isInternalTest(customer) ? [["Art", "Interner Testzugang"]] : []),
      ["Fans", fans === null ? "Gerade nicht abrufbar" : String(fans)],
      ...(workspace.test_access_flags?.temporary_processing_access ? [["Kostenlos bis", date(workspace.test_access_flags.temporary_processing_access_expires_at)]] : []),
      ["Notiz", workspace.billing_admin_note || "Keine"],
    ] : []),
  ];
  return (
    <div className={styles.detail}>
      <NoticeLine notice={notice} />
      <CustomerActions customer={customer} />
      <dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {team.error ? <p>{team.error}</p> : null}
      {team.complete || team.error ? null : <p>Hier fehlen einige Teammitglieder.</p>}
      {team.members.length ? (
        <details className={styles.team}>
          <summary>Personen in diesem Arbeitsbereich ({team.members.length})</summary>
          <ul>
            {team.members.map((member) => (
              <li key={member.id}>
                <span><strong>{member.display_name ?? member.email ?? "Ohne Namen"}</strong><small>{member.email ?? (team.error ? "E-Mail gerade nicht abrufbar" : "E-Mail nicht hinterlegt")} · {member.role === "owner" ? "Inhaber" : member.role ?? "Mitglied"} · seit {date(member.created_at)}</small></span>
                {member.user_id === account?.id && account.email_confirmed_at ? <small>E-Mail bestätigt</small> : (
                  <form action={`/api/admin/billing/users/${member.user_id}/confirm-email`} method="post"><button className={buttons.buttonSecondary}>E-Mail als bestätigt setzen</button></form>
                )}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {workspace ? <Link href={`/admin/billing/workspaces/${workspace.id}`}>Alle Angaben zu diesem Kunden</Link> : null}
    </div>
  );
}

export function AdminCustomers({ customers, members, membersComplete, errors, complete, selectedId, status, notice, planLabel }: {
  customers: Customer[];
  members: AdminBillingMember[];
  membersComplete: boolean;
  errors: string[];
  complete: boolean;
  selectedId?: string;
  status?: string;
  notice: Notice;
  planLabel: PlanLabel;
}) {
  const selected = findCustomer(customers, selectedId);
  return (
    <section className={styles.card} aria-labelledby="customers-title">
      <div className={styles.head}>
        <h2 id="customers-title">Kunden</h2>
        <Link className={buttons.buttonSecondary} href="/register">Neuen Kunden anlegen</Link>
      </div>
      {selected ? null : <NoticeLine notice={notice} />}
      {errors.map((error) => <p key={error} className={styles.notice}>{error}</p>)}
      {complete || errors.length ? null : <p className={styles.notice}>Es sind sehr viele Kunden. Hier und in der Suche fehlen einige davon.</p>}
      {membersComplete || errors.length ? null : <p className={styles.notice}>Es sind sehr viele Teammitglieder. Bei manchen Konten ist deshalb unklar, ob sie zu einem Team gehören.</p>}
      {customers.length ? (
        <CustomerList
          rows={customers.map((customer) => ({
            key: customer.key,
            name: customerName(customer),
            email: customer.account?.email ?? "E-Mail gerade nicht abrufbar",
            plan: customer.status === "team" ? `Team von ${customer.memberOf.map((team) => team.name || "Ohne Namen").join(", ")}` : customer.workspace ? `${planLabel(customer.workspace)}${isInternalTest(customer) && customer.status !== "free" ? " · interner Test" : ""}` : "Noch kein Paket",
            since: `seit ${date(customer.account?.created_at ?? customer.workspace?.created_at)}`,
            status: customer.status,
            label: isInternalTest(customer) && customer.status === "free" ? "Interner Testzugang" : customer.label,
            search: customerSearchText(customer, members),
          }))}
          // An opened customer must not be hidden by a filter of the address.
          initialStatus={selected ? selected.status === "team" ? "team" : "all" : status && Object.hasOwn(CUSTOMER_STATUS_LABELS, status) ? status as CustomerStatus : "all"}
          selectedKey={selected?.key ?? null}
          detail={selected ? <CustomerDetail customer={selected} planLabel={planLabel} notice={notice} /> : null}
        />
      ) : errors.length ? null : <p>Noch keine Kunden.</p>}
    </section>
  );
}
