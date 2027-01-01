"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createContactFollowup,
  createContactMemory,
  createManualConversationMessage,
  ensureConversationForContact,
  saveReplyDraftAsNote,
  updateConversationPriority,
  updateConversationStatus,
  createWorkspaceContactServer,
  archiveWorkspaceContact,
  archiveWorkspaceContactServer,
  getArchivedWorkspaceContacts,
  restoreWorkspaceContactServer,
  mergeWorkspaceContactsAtomic,
  getContactConversationChannels,
  getWorkspaceContact,
  getWorkspaceContacts,
  getWorkspaceConversations,
  updateWorkspaceContactServer,
  updateWorkspaceContactStatusServer,
  updateWorkspaceContactTags,
  updateContactTopFanMarkServer,
  updateContactInternalNotesServer,
  upsertContactReplyTarget,
  type ContactRow,
  type ContactUpdateResult,
} from "@/lib/supabase/server";
import { contactMergeOutcome } from "@/lib/contactMergePolicy.mjs";
import { channelEntryNote, channelParentId, isArchived, keepChannelLink, mergedIntoId, statusBeforeArchive } from "@/lib/contactDeletionScope.mjs";
import {
  requireActiveAuthorizedWorkspace,
  requireContactInActiveAuthorizedWorkspace,
} from "@/lib/workspaceAuthorization";
import { areDemoConnectionsDisabled } from "@/lib/demoMode";
import {
  formatPlatformLabel,
  normalizePlatform,
  type PlatformValue,
} from "@/lib/contactPlatform";
import { getFanGroupKey, indexContacts, normalizeFanHandle } from "@/lib/fanIdentity";
import {
  allowsManualMessages,
  manualMessageContentError,
  normalizeManualMessage,
} from "@/lib/manualEntry.mjs";
import { freshAddress } from "@/lib/freshAddress";
import { isAllowedManualFacebookThreadUrl } from "@/lib/sourceContext";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { parseListTag } from "./fanLists.mjs";
import { FAN_STATUS_LABELS, isProviderHandle, normalizeFanTag } from "./filtering.mjs";
import { runManualSave, type ManualSaveState } from "./manualSave";

type SuggestedSaveResult = {
  ok: boolean;
  message: string;
};

export async function updateTopFanMark(formData: FormData) {
  const contactId = formValue(formData, "contact_id");
  const isTopFan = formValue(formData, "is_top_fan") === "true";
  const returnTo = sanitizeFanReturnTo(formValue(formData, "return_to") || `/fans/${contactId}`);

  if (!contactId) {
    redirect(withQuery(returnTo, "notice=top_fan_unknown_contact"));
  }

  let workspaceId: string;
  try {
    const { workspace, contact } =
      await requireContactInActiveAuthorizedWorkspace(contactId);
    workspaceId = workspace.id;
    if (contact.workspace_id !== workspace.id) {
      redirect(withQuery(returnTo, "notice=top_fan_forbidden"));
    }
  } catch {
    redirect(withQuery(returnTo, "notice=top_fan_forbidden"));
  }

  const result = await updateContactTopFanMarkServer({
    workspaceId,
    contactId,
    isTopFan,
  });

  if (result.error) {
    redirect(withQuery(returnTo, "notice=top_fan_save_failed"));
  }

  revalidatePath(`/fans/${contactId}`);
  revalidatePath("/fans");
  revalidatePath("/top-fans");

  redirect(withQuery(returnTo, `notice=${isTopFan ? "top_fan_marked" : "top_fan_removed"}`));
}

export async function saveFacebookReplyTarget(formData: FormData) {
  const contactId = formValue(formData, "contact_id");
  const { user, workspace } =
    await requireContactInActiveAuthorizedWorkspace(contactId);
  if (areDemoConnectionsDisabled(user, workspace)) {
    redirect(`/fans/${contactId}?notice=demo_external_actions_disabled`);
  }

  const url = formValue(formData, "reply_target_url");
  if (!isAllowedManualFacebookThreadUrl(url)) {
    redirect(`/fans/${contactId}?notice=reply_target_invalid`);
  }

  const result = await upsertContactReplyTarget({
    workspaceId: workspace.id,
    contactId,
    sourcePlatform: "facebook",
    sourceType: "facebook_messages",
    label: "Exakter Facebook-Chat-Link",
    url,
    quality: "manual_exact_thread",
  });

  if (result.error) {
    if (
      result.error.message.includes(
        "Der exakte Chat-Link kann derzeit nicht gespeichert werden.",
      )
    ) {
      redirect(`/fans/${contactId}?notice=reply_target_storage_unavailable`);
    }
    redirect(`/fans/${contactId}?notice=reply_target_save_failed`);
  }
  revalidatePath(`/fans/${contactId}`);
  redirect(`/fans/${contactId}?notice=reply_target_saved`);
}

