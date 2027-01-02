import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getAudience,
  getCampaign,
  getRecipients,
  isCampaignId,
  releaseCheck,
  type CampaignFan,
  type CampaignRow,
  type RecipientRow,
} from "@/lib/campaignData";
import { CAMPAIGN_LIMITS, needsRest, personalize, unknownPlaceholders } from "@/lib/campaigns.mjs";
import { formatPlatformLabel } from "@/lib/contactPlatform";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { wt } from "@/lib/workspaceCopy";
import { localizedWorkspaceHref } from "@/lib/workspaceNavigation";
import dashboardStyles from "../../dashboard/dashboard.module.css";
import { ConfirmSubmitButton } from "../../fans/ConfirmSubmitButton";
import { getAvailableFanTags } from "../../fans/filtering.mjs";
import { approveCampaign, closeCampaign, copyCampaign, markRecipient, removeCampaign } from "../actions";
import { CampaignForm } from "../CampaignForm";
import { audienceLabel, CampaignFrame, LoadError, loadCampaignContext, statusLabel, type CampaignSearch } from "../CampaignFrame";
import styles from "../campaigns.module.css";
import { CopyMessage } from "./CopyMessage";

export { generateAccountMetadata as generateMetadata } from "../../settings/accountMetadata";

/** Enough for one sitting; the next fans follow as soon as these are handled. */
const OPEN_FANS_SHOWN = 10;

const channels = (fan: CampaignFan, locale: FanMindLanguage) =>
  [...new Set(fan.contacts.map(({ source_platform }) => wt(locale, formatPlatformLabel(source_platform ?? "manual"))))].join(", ");

export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: CampaignSearch;
}) {
  if (!showUnfinished.campaigns) notFound();
  const { id } = await params;
  if (!isCampaignId(id)) notFound();
  const context = await loadCampaignContext(searchParams);
  const { locale, workspace, fans } = context;
  const t = (de: string, en: string) => (locale === "en" ? en : de);
  const campaign = await getCampaign(workspace.id, id);
  if (campaign === undefined) notFound();
  const recipients = campaign && campaign.status !== "draft" ? await getRecipients(workspace.id, id) : [];

  return (
    <CampaignFrame context={context} title={campaign?.name ?? t("Kampagne", "Campaign")}>
      <p>
        <Link className={styles.back} href={localizedWorkspaceHref("/campaigns", locale)}>
          {t("← Alle Kampagnen", "← All campaigns")}
        </Link>
      </p>
      {!campaign || !recipients || !fans ? (
        <LoadError locale={locale} />
      ) : (
        <>
          {campaign.status === "draft" ? (
            <Draft campaign={campaign} fans={fans} locale={locale} workspaceId={workspace.id} />
          ) : (
            <Released campaign={campaign} fans={fans} locale={locale} recipients={recipients} />
          )}
          <section className={`${dashboardStyles.moduleCard} ${styles.actions}`} aria-label={t("Weitere Schritte", "More steps")}>
            <form action={copyCampaign}>
              <Ids campaign={campaign} locale={locale} />
              <button className={dashboardStyles.secondaryButton} type="submit">
                {t("Als Vorlage verwenden", "Use as template")}
              </button>
            </form>
            {campaign.status !== "draft" ? (
              <form action={closeCampaign}>
                <Ids campaign={campaign} locale={locale} />
                <input name="closed" type="hidden" value={String(campaign.status === "released")} />
                <button className={dashboardStyles.secondaryButton} type="submit">
                  {campaign.status === "released" ? t("Abschließen", "Finish") : t("Wieder öffnen", "Reopen")}
                </button>
              </form>
            ) : null}
            <form action={removeCampaign}>
              <Ids campaign={campaign} locale={locale} />
              <ConfirmSubmitButton
                className={dashboardStyles.secondaryButton}
                question={t(
                  "Diese Kampagne endgültig löschen? Deine Fans und Nachrichten bleiben.",
                  "Delete this campaign for good? Your fans and messages stay.",
                )}
              >
                {t("Löschen", "Delete")}
              </ConfirmSubmitButton>
            </form>
          </section>
        </>
      )}
    </CampaignFrame>
  );
}

function Ids({ campaign, locale }: { campaign: CampaignRow; locale: FanMindLanguage }) {
  return (
    <>
      <input name="campaign_id" type="hidden" value={campaign.id} />
      <input name="lang" type="hidden" value={locale} />
    </>
  );
}

