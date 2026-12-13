// Fanmind referral attribution (P1 Aufgabe 12): pure policy.
// A new fan counts for the referrer only when the code was present at
// registration and the first paidFanMind purchase happens inside the
// attribution window. Self-referrals and double counting always fail
// closed. This module never pays out anything; it only decides whether
// an attribution may be recorded.
export class ReferralAttributionError extends Error {
  constructor(code) {
    super(code);
    this.name = "ReferralAttributionError";
    this.code = code;
  }
}

function fail(code) {
  throw new ReferralAttributionError(code);
}

export const REFERRAL_ATTRIBUTION_WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;

export function normalizeReferralCode(value) {
  if (typeof value !== "string") fail("referral_code_invalid");
  const code = value.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{3,31}$/u.test(code)) fail("referral_code_invalid");
  return code;
}

function timeOf(value, code) {
  const time = value instanceof Date ? value.getTime() : typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(time)) fail(code);
  return time;
}

// input: { referralCode, referrerUserId, newUserId, registeredAt,
//          firstPaidAt, alreadyAttributed }
export function evaluateReferralAttribution(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("referral_input_invalid");
  const code = normalizeReferralCode(input.referralCode);
  const referrer = typeof input.referrerUserId === "string" ? input.referrerUserId.trim() : "";
  const newUser = typeof input.newUserId === "string" ? input.newUserId.trim() : "";
  if (!referrer || !newUser) fail("referral_user_missing");
  if (referrer === newUser) fail("referral_self_blocked");
  if (input.alreadyAttributed === true) fail("referral_already_attributed");
  const registeredAt = timeOf(input.registeredAt, "referral_registration_time_invalid");
  const firstPaidAt = timeOf(input.firstPaidAt, "referral_first_paid_time_invalid");
  if (firstPaidAt < registeredAt) fail("referral_paid_before_registration");
  const windowDays = Number.isSafeInteger(input.windowDays) && input.windowDays > 0
    ? input.windowDays
    : REFERRAL_ATTRIBUTION_WINDOW_DAYS;
  if (firstPaidAt - registeredAt > windowDays * DAY_MS) fail("referral_window_expired");
  return Object.freeze({
    attributed: true,
    referral_code: code,
    referrer_user_id: referrer,
    new_user_id: newUser,
    window_days: windowDays,
  });
}