export async function saveContactInternalNotes(
  _previousState: ManualSaveState,
  formData: FormData,
): Promise<ManualSaveState> {
  return runManualSave("notes_save_failed", async () => {
    const { workspace } = await requireActiveAuthorizedWorkspace();
    const contactId = formValue(formData, "contact_id");
    const contact = await ensureContactInWorkspace(workspace.id, contactId);

    const enteredNotes = formValue(formData, "internal_notes");
    if (!enteredNotes) return { ok: false, code: "notes_empty" };
    const internalNotes = keepChannelLink(contact, enteredNotes);

    const result = await updateContactInternalNotesServer({
      workspaceId: workspace.id,
      contactId,
      internalNotes,
    });

    // No revalidation here: rendering the page again could redirect to the
    // login and drop the entered text.
    if (result.error || result.contact?.internal_notes !== internalNotes) {
      return { ok: false, code: "notes_save_failed" };
    }

    revalidatePath(`/fans/${contactId}`);
    revalidatePath("/fans/[id]", "page");
    revalidatePath("/fans");
    refresh();
    return { ok: true, code: "notes_saved" };
  });
}

export async function saveSuggestedMemory(input: {
  contactId: string;
  content: string;
  importance?: string | null;
}): Promise<SuggestedSaveResult> {
  const workspace = await getCurrentWorkspaceOrThrow();
  await ensureContactInWorkspace(workspace.id, input.contactId);

  const result = await createContactMemory({
    workspaceId: workspace.id,
    contactId: input.contactId,
    content: input.content,
    importance: input.importance,
    type: "note",
  });

  if (result.error) {
    return { ok: false, message: "Kontaktwissen konnte nicht gespeichert werden." };
  }

  revalidatePath(`/fans/${input.contactId}`);
  revalidatePath("/dashboard");

  return { ok: true, message: "Im Kontaktwissen gespeichert." };
}

export async function saveSuggestedFollowup(input: {
  contactId: string;
  reason: string;
  inDays?: number | null;
}): Promise<SuggestedSaveResult> {
  const workspace = await getCurrentWorkspaceOrThrow();
  await ensureContactInWorkspace(workspace.id, input.contactId);

  const result = await createContactFollowup({
    workspaceId: workspace.id,
    contactId: input.contactId,
    reason: input.reason,
    dueDate: getDueDate(input.inDays),
    priority: "normal",
    status: "open",
  });

  if (result.error) {
    return { ok: false, message: "Follow-up konnte nicht gespeichert werden." };
  }

  revalidatePath(`/fans/${input.contactId}`);
  revalidatePath("/dashboard");

  return { ok: true, message: "Follow-up gespeichert." };
}

export async function saveManualFanMessage(
  _previousState: ManualSaveState,
  formData: FormData,
): Promise<ManualSaveState> {
  return runManualSave("message_save_failed", async () => {
    const { workspace } = await requireActiveAuthorizedWorkspace();
    const contactId = formValue(formData, "contact_id");
    const contact = await ensureContactInWorkspace(workspace.id, contactId);

    const content = normalizeManualMessage(formValue(formData, "content"));
    const contentError = manualMessageContentError(content);
    if (contentError) return { ok: false, code: contentError };

    const channels = await getContactConversationChannels(
      workspace.id,
      contactId,
    );
    if (channels.error) return { ok: false, code: "message_save_failed" };
    if (!allowsManualMessages(contact, channels.conversations)) {
      return { ok: false, code: "message_not_allowed" };
    }

    const result = await createManualConversationMessage({
      workspaceId: workspace.id,
      contactId,
      direction: "inbound",
      sourcePlatform: "manual",
      messageType: "manual",
      sourceType: "manual_note",
      authorLabel: "Fan",
      content,
    });

    // An error next to a message only concerns the conversation preview. The
    // message itself is stored, so a retry would create a duplicate.
    if (result.error && !result.message) {
      return { ok: false, code: "message_save_failed" };
    }

    revalidatePath(`/fans/${contactId}`);
    revalidatePath("/fans");
    revalidatePath("/dashboard");
    return { ok: true, code: "message_saved" };
  });
}

export async function saveManualMemory(
  _previousState: ManualSaveState,
  formData: FormData,
): Promise<ManualSaveState> {
  return runManualSave("memory_save_failed", async () => {
    const { workspace } = await requireActiveAuthorizedWorkspace();
    const contactId = formValue(formData, "contact_id");
    await ensureContactInWorkspace(workspace.id, contactId);

    const content = formValue(formData, "content");
    if (!content) return { ok: false, code: "memory_empty" };

    const result = await createContactMemory({
      workspaceId: workspace.id,
      contactId,
      content,
      importance: formValue(formData, "importance") || "normal",
      type: formValue(formData, "type") || "note",
    });

    if (result.error) return { ok: false, code: "memory_save_failed" };

    revalidatePath(`/fans/${contactId}`);
    revalidatePath("/dashboard");
    return { ok: true, code: "memory_saved" };
  });
}