async function Draft({
  campaign,
  fans,
  locale,
  workspaceId,
}: {
  campaign: CampaignRow;
  fans: CampaignFan[];
  locale: FanMindLanguage;
  workspaceId: string;
}) {
  const t = (de: string, en: string) => (locale === "en" ? en : de);
  const audience = await getAudience(workspaceId, campaign.audience, fans);
  const unknown = unknownPlaceholders(campaign.message);
  const count = audience?.fans.length ?? 0;
  const example = audience?.fans[0];
  const problem = !audience
    ? t(
        "Diese Liste lässt sich gerade nicht ermitteln. Bitte wähle eine andere.",
        "This list cannot be determined right now. Please choose another one.",
      )
    : !campaign.message.trim()
      ? t("Es fehlt noch ein Text.", "The text is still missing.")
      : unknown.length
        ? t(`FanMind kennt diesen Platzhalter nicht: ${unknown.join(", ")}`, `FanMind does not know this placeholder: ${unknown.join(", ")}`)
        : !count
          ? t("Auf dieser Liste steht gerade kein Fan.", "There is no fan on this list right now.")
          : count > CAMPAIGN_LIMITS.fans
            ? t(
                `Das sind ${count} Fans. Möglich sind höchstens ${CAMPAIGN_LIMITS.fans}, bitte wähle eine kleinere Liste.`,
                `These are ${count} fans. At most ${CAMPAIGN_LIMITS.fans} are possible, please choose a smaller list.`,
              )
            : "";

  return (
    <>
      <section className={dashboardStyles.moduleCard} aria-labelledby="campaign-draft">
        <h2 id="campaign-draft">{t("1. Entwurf", "1. Draft")}</h2>
        <CampaignForm
          campaign={campaign}
          key={campaign.updated_at}
          locale={locale}
          tags={getAvailableFanTags(fans.flatMap(({ contacts }) => contacts))}
        />
      </section>
      <section className={dashboardStyles.moduleCard} aria-labelledby="campaign-release">
        <h2 id="campaign-release">{t("2. Prüfen und freigeben", "2. Check and release")}</h2>
        {audience ? (
          <p className={styles.note}>
            {audienceLabel(campaign.audience, locale)}: <strong>{count === 1 ? t("1 Fan", "1 fan") : t(`${count} Fans`, `${count} fans`)}</strong>
            {audience.resting
              ? t(
                  `. ${audience.resting} ausgelassen: pausiert oder „Nicht drängen“`,
                  `. ${audience.resting} left out: paused or “Do not push”`,
                )
              : ""}
            .
          </p>
        ) : null}
        {audience && count ? (
          <details className={styles.names}>
            <summary>{t("Fans ansehen", "Show fans")}</summary>
            <ul>
              {audience.fans.map((fan) => (
                <li key={fan.key}>
                  {fan.name || t("Unbenannter Fan", "Unnamed fan")} ({channels(fan, locale)})
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        {problem ? (
          <p className={styles.problem}>
            <strong>{problem}</strong>
          </p>
        ) : example && audience ? (
          <>
            <p className={styles.note}>{t("So sieht die Nachricht beim ersten Fan aus:", "This is the message for the first fan:")}</p>
            <blockquote className={styles.preview}>{personalize(campaign.message, example.contact.display_name)}</blockquote>
            <form action={approveCampaign} className={styles.form}>
              <Ids campaign={campaign} locale={locale} />
              <input name="check" type="hidden" value={releaseCheck(campaign, audience.fans)} />
              <label className={styles.confirm}>
                <input name="confirmed" required type="checkbox" value="yes" />
                <span>
                  {t(
                    "Ich habe Text und Fans geprüft. Diese Fans möchten solche Nachrichten von mir bekommen.",
                    "I have checked the text and the fans. These fans want to get messages like this from me.",
                  )}
                </span>
              </label>
              <div>
                <button className={dashboardStyles.primaryButton} type="submit">
                  {t("Kampagne freigeben", "Release campaign")}
                </button>
              </div>
              <p className={styles.note}>
                {t(
                  "Danach sind Text und Fans fest. Gesendet wird dabei nichts.",
                  "After that the text and the fans are fixed. Nothing is sent.",
                )}
              </p>
            </form>
          </>
        ) : null}
      </section>
    </>
  );
}

function Released({
  campaign,
  fans,
  locale,
  recipients,
}: {
  campaign: CampaignRow;
  fans: CampaignFan[];
  locale: FanMindLanguage;
  recipients: RecipientRow[];
}) {
  const t = (de: string, en: string) => (locale === "en" ? en : de);
  const fanOf = new Map(fans.flatMap((fan) => fan.contacts.map(({ id }) => [id, fan] as const)));
  const rows = recipients
    .map((recipient) => ({ recipient, fan: fanOf.get(recipient.contact_id) }))
    .sort((left, right) => (left.fan?.name ?? "").localeCompare(right.fan?.name ?? "", "de"));
  const handled = rows.filter(({ recipient }) => recipient.status !== "open");
  const open = rows.filter(({ recipient }) => recipient.status === "open");
  // Archived meanwhile, or the fan wants no push any more.
  const ready = open.flatMap(({ recipient, fan }) => (fan && !needsRest(fan) ? [{ recipient, fan }] : []));
  const leftOut = open.length - ready.length;
  const done = handled.filter(({ recipient }) => recipient.status === "done").length;
  const isOpen = campaign.status === "released";

  return (
    <>
      <section className={dashboardStyles.moduleCard} aria-labelledby="campaign-state">
        <h2 id="campaign-state">{statusLabel(campaign.status, locale)}</h2>
        <p className={styles.note}>
          {audienceLabel(campaign.audience, locale)}.{" "}
          {t(
            `${done} von ${rows.length} gesendet, ${handled.length - done} übersprungen, ${ready.length} offen.`,
            `${done} of ${rows.length} sent, ${handled.length - done} skipped, ${ready.length} open.`,
          )}
          {leftOut
            ? t(
                ` ${leftOut} ausgelassen: archiviert, pausiert oder „Nicht drängen“.`,
                ` ${leftOut} left out: archived, paused or “Do not push”.`,
              )
            : ""}
        </p>
        <progress
          aria-label={t("Bearbeitete Fans", "Handled fans")}
          className={styles.progress}
          max={rows.length || 1}
          value={handled.length}
        />
      </section>

      <section className={dashboardStyles.moduleCard} aria-labelledby="campaign-fans">
        <h2 id="campaign-fans">{t("Nachrichten", "Messages")}</h2>
        {isOpen && ready.length ? (
          <p className={styles.note}>
            {t(
              "Text kopieren, Fan öffnen, selbst senden und hier als gesendet markieren. Manche Kanäle erlauben Nachrichten nur kurz nach der letzten Nachricht des Fans.",
              "Copy the text, open the fan, send it yourself and mark it as sent here. Some channels allow messages only shortly after the last message of the fan.",
            )}
          </p>
        ) : null}
        {isOpen ? (
          ready.length ? (
            <ul className={styles.messages}>
              {ready.slice(0, OPEN_FANS_SHOWN).map(({ recipient, fan }) => (
                <li key={recipient.id}>
                  <h3>
                    {fan.name || t("Unbenannter Fan", "Unnamed fan")} <small>{channels(fan, locale)}</small>
                  </h3>
                  <CopyMessage
                    href={localizedWorkspaceHref(`/fans/${fan.contact.id}?focus=reply`, locale)}
                    locale={locale}
                    message={personalize(campaign.message, fan.contact.display_name)}
                    name={fan.name}
                  />
                  <form action={markRecipient} className={styles.actions}>
                    <Ids campaign={campaign} locale={locale} />
                    <input name="recipient_id" type="hidden" value={recipient.id} />
                    <button className={dashboardStyles.primaryButton} name="status" type="submit" value="done">
                      {t("Ist gesendet", "Is sent")}
                    </button>
                    <button className={dashboardStyles.secondaryButton} name="status" type="submit" value="skipped">
                      {t("Überspringen", "Skip")}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.note}>
              {t("Alle Fans sind bearbeitet. Du kannst die Kampagne abschließen.", "All fans are handled. You can finish the campaign.")}
            </p>
          )
        ) : null}
        {isOpen && ready.length > OPEN_FANS_SHOWN ? (
          <p className={styles.note}>
            {t(`${ready.length - OPEN_FANS_SHOWN} weitere folgen danach.`, `${ready.length - OPEN_FANS_SHOWN} more follow after that.`)}
          </p>
        ) : null}
        {handled.length ? (
          <details className={styles.names} open={!isOpen}>
            <summary>{t("Schon bearbeitet", "Already handled")}</summary>
            <ul>
              {handled.map(({ recipient, fan }) => (
                <li key={recipient.id}>
                  <span>
                    {fan ? fan.name || t("Unbenannter Fan", "Unnamed fan") : t("Archivierter Fan", "Archived fan")}:{" "}
                    {recipient.status === "done" ? t("gesendet", "sent") : t("übersprungen", "skipped")}
                  </span>
                  {isOpen ? (
                    <form action={markRecipient}>
                      <Ids campaign={campaign} locale={locale} />
                      <input name="recipient_id" type="hidden" value={recipient.id} />
                      <button className={styles.undo} name="status" type="submit" value="open">
                        {t("Zurücknehmen", "Undo")}
                      </button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>
    </>
  );
}
