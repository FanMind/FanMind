import { createHmac, timingSafeEqual } from "node:crypto";
import { readBoundedFormDataRequest } from "./httpMutationPolicy.mjs";
import { socialClientSecret, socialErrorCode, socialTarget, SocialProviderError } from "./socialProviderPolicy.mjs";

// Meta calls these two addresses itself, without a FanMind login: one when a
// person removes FanMind in Threads, one when they ask for data deletion. Only
// Meta's signature authorizes the request. They keep working while the pilot
// switch is off; the isolated Staging target stays mandatory.
export const THREADS_REMOVAL_ACTIONS = Object.freeze(["deauthorize", "data-deletion"]);
const MAX_BYTES = 8192;
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
const json = (value, status = 200) => Response.json(value, { status, headers });
const hmac = (secret, value) => createHmac("sha256", secret).update(value).digest();
const same = (a, b) => a.length === b.length && timingSafeEqual(a, b);

/** Returns the signed Threads account, or null for anything Meta did not sign. */
export function readThreadsSignedRequest(value, secret) {
  if (typeof value !== "string" || !secret) return null;
  const match = /^([A-Za-z0-9_-]{43})=?\.([A-Za-z0-9_-]{1,4096}={0,2})$/u.exec(value);
  if (!match || !same(hmac(secret, match[2]), Buffer.from(match[1], "base64url"))) return null;
  try {
    // A numeric ID can exceed JavaScript's safe range, so keep its digits.
    const text = Buffer.from(match[2], "base64url").toString("utf8").replace(/("user_id"\s*:\s*)(\d+)(?=\s*[,}])/u, '$1"$2"');
    const payload = JSON.parse(text);
    if (String(payload.algorithm).toUpperCase() !== "HMAC-SHA256" || typeof payload.user_id !== "string" || !/^\d{1,64}$/u.test(payload.user_id)
      || !Number.isSafeInteger(payload.issued_at) || payload.issued_at <= 0 || payload.issued_at > 8.64e12) return null;
    return { accountId: payload.user_id, issuedAt: new Date(payload.issued_at * 1000).toISOString() };
  } catch { return null; }
}

// Fixed codes only: never the account, the request or a secret. Anyone can call
// these addresses, so results of unsigned calls share one line per minute and
// kind; the next line counts what was left out. Signed results are always kept.
// Genuine requests are never refused because of other people's invalid calls.
const UNSIGNED_LOG_WINDOW_MS = 60000;
const unsignedLog = new Map();
function log(action, result, signed, now = Date.now()) {
  let line = `THREADS_REMOVAL action=${action} result=${result}`;
  if (!signed) {
    const entry = unsignedLog.get(line);
    if (entry && now >= entry.since && now - entry.since < UNSIGNED_LOG_WINDOW_MS) { entry.skipped += 1; return; }
    unsignedLog.set(line, { since: now, skipped: 0 });
    if (entry?.skipped) line += ` skipped=${entry.skipped}`;
  }
  if (["deleted", "none"].includes(result)) console.info(line); else console.warn(line);
}

// The code proves when a request finished and with which result. It holds no
// account data, and FanMind stores nothing about the request.
const RESULT_MARKS = Object.freeze({ deleted: "d", none: "0" });
const receiptMark = (secret, head) => hmac(secret, `threads-deletion:${head}`).toString("hex").slice(0, 32);
export function threadsDeletionCode(secret, result, now = Date.now()) {
  if (!Object.hasOwn(RESULT_MARKS, result)) throw new SocialProviderError("storage_unavailable");
  const head = Math.floor(now / 1000).toString(16).padStart(8, "0") + RESULT_MARKS[result];
  return head + receiptMark(secret, head);
}
export function readThreadsDeletionCode(code, secret) {
  if (typeof code !== "string" || !/^[a-f0-9]{8}[d0][a-f0-9]{32}$/u.test(code) || !secret) return null;
  const head = code.slice(0, 9);
  if (!same(Buffer.from(receiptMark(secret, head)), Buffer.from(code.slice(9)))) return null;
  return { day: new Date(Number.parseInt(head.slice(0, 8), 16) * 1000).toISOString().slice(0, 10), result: head[8] === "d" ? "deleted" : "none" };
}

const germanDay = (day) => day.split("-").reverse().join(".");
const statusText = {
  deleted: (day) => [`Deine Threads-Verbindung und der gespeicherte Zugang wurden am ${germanDay(day)} aus FanMind gelöscht.`,
    `Your Threads connection and its stored access were deleted from FanMind on ${day}.`],
  none: (day) => [`Am ${germanDay(day)} war in FanMind keine Verbindung zu dem Threads-Konto gespeichert, das Meta genannt hat. Es wurde nichts gelöscht. Siehst du in FanMind unter Kanäle noch eine Threads-Verbindung, trenne sie dort oder schreib an fanmind@fanmind.ch.`,
    `On ${day}, FanMind had no stored connection for the Threads account named by Meta. Nothing was deleted. If FanMind still shows a Threads connection under Channels, disconnect it there or write to fanmind@fanmind.ch.`],
  removeAccess: ["Entferne FanMind bitte auch bei Threads: Kontoeinstellungen, Website-Berechtigungen.", "Please also remove FanMind in Threads: Account settings, Website permissions."],
  unknown: ["Zu diesem Code gibt es keine Auskunft. Hilfe: fanmind@fanmind.ch", "There is no information for this code. Help: fanmind@fanmind.ch"],
};
function statusPage(code, secret) {
  const receipt = readThreadsDeletionCode(code, secret);
  const parts = receipt ? [statusText[receipt.result](receipt.day), statusText.removeAccess] : [statusText.unknown];
  const text = [0, 1].map((language) => parts.map((part) => part[language]).join("\n")).join("\n\n");
  return new Response(`${text}\n`, { status: receipt ? 200 : 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
}

export async function handleThreadsRemoval({ request, action, store, env = process.env }) {
  let signed = null;
  try {
    const origin = socialTarget(env);
    const secret = socialClientSecret("threads", env);
    if (!secret) throw new SocialProviderError("pilot_unavailable");
    if (action === "data-deletion" && request.method === "GET") return statusPage(new URL(request.url).searchParams.get("code"), secret);
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const form = await readBoundedFormDataRequest(request, MAX_BYTES);
    signed = form.ok ? readThreadsSignedRequest(form.value.get("signed_request"), secret) : null;
    if (!signed) { log(action, "signature_invalid", false); return json({ error: "signature_invalid" }, 400); }
    // A repeated old request must not remove a connection made after it.
    const result = await store.removeAccount("threads", signed.accountId, signed.issuedAt);
    if (!["deleted", "none", "newer"].includes(result)) throw new SocialProviderError("storage_unavailable");
    log(action, result, true);
    if (action === "deauthorize") return json({ removed: result === "deleted" });
    // Data is still stored, so there is nothing to confirm.
    if (result === "newer") return json({ error: "connection_newer" }, 409);
    const code = threadsDeletionCode(secret, result);
    return json({ url: `${origin}/api/integrations/social/threads/data-deletion?code=${code}`, confirmation_code: code });
  } catch (error) {
    // No success without a confirmed result, and no internal detail.
    log(action, socialErrorCode(error), signed !== null);
    return json({ error: "temporarily_unavailable" }, 503);
  }
}