export async function saveManualFollowup(
  _previousState: ManualSaveState,
  formData: FormData,
): Promise<ManualSaveState> {
  return runManualSave("followup_save_failed", async () => {
    const { workspace } = await requireActiveAuthorizedWorkspace();
    const contactId = formValue(formData, "contact_id");
    await ensureContactInWorkspace(workspace.id, contactId);

    const reason = formValue(formData, "reason");
    if (!reason) return { ok: false, code: "followup_empty" };

    const result = await createContactFollowup({
      workspaceId: workspace.id,
      contactId,
      reason,
      dueDate: formValue(formData, "due_date"),
      priority: formValue(formData, "priority") || "normal",
      status: "open",
    });

    if (result.error) return { ok: false, code: "followup_save_failed" };

    revalidatePath(`/fans/${contactId}`);
    revalidatePath("/fans");
    revalidatePath("/followups");
    revalidatePath("/dashboard");
    return { ok: true, code: "followup_saved" };
  });
}

export async function saveInboundMessage(formData: FormData) {
  const workspace = await getCurrentWorkspaceOrThrow();
  const contactId = formValue(formData, "contact_id");
  await ensureContactInWorkspace(workspace.id, contactId);

  const result = await createManualConversationMessage({
    workspaceId: workspace.id,
    contactId,
    direction: "inbound",
    sourcePlatform: formValue(formData, "source_platform") || "manual",
    messageType: formValue(formData, "message_type") || "dm",
    sourceUrl: formValue(formData, "source_url"),
    replyTargetUrl: formValue(formData, "source_url"),
    authorLabel: "Fan",
    content: formValue(formData, "content"),
  });

  if (result.error) {
    throw new Error("inbound_message_save_failed");
  }

  revalidatePath(`/fans/${contactId}`);
  revalidatePath("/inbox");
  redirect(`/fans/${contactId}`);
}

export async function saveManualSentReply(formData: FormData) {
  const { workspace, user } = await requireActiveAuthorizedWorkspace();
  const contactId = formValue(formData, "contact_id");
  await ensureContactInWorkspace(workspace.id, contactId);
  const conversation = await getExistingOrNewConversation(
    workspace.id,
    contactId,
    formValue(formData, "conversation_id"),
  );

  const result = await createManualConversationMessage({
    workspaceId: workspace.id,
    contactId,
    direction: "outbound",
    messageType: "dm",
    sourcePlatform:
      conversation.source_platform ||
      formValue(formData, "source_platform") ||
      "manual",
    sourceType: conversation.source_type || undefined,
    sourceUrl: conversation.source_url,
    replyTargetUrl: conversation.reply_target_url,
    authorLabel:
      conversation.source_platform === "facebook"
        ? workspace.name || "Team"
        : getActionUserLabel(user, workspace.name),
    originalAuthorLabel:
      conversation.source_platform === "facebook"
        ? workspace.name || "Team"
        : undefined,
    userId: user.id,
    content: formValue(formData, "content"),
  });

  if (result.error) {
    throw new Error("manual_reply_save_failed");
  }

  revalidatePath(`/fans/${contactId}`);
  revalidatePath("/inbox");
  redirect(`/fans/${contactId}?focus=reply&notice=manual_sent_saved`);
}

export async function saveReplyDraft(formData: FormData) {
  const workspace = await getCurrentWorkspaceOrThrow();
  const contactId = formValue(formData, "contact_id");
  await ensureContactInWorkspace(workspace.id, contactId);
  const conversation = await getExistingOrNewConversation(
    workspace.id,
    contactId,
    formValue(formData, "conversation_id"),
  );

  const result = await saveReplyDraftAsNote({
    workspaceId: workspace.id,
    conversationId: conversation.id,
    contactId,
    content: formValue(formData, "content"),
  });

  if (result.error) {
    throw new Error("reply_draft_save_failed");
  }

  revalidatePath(`/fans/${contactId}`);
  revalidatePath("/inbox");
  redirect(`/fans/${contactId}?focus=reply&notice=draft_saved`);
}

export async function markConversationDone(formData: FormData) {
  await updateConversationStatusAction(
    formData,
    "done",
    "Konversation erledigt",
    "done",
  );
}

export async function markConversationWaiting(formData: FormData) {
  await updateConversationStatusAction(
    formData,
    "waiting",
    "Wartet auf Antwort im Originalkanal",
    "waiting",
  );
}

export async function reopenConversation(formData: FormData) {
  await updateConversationStatusAction(
    formData,
    "open",
    "Antwort vorbereiten",
    "open",
  );
}

export async function setConversationPriority(formData: FormData) {
  const workspace = await getCurrentWorkspaceOrThrow();
  const contactId = formValue(formData, "contact_id");
  await ensureContactInWorkspace(workspace.id, contactId);
  const conversation = await getExistingOrNewConversation(
    workspace.id,
    contactId,
    formValue(formData, "conversation_id"),
  );
  const priority = formValue(formData, "priority");

  if (!["low", "normal", "medium", "high"].includes(priority)) {
    throw new Error("Ungültige Priorität.");
  }

  const result = await updateConversationPriority({
    workspaceId: workspace.id,
    conversationId: conversation.id,
    priority: priority as "low" | "normal" | "medium" | "high",
  });

  if (result.error) {
    throw new Error("conversation_priority_update_failed");
  }

  revalidatePath(`/fans/${contactId}`);
  revalidatePath("/inbox");
  redirect(`/fans/${contactId}?focus=reply&notice=priority_saved`);
}

