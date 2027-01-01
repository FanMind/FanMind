"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  getSupabaseHeaders,
  getSupabaseRestUrl,
} from "@/lib/supabase/config";
import { freshAddress } from "@/lib/freshAddress";
import { requireContactInActiveAuthorizedWorkspace } from "@/lib/workspaceAuthorization";
import { CONFIRMED_CHAT_LEARNING_SCHEMA_STATE } from "@/lib/dataDisclosureMetaExport";
import { verifyConfirmedChatLearningContactDeletion } from "@/lib/confirmedChatLearningDeletionVerification.mjs";
import {
  isArchived,
  loadWorkspaceContactLinks,
  planContactDeletion,
} from "@/lib/contactDeletionScope.mjs";
import { runManualSave, type ManualSaveState } from "../manualSave";

const MEMORY_TYPES = new Set(["note", "preference", "promise"]);
const IMPORTANCE_LEVELS = new Set(["low", "normal", "high"]);

function formValue(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

/** Contact ids of a hidden form field. */
function idList(formData: FormData, name: string): string[] {
  return formValue(formData, name)
    .split(",")
    .filter((id) => /^[A-Za-z0-9-]{1,64}$/u.test(id))
    .slice(0, 500);
}

function localeFromForm(formData: FormData): "de" | "en" {
  return formValue(formData, "lang") === "en" ? "en" : "de";
}

function contactPath(
  contactId: string,
  locale: "de" | "en",
  notice: string,
  hash = "contact-knowledge",
): string {
  const params = new URLSearchParams({ notice });
  if (locale === "en") params.set("lang", "en");
  return freshAddress(`/fans/${encodeURIComponent(contactId)}?${params.toString()}#${hash}`);
}

/** The contact page hands these ids to the next attempt, which checks them again. */
function retryPath(
  contactId: string,
  locale: "de" | "en",
  notice: string,
  unverified: string[],
): string {
  const path = contactPath(contactId, locale, notice);
  return unverified.length
    ? path.replace("#", `&unverified=${encodeURIComponent(unverified.join(","))}#`)
    : path;
}

function followupsPath(
  locale: "de" | "en",
  status: "open" | "completed",
  notice: string,
): string {
  const params = new URLSearchParams({
    notice,
    status: status === "completed" ? "done" : "open",
  });
  if (locale === "en") params.set("lang", "en");
  return `/followups?${params.toString()}`;
}

function serviceRoleKey(): string | null {
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
}

function isMissingPostgrestResource(status: number, payload: unknown): boolean {
  if (status !== 404 || !payload || typeof payload !== "object") return false;
  const code = String((payload as { code?: unknown }).code ?? "");
  const message = String((payload as { message?: unknown }).message ?? "").toLowerCase();
  return (
    code === "PGRST202" ||
    code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("could not find")
  );
}

async function legacyDeleteContactIfNoMetaQueueDependency(
  workspaceId: string,
  contactId: string,
  key: string,
): Promise<boolean> {
  const queueUrl = new URL(getSupabaseRestUrl("meta_conversation_catchup_jobs"));
  queueUrl.searchParams.set("workspace_id", `eq.${workspaceId}`);
  queueUrl.searchParams.set("contact_id", `eq.${contactId}`);
  queueUrl.searchParams.set("select", "id");
  queueUrl.searchParams.set("limit", "1");

  const queueResponse = await fetch(queueUrl, {
    headers: getSupabaseHeaders(key),
    cache: "no-store",
  }).catch(() => null);
  if (!queueResponse) return false;

  if (queueResponse.ok) {
    const rows = await queueResponse.json().catch(() => null);
    if (!Array.isArray(rows) || rows.length > 0) return false;
  } else {
    const payload = await queueResponse.json().catch(() => null);
    // PostgREST 12 passes on the database's undefined_table answer instead of
    // PGRST205. Only this exact queue table counts as absent.
    const undefinedQueueTable =
      queueResponse.status === 404 &&
      payload?.code === "42P01" &&
      (payload.message === 'relation "public.meta_conversation_catchup_jobs" does not exist' ||
        payload.message === 'relation "meta_conversation_catchup_jobs" does not exist');
    if (!undefinedQueueTable && !isMissingPostgrestResource(queueResponse.status, payload)) return false;
  }

  const contactUrl = new URL(getSupabaseRestUrl("contacts"));
  contactUrl.searchParams.set("id", `eq.${contactId}`);
  contactUrl.searchParams.set("workspace_id", `eq.${workspaceId}`);
  contactUrl.searchParams.set("select", "id,workspace_id");
  const response = await fetch(contactUrl, {
    method: "DELETE",
    headers: {
      ...getSupabaseHeaders(key),
      Prefer: "return=representation",
    },
    cache: "no-store",
  }).catch(() => null);
  if (!response?.ok) return false;
  const rows = await response.json().catch(() => null);
  return (
    Array.isArray(rows) &&
    rows.length === 1 &&
    rows[0]?.id === contactId &&
    rows[0]?.workspace_id === workspaceId
  );
}

async function mutateWorkspaceScopedEntry(input: {
  workspaceId: string;
  contactId: string;
  table: "memories" | "followups";
  entryId: string;
  entryLabel: string;
  method: "PATCH" | "DELETE";
  values?: Record<string, unknown>;
}): Promise<{ ok: boolean; error?: string }> {
  const key = serviceRoleKey();
  if (!key) {
    return {
      ok: false,
      error: `${input.entryLabel} kann nicht geändert werden: Serverberechtigung ist nicht konfiguriert.`,
    };
  }

  const url = new URL(getSupabaseRestUrl(input.table));
  url.searchParams.set("id", `eq.${input.entryId}`);
  url.searchParams.set("workspace_id", `eq.${input.workspaceId}`);
  url.searchParams.set("contact_id", `eq.${input.contactId}`);
  url.searchParams.set("select", "id");

  try {
    const response = await fetch(url, {
      method: input.method,
      headers: {
        ...getSupabaseHeaders(key),
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body:
        input.method === "PATCH"
          ? JSON.stringify(input.values ?? {})
          : undefined,
      cache: "no-store",
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `${input.entryLabel} konnte nicht geändert werden (${response.status}).`,
      };
    }

    const rows = (await response.json().catch(() => [])) as Array<{
      id?: string;
    }>;
    if (!rows.some((row) => row.id === input.entryId)) {
      return {
        ok: false,
        error: `${input.entryLabel} wurde im autorisierten Workspace nicht gefunden.`,
      };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : `${input.entryLabel} konnte nicht geändert werden.`,
    };
  }
}

export async function updateManualMemory(
  _previousState: ManualSaveState,
  formData: FormData,
): Promise<ManualSaveState> {
  return runManualSave("knowledge_update_failed", async () => {
    const contactId = formValue(formData, "contact_id");
    const memoryId = formValue(formData, "memory_id");
    const content = formValue(formData, "content").slice(0, 4000);
    const rawImportance = formValue(formData, "importance");
    const rawType = formValue(formData, "type");

    if (!contactId || !memoryId || !content) {
      return { ok: false, code: "knowledge_update_invalid" };
    }

    const { workspace } =
      await requireContactInActiveAuthorizedWorkspace(contactId);
    const importance = IMPORTANCE_LEVELS.has(rawImportance)
      ? rawImportance
      : "normal";
    const type = MEMORY_TYPES.has(rawType) ? rawType : "note";
    const result = await mutateWorkspaceScopedEntry({
      table: "memories",
      entryId: memoryId,
      entryLabel: "Kontaktwissen",
      workspaceId: workspace.id,
      contactId,
      method: "PATCH",
      values: { content, importance, type },
    });

    if (!result.ok) return { ok: false, code: "knowledge_update_failed" };

    revalidatePath(`/fans/${contactId}`);
    revalidatePath("/dashboard");
    return { ok: true, code: "knowledge_updated" };
  });
}

export async function deleteManualMemory(formData: FormData) {
  const contactId = formValue(formData, "contact_id");
  const memoryId = formValue(formData, "memory_id");
  const locale = localeFromForm(formData);

  if (!contactId || !memoryId) {
    redirect(contactPath(contactId, locale, "knowledge_delete_invalid"));
  }

  const { workspace } =
    await requireContactInActiveAuthorizedWorkspace(contactId);
  const result = await mutateWorkspaceScopedEntry({
    table: "memories",
    entryId: memoryId,
    entryLabel: "Kontaktwissen",
    workspaceId: workspace.id,
    contactId,
    method: "DELETE",
  });

  if (!result.ok) {
    redirect(contactPath(contactId, locale, "knowledge_delete_failed"));
  }

  revalidatePath(`/fans/${contactId}`);
  revalidatePath("/dashboard");
  redirect(contactPath(contactId, locale, "knowledge_deleted"));
}

export async function updateManualFollowupStatus(formData: FormData) {
  const contactId = formValue(formData, "contact_id");
  const followupId = formValue(formData, "followup_id");
  const locale = localeFromForm(formData);
  const returnTo =
    formValue(formData, "return_to") === "followups"
      ? "followups"
      : "contact";
  const nextStatus =
    formValue(formData, "next_status") === "open" ? "open" : "completed";

  const redirectFailure = (notice: string) => {
    if (returnTo === "followups") {
      redirect(followupsPath(locale, nextStatus, notice));
    }
    redirect(contactPath(contactId, locale, notice, "followups"));
  };
  const redirectSuccess = () => {
    const notice = nextStatus === "completed" ? "followup_completed" : "followup_reopened";
    if (returnTo === "followups") {
      redirect(followupsPath(locale, nextStatus, notice));
    }
    redirect(contactPath(contactId, locale, notice, "followups"));
  };

  if (!contactId || !followupId) {
    redirectFailure("followup_status_invalid");
  }

  const { workspace, contact } =
    await requireContactInActiveAuthorizedWorkspace(contactId);
  // It would be open, but in no list. The page of an archived fan does not exist either.
  if (nextStatus === "open" && isArchived(contact)) {
    redirect(followupsPath(locale, "completed", "followup_fan_archived_failed"));
  }
  const result = await mutateWorkspaceScopedEntry({
    table: "followups",
    entryId: followupId,
    entryLabel: "Follow-up",
    workspaceId: workspace.id,
    contactId,
    method: "PATCH",
    values: { status: nextStatus },
  });

  if (!result.ok) {
    redirectFailure("followup_status_failed");
  }

  revalidatePath(`/fans/${contactId}`);
  revalidatePath("/dashboard");
  revalidatePath("/followups");
  redirectSuccess();
}

export async function deleteManualFollowup(formData: FormData) {
  const contactId = formValue(formData, "contact_id");
  const followupId = formValue(formData, "followup_id");
  const locale = localeFromForm(formData);

  if (!contactId || !followupId) {
    redirect(
      contactPath(contactId, locale, "followup_delete_invalid", "followups"),
    );
  }

  const { workspace } =
    await requireContactInActiveAuthorizedWorkspace(contactId);
  const result = await mutateWorkspaceScopedEntry({
    table: "followups",
    entryId: followupId,
    entryLabel: "Follow-up",
    workspaceId: workspace.id,
    contactId,
    method: "DELETE",
  });

  if (!result.ok) {
    redirect(
      contactPath(contactId, locale, "followup_delete_failed", "followups"),
    );
  }

  revalidatePath(`/fans/${contactId}`);
  revalidatePath("/dashboard");
  revalidatePath("/followups");
  redirect(contactPath(contactId, locale, "followup_deleted", "followups"));
}

export async function deleteContactAndCreatorData(formData: FormData) {
  const contactId = formValue(formData, "contact_id");
  const locale = localeFromForm(formData);
  if (!contactId) redirect(`/fans?notice=contact_delete_invalid${locale === "en" ? "&lang=en" : ""}`);

  const { workspace } =
    await requireContactInActiveAuthorizedWorkspace(contactId);
  const key = serviceRoleKey();
  if (!key) redirect(contactPath(contactId, locale, "contact_delete_failed"));
  // Deleted in an earlier attempt, but their learning data is not confirmed yet.
  const carried = idList(formData, "unverified_ids");

  // A fan can consist of several rows: one per channel and merged sources.
  const loadContacts = () =>
    loadWorkspaceContactLinks({
      fetchImpl: fetch,
      tableUrl: getSupabaseRestUrl("contacts"),
      headers: getSupabaseHeaders(key),
      workspaceId: workspace.id,
      signal: AbortSignal.timeout(20_000),
    });
  const contacts = await loadContacts();
  if (!contacts) redirect(retryPath(contactId, locale, "contact_delete_failed", carried));
  const plan = planContactDeletion({
    contacts,
    contactId,
    workspaceId: workspace.id,
  });
  // Delete exactly what was confirmed: nothing more, and nothing confirmed may
  // be left behind. Confirmed entries that are already gone are fine.
  const confirmed = new Set(idList(formData, "confirmed_ids"));
  const existing = new Set(contacts.map((row) => row.id));
  if (
    plan.ids.some((id) => id !== contactId && !confirmed.has(id)) ||
    [...confirmed].some((id) => existing.has(id) && !plan.ids.includes(id))
  ) {
    revalidatePath(`/fans/${contactId}`);
    redirect(retryPath(contactId, locale, "contact_delete_changed_failed", carried));
  }

  // The same delete and checks for every single entry.
  const deleteEntry = async (contactId: string): Promise<boolean> => {
    const url = new URL(getSupabaseRestUrl("rpc/delete_contact_with_meta_catchup"));
    const response = await fetch(url, {
      method: "POST",
      headers: {
        ...getSupabaseHeaders(key),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_workspace_id: workspace.id,
        p_contact_id: contactId,
      }),
      cache: "no-store",
    }).catch(() => null);

    let deleted = false;
    if (response?.ok) {
      const rows = await response.json().catch(() => null);
      deleted =
        Array.isArray(rows) &&
        rows.length === 1 &&
        rows[0]?.deleted_contact_id === contactId &&
        rows[0]?.deleted_workspace_id === workspace.id;
    } else if (response) {
      const payload = await response.json().catch(() => null);
      if (isMissingPostgrestResource(response.status, payload)) {
        // Rollout-order compatibility only: if the atomic RPC has not been
        // installed yet, preserve the historical exact-tenant delete path only
        // when the Meta catch-up table is absent or proves there is no dependent
        // row. If the queue exists with any row, fail closed until the reviewed
        // RPC contract is installed; never delete around that FK.
        deleted = await legacyDeleteContactIfNoMetaQueueDependency(
          workspace.id,
          contactId,
          key,
        );
      }
    }
    return deleted;
  };

  const deletedIds: string[] = [];
  for (const entryId of plan.ids) {
    const deleted = await deleteEntry(entryId);
    // Stop at the first failure: the remaining entries stay linked.
    if (!deleted) break;
    deletedIds.push(entryId);
  }
  const deletedCount = deletedIds.length;

  const unverified: string[] = [];
  for (const entryId of new Set([...carried, ...deletedIds])) {
    const verification = await verifyConfirmedChatLearningContactDeletion({
      fetchImpl: fetch,
      tableUrl: getSupabaseRestUrl("creator_confirmed_chat_learning"),
      headers: getSupabaseHeaders(key),
      workspaceId: workspace.id,
      contactId: entryId,
      schemaState: CONFIRMED_CHAT_LEARNING_SCHEMA_STATE,
    });
    if (!verification.ok) unverified.push(entryId);
  }

  if (deletedCount < plan.ids.length) {
    revalidatePath(`/fans/${contactId}`);
    redirect(
      retryPath(
        contactId,
        locale,
        unverified.length
          ? "contact_delete_partial_unverified_failed"
          : deletedCount
            ? "contact_delete_partial_failed"
            : "contact_delete_failed",
        unverified,
      ),
    );
  }

  // Read again: success only when nothing confirmed or linked is left.
  const after = await loadContacts();
  if (!after) {
    redirect(freshAddress(`/fans?notice=contact_delete_unchecked_failed${locale === "en" ? "&lang=en" : ""}#fans-list`));
  }
  const stillThere = new Set(after.map((row) => row.id));
  const remaining = planContactDeletion({
    contacts: after,
    contactId,
    workspaceId: workspace.id,
    alsoFrom: [...plan.ids, ...confirmed],
  }).ids.filter((id) => stillThere.has(id));
  if (remaining.length) {
    const open = after.find(
      (row) => remaining.includes(row.id) && row.status?.trim().toLowerCase() !== "archived",
    );
    if (open) {
      redirect(
        retryPath(
          open.id,
          locale,
          unverified.length
            ? "contact_delete_partial_unverified_failed"
            : "contact_delete_partial_failed",
          unverified,
        ),
      );
    }
    redirect(freshAddress(`/fans?notice=contact_delete_remaining_failed${locale === "en" ? "&lang=en" : ""}#fans-list`));
  }

  const learningVerification = { ok: !unverified.length };
  if (!learningVerification.ok) {
    redirect(
      freshAddress(`/fans?notice=contact_delete_verification_failed${
        locale === "en" ? "&lang=en" : ""
      }#fans-list`),
    );
  }

  revalidatePath("/fans");
  revalidatePath("/dashboard");
  revalidatePath("/followups");
  const notice = plan.lookalikeCount
    ? "contact_deleted_others_remain"
    : "contact_deleted";
  redirect(`/fans?notice=${notice}${locale === "en" ? "&lang=en" : ""}`);
}
