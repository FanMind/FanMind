// ChatAdmin reply intent semantics (Fanmind KI Aufgabe 27 / ChatAdmin 5):
// the three generated variants always have a fixed German meaning so a
// human can pick deliberately instead of guessing from English labels.
// - kurz: the shortest faithful variant (existing label Recommended)
// - warm: the softest, most personal variant (existing label Softer)
// - verkaufsstark: the clearest offer variant (existing label Stronger),
//   but it never sells while a sales hold, aftercare or cooldown is
//   active; in that case it degrades to a warm check-in.
// Nothing here sends anything: automatic sending stays disabled.
export const CHAT_ADMIN_REPLY_INTENTS = Object.freeze([
  Object.freeze({ intent: "kurz", label: "Recommended", meaning: "Kurz und sachlich, nah an der Fan-Nachricht." }),
  Object.freeze({ intent: "warm", label: "Softer", meaning: "Warm und persönlich, mehr Nähe ohne Druck." }),
  Object.freeze({ intent: "verkaufsstark", label: "Stronger", meaning: "Klareres Angebot, nur wenn Verkaufen gerade erlaubt ist." }),
]);

const SALES_BLOCK_STATES = new Set(["sales_hold", "aftercare", "cooldown", "sales-hold", "saleshold"]);

// variants: exactly three strings in existing order
// [Recommended, Softer, Stronger]. salesState: current sale gate state.
export function mapChatAdminReplyIntents(variants, salesState = "open") {
  if (!Array.isArray(variants) || variants.length !== 3 || variants.some((v) => typeof v !== "string" || !v.trim())) {
    throw new Error("reply_intents_require_exactly_three_variants");
  }
  const blocked = SALES_BLOCK_STATES.has(String(salesState).trim().toLowerCase());
  return Object.freeze(CHAT_ADMIN_REPLY_INTENTS.map((entry, index) => Object.freeze({
    ...entry,
    text: variants[index],
    intent: blocked && entry.intent === "verkaufsstark" ? "warm" : entry.intent,
    sales_blocked: blocked && entry.intent === "verkaufsstark",
    auto_send: false,
  })));
}

export function assertChatAdminReplyIntents(variants, salesState = "open") {
  const mapped = mapChatAdminReplyIntents(variants, salesState);
  const intents = new Set(mapped.map((entry) => entry.intent));
  if (!mapped.every((entry) => entry.auto_send === false)) throw new Error("reply_intents_auto_send_forbidden");
  if (!intents.has("kurz") || !intents.has("warm")) throw new Error("reply_intents_meaning_incomplete");
  return mapped;
}

// Display label for the variant at a fixed position; unknown positions
// fall back to an empty string so the UI stays honest.
export function chatAdminReplyIntentLabel(index) {
  return CHAT_ADMIN_REPLY_INTENTS[index]?.intent ?? "";
}

// Display caption for the variant at a fixed position. The intent word
// itself (kurz / warm / verkaufsstark) is part of the caption so the
// meaning stays findable and readable without guessing from prose.
export function chatAdminReplyIntentCaption(index) {
  const entry = CHAT_ADMIN_REPLY_INTENTS[index];
  return entry ? `${entry.intent} · ${entry.meaning}` : "";
}