export async function createFan(formData: FormData) {
  const workspace = await getCurrentWorkspaceOrThrow();
  const platforms = formPlatforms(formData, "source_platforms", {
    fallbackManual: true,
  });
  const baseContact = getContactFormValues(formData);

  // Further channel entries store their link to the first one.
  let firstContactId = "";
  for (const platform of platforms) {
    const result = await createWorkspaceContactServer({
      ...baseContact,
      workspaceId: workspace.id,
      sourcePlatform: platform,
      ...(firstContactId
        ? { internalNotes: channelEntryNote(firstContactId) }
        : {}),
    });

    if (result.error) {
      throw new Error("contact_create_failed");
    }
    firstContactId ||= result.contact?.id ?? "";
  }

  revalidatePath("/fans");
  revalidatePath("/dashboard");
  redirect(freshAddress("/fans?notice=fan_created#fans-list"));
}

export async function updateFan(formData: FormData) {
  const workspace = await getCurrentWorkspaceOrThrow();
  const primaryContactId = formValue(formData, "primary_contact_id");
  const platforms = formPlatforms(formData, "source_platforms", {
    fallbackManual: false,
  });
  const baseContact = getContactFormValues(formData);

  if (
    !primaryContactId ||
    !platforms.length ||
    !baseContact.displayName ||
    // Archiving is a step of its own: it also closes the conversations.
    isArchived(baseContact)
  ) {
    redirectFanUpdateFailed();
  }

  let successRedirect = "/fans?notice=fan_updated#fans-list";
  let outdated = false;

  try {
    const group = await loadFanGroup(workspace.id, primaryContactId);
    if (group.some(isArchived)) {
      throw new Error("contact_archived");
    }
    const primaryContact = group.find(({ id }) => id === primaryContactId)!;
    const selectedPlatforms = new Set(platforms);
    const archivedPlatforms = new Set<PlatformValue>();
    // The form shows one value for the whole fan. What the user left as it was
    // must not replace a different value of another channel.
    // The form shows a tag once, whatever its upper and lower case is.
    const tagKeys = (tags: string[]) => [...new Set(tags.map(normalizeFanTag))].sort().join(",");
    const kept = {
      displayName: baseContact.displayName === primaryContact.display_name?.trim(),
      language: baseContact.language === (primaryContact.language ?? "de"),
      status: baseContact.status === statusOf(primaryContact),
      tags:
        tagKeys(baseContact.tags) ===
        tagKeys(group.flatMap(({ tags }) => parseTags((tags ?? []).join(",")))),
    };
    const shownHandle = formData.has("shown_handle")
      ? formValue(formData, "shown_handle")
      : primaryContact.handle;
    const sameHandle = (left?: string | null, right?: string | null) =>
      normalizeFanHandle(left) === normalizeFanHandle(right);
    const handleChanged =
      formData.has("handle") && baseContact.handle !== (shownHandle ?? "").trim();
    // The handle was changed in another window meanwhile: save nothing and say so.
    outdated =
      handleChanged &&
      formData.has("shown_handle") &&
      !group.some(({ handle }) => sameHandle(handle, baseContact.handle)) &&
      (shownHandle
        ? !group.some(({ handle }) => sameHandle(handle, shownHandle))
        : group.some(({ handle }) => handle?.trim()));
    if (outdated) throw new Error("contact_form_outdated");
    // Every entry keeps its own note, its exact channel and its sender id, which
    // incoming messages use to find the contact.
    const updateEntry = async (contact: ContactRow, returning = false) => {
      const updated = await updateWorkspaceContactServer({
        displayName:
          kept.displayName && !returning && contact.display_name
            ? contact.display_name
            : baseContact.displayName,
        language: kept.language && !returning ? contact.language : baseContact.language,
        status: kept.status && !returning ? contact.status : baseContact.status,
        tags: kept.tags && !returning ? (contact.tags ?? []) : baseContact.tags,
        workspaceId: workspace.id,
        contactId: contact.id,
        sourcePlatform: contact.source_platform,
        // Only the handle that the form showed is replaced, not that of another channel.
        handle:
          handleChanged &&
          sameHandle(contact.handle, shownHandle) &&
          !isProviderHandle(contact.handle, normalizePlatform(contact.source_platform))
            ? baseContact.handle
            : contact.handle,
        summary:
          contact.id === primaryContactId
            ? baseContact.summary
            : contact.summary,
      });
      assertUpdatedContact(updated, "contact_update_failed");
    };

    for (const contact of group) {
      const platform = normalizePlatform(contact.source_platform);

      if (!selectedPlatforms.has(platform)) {
        const archived = await archiveWorkspaceContactServer({
          workspaceId: workspace.id,
          contactId: contact.id,
          reason: channelDeselectedReason(platform),
        });
        assertUpdatedContact(archived, "contact_channel_archive_failed");
        archivedPlatforms.add(platform);
        continue;
      }

      await updateEntry(contact);
    }

    const existingPlatforms = new Set(
      group.map((contact) => normalizePlatform(contact.source_platform)),
    );
    const addedPlatforms = platforms.filter((platform) => !existingPlatforms.has(platform));
    const retired = addedPlatforms.length
      ? await loadDeselectedEntries(workspace.id, primaryContact, group)
      : [];
    for (const platform of addedPlatforms) {
      // Selecting a channel again brings its entry back, with its history.
      const returning = retired.filter(
        (entry) => normalizePlatform(entry.source_platform) === platform,
      );
      for (const entry of returning) {
        const restored = await restoreWorkspaceContactServer({
          workspaceId: workspace.id,
          contactId: entry.id,
        });
        assertUpdatedContact(restored, "contact_channel_restore_failed");
        await updateEntry(restored.contact, true);
      }
      if (returning.length) continue;
      const created = await createWorkspaceContactServer({
        ...baseContact,
        // The same handle keeps the new entry with its fan.
        handle: formData.has("handle")
          ? baseContact.handle
          : primaryContact.handle,
        workspaceId: workspace.id,
        sourcePlatform: platform,
        // All channel entries of a fan name the same contact.
        internalNotes: channelEntryNote(channelParentId(primaryContact) ?? primaryContact.id),
      });
      if (created.error || !created.contact) {
        throw new Error(`contact_channel_create_failed_${platform}`);
      }
    }

    revalidatePath("/fans");
    revalidatePath("/dashboard");
    revalidatePath("/inbox");
    for (const contact of group) {
      revalidatePath(`/fans/${contact.id}`);
    }
    successRedirect = `/fans?notice=fan_updated&active=${encodeURIComponent([...selectedPlatforms].sort().join(","))}&archived=${archivedPlatforms.size}#fans-list`;
  } catch {
    if (outdated) redirect(freshAddress("/fans?notice=fan_form_outdated_failed#fans-list"));
    redirectFanUpdateFailed();
  }

  redirect(freshAddress(successRedirect));
}

