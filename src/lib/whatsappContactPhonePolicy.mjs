// Phone number of a contact, international format (E.164).

/** Returns "+<digits>", "" for an empty input, or null when not international. */
export function normalizeInternationalPhone(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  // "(0)" marks a national prefix that must not be dialled from abroad.
  if (raw.length > 40 || raw.includes("(0)") || !/^(\+|00)[0-9 ().\/-]+$/u.test(raw)) {
    return null;
  }
  const digits = raw.replace(/^(\+|00)/u, "").replace(/[^0-9]/gu, "");
  return /^[1-9][0-9]{6,14}$/u.test(digits) ? `+${digits}` : null;
}

/** Contacts created by the webhook carry "<connection id>:<digits>" as handle. */
export function phoneFromWhatsAppContact(contact) {
  if (contact?.source_platform !== "whatsapp") return null;
  const match = /^[0-9a-f-]{36}:([1-9][0-9]{6,14})$/iu.exec(contact.handle ?? "");
  return match ? `+${match[1]}` : null;
}

/**
 * Saves or clears the number. A number already used by another contact of the
 * workspace is refused, so that messages never split over two contacts.
 */
export async function saveContactPhone(input, deps) {
  const phone = normalizeInternationalPhone(input.value);
  if (phone === null) return "invalid";
  let archivedThreads = [];
  if (phone) {
    const owner = await deps.findOwner({ workspaceId: input.workspaceId, phone });
    if (owner.error) return "unavailable";
    if (owner.contactIds.some((id) => id !== input.contactId)) return "taken";
    archivedThreads = owner.archivedThreads ?? [];
  }
  const saved = await deps.update({
    workspaceId: input.workspaceId,
    contactId: input.contactId,
    phone: phone || null,
  });
  if (saved === "taken") return "taken";
  if (saved !== "saved") return "unavailable";
  if (!phone) return "removed";
  // An archived contact still owns the chat: move it, or new messages stay hidden.
  if (archivedThreads.length) {
    const moved = await deps.relink({ workspaceId: input.workspaceId, phone, threads: archivedThreads });
    if (!moved) return "saved_history_pending";
  }
  return "saved";
}

/**
 * Before a merge: the number goes to the contact that stays. The source is
 * cleared first because one number belongs to one contact only. A second,
 * different number is returned as a note so that it is not lost.
 */
export async function transferWhatsAppPhoneOnMerge(input, deps) {
  const { workspaceId, source, target } = input;
  const [from, to] = await Promise.all([
    deps.read(workspaceId, source.id),
    deps.read(workspaceId, target.id),
  ]);
  // Without the column (switch off, SQL not applied) there is nothing to carry.
  if (from.error || to.error) return { ok: !input.required, note: null };
  const sourcePhone = from.phone ?? phoneFromWhatsAppContact(source);
  if (!sourcePhone) return { ok: true, note: null };
  const targetPhone = to.phone ?? phoneFromWhatsAppContact(target);
  if (targetPhone && targetPhone !== sourcePhone) {
    return { ok: true, note: `Weitere WhatsApp-Nummer aus der Quelle: ${sourcePhone}` };
  }
  if (from.phone) {
    const cleared = await deps.update({ workspaceId, contactId: source.id, phone: null });
    if (cleared !== "saved") return { ok: false, note: null };
  }
  const saved = await deps.update({ workspaceId, contactId: target.id, phone: sourcePhone });
  if (saved === "saved") return { ok: true, note: null };
  if (from.phone) await deps.update({ workspaceId, contactId: source.id, phone: from.phone });
  return { ok: false, note: null };
}
