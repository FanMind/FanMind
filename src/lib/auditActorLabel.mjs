// Entries without an email address that an admin made; all others come from the customer.
const ADMIN_ACTIONS = new Set(["free_access_ai_limit_changed"]);

/** Names who made an entry of the operations audit log. */
export function auditActorLabel(entry) {
  if (entry.actor_email) return String(entry.actor_email);
  if (!entry.actor_user_id) return "System";
  return ADMIN_ACTIONS.has(entry.action) ? "Admin" : "Nutzer";
}