export async function archiveFan(formData: FormData) {
  const workspace = await getCurrentWorkspaceOrThrow();
  const contactId = formValue(formData, "contact_id");
  await ensureContactInWorkspace(workspace.id, contactId);
  let notice = "contact_archived";
  try {
    // All channels of the fan, otherwise the fan would stay in the list.
    for (const contact of await loadFanGroup(workspace.id, contactId)) {
      const result = await archiveWorkspaceContact({
        workspaceId: workspace.id,
        contactId: contact.id,
        reason: "Kontakt wurde über FanMind archiviert.",
      });
      if (result.error) throw new Error("contact_archive_failed");
    }
  } catch {
    console.error("Fan-Archivierung fehlgeschlagen.", { code: "contact_archive_failed" });
    notice = "contact_archive_failed";
  }
  revalidatePath("/fans");
  revalidatePath("/dashboard");
  revalidatePath("/inbox");
  redirect(freshAddress(`/fans?notice=${notice}#fans-list`));
}

/** Puts fans on an own list or takes them off; an own list is a tag. */
export async function tagFans(formData: FormData) {
  const workspace = await getCurrentWorkspaceOrThrow();
  const returnTo = sanitizeFanReturnTo(formValue(formData, "return_to"));
  const tag = parseListTag(formValue(formData, "tag"));
  const adds = formValue(formData, "intent") !== "remove";
  const selected = new Set(formData.getAll("contact_id").filter((id) => typeof id === "string" && id));
  if (!showUnfinished.fanLists || !tag || !selected.size) {
    redirect(withQuery(returnTo, "notice=fan_list_input_failed"));
  }

  let notice = adds ? "fan_list_added" : "fan_list_removed";
  const { contacts, error } = await getWorkspaceContacts(workspace.id);
  const key = normalizeFanTag(tag);
  const hasTag = (contact: ContactRow) => (contact.tags ?? []).some((entry) => normalizeFanTag(entry) === key);
  const active = contacts.filter((contact) => !isArchived(contact));
  const known = indexContacts(active);
  const chosen = active.filter(({ id }) => selected.has(id));
  if (error || chosen.length !== selected.size) notice = "fan_list_failed";
  for (const contact of chosen) {
    // The list shows the tags of all channel entries of a fan.
    const fan = getFanGroupKey(contact, known);
    const entries = active.filter((entry) => getFanGroupKey(entry, known) === fan);
    if (adds && (entries.some(hasTag))) continue;
    if (adds && (contact.tags?.length ?? 0) >= 50) {
      notice = "fan_list_failed";
      continue;
    }
    for (const entry of adds ? [contact] : entries.filter(hasTag)) {
      const tags = entry.tags ?? [];
      const result = await updateWorkspaceContactTags({
        workspaceId: workspace.id,
        contactId: entry.id,
        tags: adds ? [...tags, tag] : tags.filter((value) => normalizeFanTag(value) !== key),
      });
      if (result.error) notice = "fan_list_failed";
    }
  }
  if (notice === "fan_list_failed") console.error("Fan-Liste unvollständig gespeichert.", { code: notice });
  revalidatePath("/fans");
  revalidatePath("/top-fans");
  redirect(withQuery(returnTo, `notice=${notice}`));
}

