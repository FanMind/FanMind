import type { FanMindLanguage } from "@/lib/fanmindCopy";
import type { CampaignRow } from "@/lib/campaignData";
import { CAMPAIGN_LIMITS } from "@/lib/campaigns.mjs";
import dashboardStyles from "../dashboard/dashboard.module.css";
import { audienceLabel, audienceOptions } from "./CampaignFrame";
import { saveCampaign, startCampaign } from "./actions";
import styles from "./campaigns.module.css";

/** Creates a draft, or changes the given one. */
export function CampaignForm({
  campaign,
  tags,
  locale,
}: {
  campaign?: CampaignRow;
  tags: string[];
  locale: FanMindLanguage;
}) {
  const t = (de: string, en: string) => (locale === "en" ? en : de);
  return (
    <form action={campaign ? saveCampaign : startCampaign} className={styles.form}>
      <input name="lang" type="hidden" value={locale} />
      {campaign ? <input name="campaign_id" type="hidden" value={campaign.id} /> : null}
      <label>
        {t("Name (nur für dich)", "Name (only for you)")}
        <input
          defaultValue={campaign?.name}
          maxLength={CAMPAIGN_LIMITS.name}
          name="name"
          placeholder={t("z. B. Neues Video im Februar", "e.g. New video in February")}
          required
        />
      </label>
      <label>
        {t("Für wen?", "For whom?")}
        <select defaultValue={campaign?.audience ?? "all"} name="audience">
          {audienceOptions(tags, campaign?.audience ?? "").map((audience) => (
            <option key={audience} value={audience}>
              {audienceLabel(audience, locale)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Text", "Text")}
        <textarea
          defaultValue={campaign?.message}
          maxLength={CAMPAIGN_LIMITS.message}
          name="message"
          placeholder={t("Hallo {Vorname}, ...", "Hi {first name}, ...")}
          required
          rows={6}
        />
      </label>
      <p className={styles.note}>
        {t(
          "{Vorname} oder {Name} ersetzt FanMind bei jedem Fan durch seinen Namen.",
          "FanMind replaces {first name} or {name} with the name of each fan.",
        )}
      </p>
      <div>
        <button className={dashboardStyles.primaryButton} type="submit">
          {campaign ? t("Entwurf speichern", "Save draft") : t("Entwurf anlegen", "Create draft")}
        </button>
      </div>
    </form>
  );
}
