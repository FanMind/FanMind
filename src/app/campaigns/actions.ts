"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import {
  createCampaign,
  deleteCampaign,
  getAudience,
  getCampaign,
  getCampaignFans,
  isCampaignId,
  releaseCampaign,
  releaseCheck,
  setCampaignClosed,
  setRecipientStatus,
  updateDraft,
} from "@/lib/campaignData";
import { CAMPAIGN_LIMITS, parseAudience, unknownPlaceholders } from "@/lib/campaigns.mjs";
import { freshAddress } from "@/lib/freshAddress";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { requireActiveAuthorizedWorkspace } from "@/lib/workspaceAuthorization";

const value = (formData: FormData, key: string) => {
  const entry = formData.get(key);
  return typeof entry === "string" ? entry.trim() : "";
};

function back(formData: FormData, path: string, notice: string, hash = ""): never {
  const query = new URLSearchParams({ notice });
  if (value(formData, "lang") === "en") query.set("lang", "en");
  revalidatePath("/campaigns");
  redirect(freshAddress(`${path}?${query}${hash}`));
}

/** Only the owner of an active Workspace, and only once campaigns are switched on. */
async function ownerWorkspace() {
  if (!showUnfinished.campaigns) notFound();
  return (await requireActiveAuthorizedWorkspace()).workspace.id;
}

async function context(formData: FormData) {
  const workspaceId = await ownerWorkspace();
  const id = value(formData, "campaign_id");
  if (!isCampaignId(id)) back(formData, "/campaigns", "campaign_failed");
  return { workspaceId, id, path: `/campaigns/${id}` };
}

function readDraft(formData: FormData) {
  const name = value(formData, "name");
  const message = value(formData, "message").replace(/\r\n?/gu, "\n");
  const audience = parseAudience(value(formData, "audience"));
  const valid =
    name && name.length <= CAMPAIGN_LIMITS.name && message.length <= CAMPAIGN_LIMITS.message && audience;
  return valid ? { name, message, audience } : null;
}

export async function startCampaign(formData: FormData) {
  const workspaceId = await ownerWorkspace();
  const draft = readDraft(formData);
  if (!draft) back(formData, "/campaigns", "campaign_input_failed");
  const id = await createCampaign(workspaceId, draft);
  if (!id) back(formData, "/campaigns", "campaign_failed");
  back(formData, `/campaigns/${id}`, "campaign_created");
}

export async function saveCampaign(formData: FormData) {
  const { workspaceId, id, path } = await context(formData);
  const draft = readDraft(formData);
  if (!draft) back(formData, path, "campaign_input_failed");
  back(formData, path, (await updateDraft(workspaceId, id, draft)) ? "campaign_saved" : "campaign_failed");
}

/** An earlier campaign is the template: the same text as a new draft. */
export async function copyCampaign(formData: FormData) {
  const { workspaceId, id, path } = await context(formData);
  const campaign = await getCampaign(workspaceId, id);
  if (!campaign) back(formData, path, "campaign_failed");
  const suffix = value(formData, "lang") === "en" ? " (copy)" : " (Kopie)";
  const copy = await createCampaign(workspaceId, {
    name: `${campaign.name.slice(0, CAMPAIGN_LIMITS.name - suffix.length)}${suffix}`,
    message: campaign.message,
    audience: campaign.audience,
  });
  if (!copy) back(formData, path, "campaign_failed");
  back(formData, `/campaigns/${copy}`, "campaign_copied");
}

/** Releases exactly the text and the fans that the owner saw on the page. */
export async function approveCampaign(formData: FormData) {
  const { workspaceId, id, path } = await context(formData);
  const campaign = await getCampaign(workspaceId, id);
  if (!campaign || campaign.status !== "draft") back(formData, path, "campaign_failed");
  if (!campaign.message.trim() || unknownPlaceholders(campaign.message).length || value(formData, "confirmed") !== "yes") {
    back(formData, path, "campaign_input_failed");
  }
  const fans = await getCampaignFans(workspaceId);
  const audience = fans && (await getAudience(workspaceId, campaign.audience, fans));
  if (!audience) back(formData, path, "campaign_failed");
  if (!audience.fans.length || audience.fans.length > CAMPAIGN_LIMITS.fans) {
    back(formData, path, "campaign_input_failed");
  }
  if (releaseCheck(campaign, audience.fans) !== value(formData, "check")) {
    back(formData, path, "campaign_changed_failed");
  }
  const released = await releaseCampaign(workspaceId, campaign, audience.fans);
  back(formData, path, released ? "campaign_released" : "campaign_failed");
}

export async function markRecipient(formData: FormData) {
  const { workspaceId, id, path } = await context(formData);
  const recipient = value(formData, "recipient_id");
  const status = value(formData, "status");
  if (!isCampaignId(recipient) || (status !== "open" && status !== "done" && status !== "skipped")) {
    back(formData, path, "campaign_failed");
  }
  const saved = await setRecipientStatus(workspaceId, id, recipient, status);
  back(formData, path, saved ? "campaign_recipient_saved" : "campaign_failed", "#campaign-fans");
}

export async function closeCampaign(formData: FormData) {
  const { workspaceId, id, path } = await context(formData);
  const closed = value(formData, "closed") === "true";
  const saved = await setCampaignClosed(workspaceId, id, closed);
  back(formData, path, saved ? (closed ? "campaign_closed" : "campaign_reopened") : "campaign_failed");
}

export async function removeCampaign(formData: FormData) {
  const { workspaceId, id, path } = await context(formData);
  if (!(await deleteCampaign(workspaceId, id))) back(formData, path, "campaign_failed");
  back(formData, "/campaigns", "campaign_deleted");
}