export async function restoreFan(formData: FormData) {
  const workspace = await getCurrentWorkspaceOrThrow();
  const contactId = formValue(formData, "contact_id");
  let notice = "fan_restored";
  try {
    const { contacts, error } = await getArchivedWorkspaceContacts(workspace.id);
    const contact = contacts.find(({ id }) => id === contactId);
    if (error || !contact) throw new Error("contact_restore_failed");
    const known = indexContacts(contacts);
    const key = getFanGroupKey(contact, known);
    for (const entry of contacts.filter((row) => getFanGroupKey(row, known) === key)) {
      const result = await restoreWorkspaceContactServer({
        workspaceId: workspace.id,
        contactId: entry.id,
      });
      if (result.error) throw new Error("contact_restore_failed");
    }
  } catch {
    console.error("Fan konnte nicht zurückgeholt werden.", { code: "contact_restore_failed" });
    notice = "fan_restore_failed";
  }
  revalidatePath("/fans");
  revalidatePath("/dashboard");
  revalidatePath("/inbox");
  redirect(freshAddress(`/fans?notice=${notice}#fans-list`));
}

export async function mergeFanContacts(formData: FormData) {
  const returnTo = getMergeReturnPath(formValue(formData, "return_to"));
  let targetContactId = "";
  let outcome: "merged" | "blocked" | "busy" | "failed" | "status_choice" = "failed";
  let statusSaved = true;

  try {
    const workspace = await getCurrentWorkspaceOrThrow();
    const sourceContactId = formValue(formData, "source_contact_id");
    targetContactId = formValue(formData, "target_contact_id");

    if (!sourceContactId) {
      throw new Error("Der Quell-Fan fehlt.");
    }

    if (!targetContactId) {
      throw new Error("Bitte wähle einen Ziel-Fan aus.");
    }

    if (sourceContactId === targetContactId) {
      throw new Error("Quelle und Ziel dürfen nicht identisch sein.");
    }

    const targetResult = await getWorkspaceContact(workspace.id, targetContactId);
    if (targetResult.error) throw new Error("merge_target_load_failed");
    if (!targetResult.contact) throw new Error("merge_target_missing");

    const sourceFan = await loadFanGroup(workspace.id, sourceContactId);
    const sourceGroup = sourceFan.filter((contact) => contact.id !== targetContactId);

    if (!sourceGroup.length) {
      throw new Error("Keine Quellkontakte zum Zusammenführen gefunden.");
    }

    // The database keeps the status of the target. The user sees both before and decides.
    const source = sourceFan.find(({ id }) => id === sourceContactId);
    const targetStatus = statusOf(targetResult.contact);
    const status = formValue(formData, "merge_status");
    const mergedInto = source ? mergedIntoId(source) : null;
    // Archived by hand meanwhile: the form still showed the status before.
    const sourceStatus = source && isArchived(source) ? statusBeforeArchive(source) : statusOf(source);
    // A repeated request and an archived target are left to the database.
    const undecided = !mergedInto && !isArchived(targetResult.contact);
    if (undecided && status !== targetStatus && status !== sourceStatus) {
      outcome = "status_choice";
    } else {
      const { error } = await mergeWorkspaceContactsAtomic({
        workspaceId: workspace.id,
        targetContactId,
        sourceContactIds: Array.from(
          new Set([sourceContactId, ...sourceGroup.map(({ id }) => id)]),
        ),
      });
      outcome = contactMergeOutcome(error);
      // A repeated request also completes a status that was saved only in part.
      if (outcome === "merged" && status && (mergedInto || status !== targetStatus)) {
        // A merged source no longer shows its status, so only known values are taken.
        statusSaved =
          (!mergedInto || Object.hasOwn(FAN_STATUS_LABELS, status)) &&
          (await saveMergedStatus(workspace.id, targetContactId, status));
      }
    }
  } catch {
    redirectMergeFailed(returnTo);
  }

  if (outcome === "failed") redirectMergeFailed(returnTo);
  if (outcome === "status_choice") {
    redirect(freshAddress(`${returnTo}?notice=contacts_merge_status_choice_failed#fans-list`));
  }
  if (outcome === "busy") {
    redirect(freshAddress(`${returnTo}?notice=contacts_merge_retry_failed#fans-list`));
  }
  if (outcome === "blocked") {
    redirect(freshAddress(`${returnTo}?notice=contacts_merge_not_allowed#fans-list`));
  }

  revalidatePath("/fans");
  revalidatePath("/dashboard");
  revalidatePath("/inbox");
  revalidatePath(`/fans/${targetContactId}`);
  if (!statusSaved) {
    redirect(freshAddress(`${returnTo}?notice=contacts_merged_status_failed#fans-list`));
  }
  redirect(freshAddress(`${returnTo}?notice=contacts_merged#fans-list`));
}

