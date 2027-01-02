import Link from "next/link";
import { notFound } from "next/navigation";
import { getCampaigns, getRecipients } from "@/lib/campaignData";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { localizedWorkspaceHref } from "@/lib/workspaceNavigation";
import { getAvailableFanTags } from "../fans/filtering.mjs";
import dashboardStyles from "../dashboard/dashboard.module.css";
import { CampaignForm } from "./CampaignForm";
import { audienceLabel, CampaignFrame, LoadError, loadCampaignContext, statusLabel, type CampaignSearch } from "./CampaignFrame";
import styles from "./campaigns.module.css";

export { generateAccountMetadata as generateMetadata } from "../settings/accountMetadata";

export default async function CampaignsPage({ searchParams }: { searchParams?: CampaignSearch }) {
  if (!showUnfinished.campaigns) notFound();
  const context = await loadCampaignContext(searchParams);
  const { locale, workspace, fans } = context;
  const t = (de: string, en: string) => (locale === "en" ? en : de);
  const [campaigns, recipients] = await Promise.all([getCampaigns(workspace.id), getRecipients(workspace.id)]);
  const progress = new Map<string, { done: number; all: number }>();
  for (const { campaign_id: id, status } of recipients ?? []) {
    const entry = progress.get(id) ?? { done: 0, all: 0 };
    entry.all += 1;
    if (status !== "open") entry.done += 1;
    progress.set(id, entry);
  }

  return (
    <CampaignFrame context={context} title={t("Kampagnen", "Campaigns")}>
      {!campaigns || !recipients || !fans ? (
        <LoadError locale={locale} />
      ) : (
        <>
          <section className={dashboardStyles.moduleCard} aria-labelledby="campaign-list">
            <h2 id="campaign-list">{t("Deine Kampagnen", "Your campaigns")}</h2>
            {campaigns.length ? (
              <ul className={styles.list}>
                {campaigns.map((campaign) => {
                  const count = progress.get(campaign.id);
                  return (
                    <li key={campaign.id}>
                      <Link href={localizedWorkspaceHref(`/campaigns/${campaign.id}`, locale)}>{campaign.name}</Link>
                      <span>{audienceLabel(campaign.audience, locale)}</span>
                      <span>
                        {statusLabel(campaign.status, locale)}
                        {campaign.status !== "draft" && count
                          ? t(`, ${count.done} von ${count.all} bearbeitet`, `, ${count.done} of ${count.all} handled`)
                          : ""}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={styles.note}>
                {t("Noch keine Kampagne. Lege unten deinen ersten Entwurf an.", "No campaign yet. Create your first draft below.")}
              </p>
            )}
          </section>
          <section className={dashboardStyles.moduleCard} aria-labelledby="campaign-new">
            <h2 id="campaign-new">{t("Neue Kampagne", "New campaign")}</h2>
            <CampaignForm
              locale={locale}
              tags={getAvailableFanTags(fans.flatMap(({ contacts }) => contacts))}
            />
          </section>
        </>
      )}
    </CampaignFrame>
  );
}
