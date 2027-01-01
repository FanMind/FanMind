import { createHmac, timingSafeEqual } from "node:crypto";
import { readBoundedFormDataRequest } from "./httpMutationPolicy.mjs";
import { socialTarget, SocialProviderError } from "./socialProviderPolicy.mjs";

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

// The code proves only when a deletion finished. It holds no account data, and
// FanMind stores nothing about the request.
const receiptMark = (secret, time) => hmac(secret, `threads-deletion:${time}`).toString("hex").slice(0, 32);
export function threadsDeletionCode(secret, now = Date.now()) {
  const time = Math.floor(now / 1000).toString(16).padStart(8, "0");
  return time + receiptMark(secret, time);
}
export function threadsDeletionTime(code, secret) {
  if (typeof code !== "string" || !/^[a-f0-9]{40}$/u.test(code) || !secret) return null;
  const time = code.slice(0, 8);
  return same(Buffer.from(receiptMark(secret, time)), Buffer.from(code.slice(8))) ? new Date(Number.parseInt(time, 16) * 1000) : null;
}

function statusPage(code, secret) {
  const time = threadsDeletionTime(code, secret);
  const day = time?.toISOString().slice(0, 10);
  const text = time
    ? `Deine Threads-Verbindung und der gespeicherte Zugang wurden am ${day} aus FanMind gelöscht.\n\nYour Threads connection and its stored access were deleted from FanMind on ${day}.\n`
    : "Zu diesem Code gibt es keine Löschbestätigung. Hilfe: fanmind@fanmind.ch\n\nThere is no deletion confirmation for this code. Help: fanmind@fanmind.ch\n";
  return new Response(text, { status: time ? 200 : 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
}

export async function handleThreadsRemoval({ request, action, store, env = process.env }) {
  try {
    const origin = socialTarget(env);
    const secret = env.FANMIND_THREADS_CLIENT_SECRET;
    if (!secret) throw new SocialProviderError("pilot_unavailable");
    if (action === "data-deletion" && request.method === "GET") return statusPage(new URL(request.url).searchParams.get("code"), secret);
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const form = await readBoundedFormDataRequest(request, MAX_BYTES);
    const signed = form.ok ? readThreadsSignedRequest(form.value.get("signed_request"), secret) : null;
    if (!signed) return json({ error: "signature_invalid" }, 400);
    // A repeated old request must not remove a connection made after it.
    await store.removeAccount("threads", signed.accountId, signed.issuedAt);
    if (action === "deauthorize") return json({ removed: true });
    const code = threadsDeletionCode(secret);
    return json({ url: `${origin}/api/integrations/social/threads/data-deletion?code=${code}`, confirmation_code: code });
  } catch {
    // No success without a confirmed deletion, and no internal detail.
    return json({ error: "temporarily_unavailable" }, 503);
  }
}