function statusOf(contact?: ContactRow | null): string {
  return contact?.status ?? "new";
}

/** The merge itself is done by now, so a failure is only reported. */
async function saveMergedStatus(workspaceId: string, contactId: string, status: string) {
  try {
    let saved = true;
    for (const contact of await loadFanGroup(workspaceId, contactId)) {
      if (statusOf(contact) === status) continue;
      const result = await updateWorkspaceContactStatusServer({ workspaceId, contactId: contact.id, status });
      if (result.error || !result.contact) saved = false;
    }
    return saved;
  } catch {
    return false;
  }
}

async function getExistingOrNewConversation(
  workspaceId: string,
  contactId: string,
  conversationId: string,
) {
  if (conversationId) {
    const conversations = await getWorkspaceConversations(workspaceId);

    if (conversations.error) {
      throw new Error("conversation_list_load_failed");
    }

    const existing = conversations.conversations.find(
      (conversation) =>
        conversation.id === conversationId &&
        conversation.contact_id === contactId,
    );

    if (!existing) {
      throw new Error("Conversation gehört nicht zum aktuellen Kontakt.");
    }

    return existing;
  }

  const ensured = await ensureConversationForContact({
    workspaceId,
    contactId,
  });

  if (ensured.error || !ensured.conversation) {
    throw new Error("conversation_load_failed");
  }

  return ensured.conversation;
}

async function updateConversationStatusAction(
  formData: FormData,
  status: "open" | "waiting" | "done" | "archived",
  nextStep: string,
  notice: string,
) {
  const workspace = await getCurrentWorkspaceOrThrow();
  const contactId = formValue(formData, "contact_id");
  await ensureContactInWorkspace(workspace.id, contactId);
  const conversation = await getExistingOrNewConversation(
    workspace.id,
    contactId,
    formValue(formData, "conversation_id"),
  );
  const result = await updateConversationStatus({
    workspaceId: workspace.id,
    conversationId: conversation.id,
    status,
    nextStep,
  });

  if (result.error) {
    throw new Error("conversation_status_update_failed");
  }

  revalidatePath(`/fans/${contactId}`);
  revalidatePath("/inbox");

  const returnTo = formValue(formData, "return_to");
  redirect(
    returnTo === "inbox"
      ? `/inbox?notice=${notice}`
      : `/fans/${contactId}?focus=reply&notice=${notice}`,
  );
}

function getActionUserLabel(
  user: { email?: string; user_metadata?: Record<string, unknown> } | null,
  fallback: string,
): string {
  const label =
    user?.user_metadata?.display_name ?? user?.user_metadata?.full_name;

  if (typeof label === "string" && label.trim()) return label.trim();
  if (user?.email) return user.email;
  return fallback || "Team";
}

/** The entries that the fan list shows as one fan, never further look-alikes. */
async function loadFanGroup(
  workspaceId: string,
  contactId: string,
): Promise<ContactRow[]> {
  const { contacts, error } = await getWorkspaceContacts(workspaceId);
  if (error) throw new Error("contact_list_load_failed");
  const contact = contacts.find(({ id }) => id === contactId);
  if (!contact) {
    // Archived meanwhile: the merge tells a repeated request from a new one.
    const single = await getWorkspaceContact(workspaceId, contactId);
    if (single.error || !single.contact) throw new Error("contact_missing");
    return [single.contact];
  }
  const known = indexContacts(contacts);
  const key = getFanGroupKey(contact, known);
  return contacts.filter((entry) => getFanGroupKey(entry, known) === key);
}

function channelDeselectedReason(platform: PlatformValue): string {
  return `Kanal ${formatPlatformLabel(platform)} in der Fan-Bearbeitung abgewählt.`;
}

/** Entries of this fan that were archived by deselecting their channel. */
async function loadDeselectedEntries(
  workspaceId: string,
  fan: ContactRow,
  group: ContactRow[],
): Promise<ContactRow[]> {
  const { contacts, error } = await getArchivedWorkspaceContacts(workspaceId);
  if (error) throw new Error("contact_archive_load_failed");
  const known = indexContacts([...contacts, ...group]);
  const fanKey = getFanGroupKey(fan, known);
  return contacts.filter((entry) => {
    const lastArchiveLine = (entry.internal_notes ?? "")
      .split("\n")
      .filter((line) => line.startsWith("[Archiviert]"))
      .at(-1);
    return (
      getFanGroupKey(entry, known) === fanKey &&
      lastArchiveLine?.startsWith(
        `[Archiviert] ${channelDeselectedReason(normalizePlatform(entry.source_platform))}`,
      )
    );
  });
}

function assertUpdatedContact(
  result: ContactUpdateResult,
  fallbackMessage: string,
): asserts result is ContactUpdateResult & { contact: ContactRow } {
  if (result.error || !result.contact) {
    throw new Error(fallbackMessage);
  }
}

