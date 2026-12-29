// Daily is for explicitly released accounts only: platform admins and the
// server-owned list FANMIND_DAILY_TEST_EMAILS (comma separated). An empty or
// missing list means admins only. Catalog visibility is never authorization.
function normalizeEmail(value) {
  return String(value ?? "").trim().toLowerCase();
}

export function parseDailyTestEmails(value) {
  return String(value ?? "").split(",").map(normalizeEmail).filter(Boolean);
}

export function isDailyAccessAllowed({ user, isPlatformAdmin, allowedEmails } = {}) {
  const email = normalizeEmail(user?.email);
  // Admins and listed addresses count only as the confirmed Auth account
  // address. Editable user_metadata is never consulted.
  if (!email || !user.email_confirmed_at) return false;
  return isPlatformAdmin === true || parseDailyTestEmails(allowedEmails).includes(email);
}