function redirectFanUpdateFailed(): never {
  console.error("Fan-Kanal-Bearbeitung fehlgeschlagen.", {
    code: "contact_update_failed",
  });
  redirect(
    freshAddress("/fans?notice=fan_update_failed&error=contact_update_failed#fans-list"),
  );
}

function redirectMergeFailed(returnTo = "/fans"): never {
  console.error("Fan-Merge fehlgeschlagen.", { code: "contact_merge_failed" });
  redirect(
    freshAddress(`${returnTo}?notice=contacts_merge_failed&error=contact_merge_failed#fans-list`),
  );
}

function getMergeReturnPath(value: string): string {
  return sanitizeFanReturnTo(value).split(/[?#]/u)[0];
}

function sanitizeFanReturnTo(value: string): string {
  return /^\/(?:fans(?:\/[\w-]+)?|top-fans)(?:[?#]|$)/u.test(value) ? value : "/fans";
}

// The server never sees anything behind the anchor, so the query goes before it.
function withQuery(path: string, query: string): string {
  const [address, ...anchor] = path.split("#");
  const separator = address.includes("?") ? "&" : "?";
  return freshAddress([`${address}${separator}${query}`, ...anchor].join("#"));
}

function formValue(formData: FormData, key: string): string {
  const value = formData.get(key);

  return typeof value === "string" ? value.trim() : "";
}

function formPlatforms(
  formData: FormData,
  key: string,
  options: { fallbackManual: boolean },
) {
  const platforms = formData
    .getAll(key)
    .filter((value): value is string => typeof value === "string")
    .map((value) => normalizePlatform(value));

  const uniquePlatforms = Array.from(new Set(platforms)).slice(0, 9);

  return uniquePlatforms.length || !options.fallbackManual
    ? uniquePlatforms
    : ["manual" as const];
}

function getContactFormValues(formData: FormData) {
  return {
    displayName: formValue(formData, "display_name"),
    handle: formValue(formData, "handle"),
    language: formValue(formData, "language"),
    status: formValue(formData, "status"),
    tags: parseTags(formValue(formData, "tags")),
    summary: formValue(formData, "summary"),
  };
}

function parseTags(value: string): string[] {
  return value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean)
    // Merged fans can carry more tags than a new one; an edit must keep them.
    .slice(0, 50);
}

async function getCurrentWorkspaceOrThrow() {
  try {
    const { workspace } = await requireActiveAuthorizedWorkspace();
    return workspace;
  } catch (error) {
    if (error instanceof Error && error.message.includes("User-Session")) {
      redirect("/login");
    }
    throw error;
  }
}

async function ensureContactInWorkspace(
  workspaceId: string,
  contactId: string,
): Promise<ContactRow> {
  const authorized =
    await requireContactInActiveAuthorizedWorkspace(contactId);
  if (authorized.workspace.id !== workspaceId) {
    throw new Error("Kontakt wurde im aktuellen Workspace nicht gefunden.");
  }
  return authorized.contact;
}

function getDueDate(inDays: number | null | undefined): string | null {
  if (typeof inDays !== "number" || !Number.isFinite(inDays) || inDays < 0) {
    return null;
  }

  const dueDate = new Date();
  dueDate.setUTCDate(dueDate.getUTCDate() + Math.floor(inDays));

  return dueDate.toISOString().slice(0, 10);
}

export async function syncFacebookChatForContact(contactId: string) {
  const { user, workspace } =
    await requireContactInActiveAuthorizedWorkspace(contactId);
  if (areDemoConnectionsDisabled(user, workspace)) {
    redirect(`/fans/${contactId}?notice=demo_external_actions_disabled`);
  }
  const { syncFacebookMessengerHistory } =
    await import("@/app/channels/facebookWebhookActions");
  const result = await syncFacebookMessengerHistory({
    contactId,
    markInboundSeen: true,
  });
  revalidatePath(`/fans/${contactId}`);
  if (!result.ok) redirect(`/fans/${contactId}?notice=facebook_sync_failed`);
  redirect(
    `/fans/${contactId}?notice=facebook_sync_completed&inbound=${result.importedInbound}&outbound=${result.importedOutbound}`,
  );
}

export async function syncInstagramChatForContact(contactId: string) {
  const { user, workspace } =
    await requireContactInActiveAuthorizedWorkspace(contactId);
  if (areDemoConnectionsDisabled(user, workspace)) {
    redirect(`/fans/${contactId}?notice=demo_external_actions_disabled`);
  }
  const { syncInstagramMessengerHistory } =
    await import("@/app/channels/instagramWebhookActions");
  const result = await syncInstagramMessengerHistory({
    contactId,
    markInboundSeen: true,
  });
  revalidatePath(`/fans/${contactId}`);
  if (!result.ok) redirect(`/fans/${contactId}?notice=instagram_sync_failed`);
  redirect(
    `/fans/${contactId}?notice=instagram_sync_completed&inbound=${result.importedInbound}&outbound=${result.importedOutbound}`,
  );
}
