import { isIP } from "node:net";

const MAX_SINGLE_IP_HEADER_LENGTH = 128;
const MAX_FORWARDED_FOR_HEADER_LENGTH = 2048;
const MAX_FORWARDED_FOR_HOPS = 32;

function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Normalize a single IP literal without accepting lists, hostnames or arbitrary
 * proxy metadata. IPv4-mapped IPv6 literals are reduced to their IPv4 form so
 * the same client cannot create two rate-limit identities.
 */
export function normalizeClientIp(value) {
  let candidate = clean(value);
  if (!candidate || candidate.length > MAX_SINGLE_IP_HEADER_LENGTH) return null;

  const bracketed = candidate.match(/^\[([^\]]+)\](?::\d{1,5})?$/);
  if (bracketed) candidate = bracketed[1];

  const mappedIpv4 = candidate.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mappedIpv4 && isIP(mappedIpv4[1]) === 4) return mappedIpv4[1];

  const version = isIP(candidate);
  if (version === 4) return candidate;
  if (version === 6) return mappedIpv4Address(candidate) ?? candidate.toLowerCase();
  return null;
}

/** The eight groups of an IPv6 literal in any spelling, or null. */
function ipv6Groups(ip) {
  let compact;
  try {
    compact = new URL(`http://[${ip}]`).hostname.slice(1, -1);
  } catch {
    return null;
  }
  const [head, tail] = compact.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  return tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
}

/** ::ffff:c633:6401 is the IPv4 address 198.51.100.1 in another spelling. */
function mappedIpv4Address(ip) {
  const groups = ipv6Groups(ip);
  if (groups?.slice(0, 6).join(":") !== "0:0:0:0:0:ffff") return null;
  return groups.slice(6).map((group) => Number.parseInt(group, 16)).flatMap((part) => [part >> 8, part & 255]).join(".");
}

/**
 * One visitor for counting purposes. An IPv6 connection usually owns a whole
 * /64 network and can change its address at will, so only that part counts.
 * @param {string} ip
 */
export function visitorNetwork(ip) {
  if (isIP(ip) !== 6) return ip;
  const mapped = mappedIpv4Address(ip);
  if (mapped) return mapped;
  const groups = ipv6Groups(ip);
  return groups ? `${groups.slice(0, 4).join(":")}::/64` : ip;
}

/**
 * Many connections get 256 such networks, a /56, and can switch between them.
 * Null for IPv4, where the address itself is already the visitor.
 * @param {string} ip
 */
export function visitorSite(ip) {
  if (isIP(ip) !== 6 || mappedIpv4Address(ip)) return null;
  const groups = ipv6Groups(ip);
  if (!groups) return null;
  const fourth = (Number.parseInt(groups[3], 16) & 0xff00).toString(16);
  return `${groups.slice(0, 3).join(":")}:${fourth}::/56`;
}

/**
 * nginx uses `$proxy_add_x_forwarded_for`, which appends `$remote_addr` to the
 * right-hand side of any incoming chain. We therefore only accept a fully
 * valid, bounded chain and use its final hop. The client-controlled first hop
 * is never treated as canonical.
 */
export function getLastForwardedForIp(value) {
  const raw = clean(value);
  if (!raw || raw.length > MAX_FORWARDED_FOR_HEADER_LENGTH) return null;

  const parts = raw.split(",").map((part) => part.trim());
  if (!parts.length || parts.length > MAX_FORWARDED_FOR_HOPS) return null;

  const normalized = parts.map(normalizeClientIp);
  if (normalized.some((part) => part === null)) return null;
  return normalized.at(-1) ?? null;
}

function headerValue(headers, name) {
  try {
    return headers?.get?.(name) ?? null;
  } catch {
    return null;
  }
}

/**
 * Resolve the client identity for FanMind's verified direct-nginx topology.
 *
 * Production nginx overwrites X-Real-IP with `$remote_addr`, while
 * CF-Connecting-IP is not a trusted or rewritten header. Consequently:
 *   1. valid X-Real-IP is canonical;
 *   2. a bounded X-Forwarded-For chain may only fall back to its final hop;
 *   3. CF-Connecting-IP and all other client-supplied headers are ignored.
 */
export function resolveTrustedClientIp(headers) {
  const realIp = normalizeClientIp(headerValue(headers, "x-real-ip"));
  if (realIp) return { ip: realIp, source: "x-real-ip" };

  const forwardedIp = getLastForwardedForIp(
    headerValue(headers, "x-forwarded-for"),
  );
  if (forwardedIp) return { ip: forwardedIp, source: "x-forwarded-for-last" };

  return { ip: null, source: "none" };
}

export function getTrustedClientIpValue(headers, fallback = "anonymous") {
  return resolveTrustedClientIp(headers).ip ?? fallback;
}

export {
  MAX_FORWARDED_FOR_HEADER_LENGTH,
  MAX_FORWARDED_FOR_HOPS,
  MAX_SINGLE_IP_HEADER_LENGTH,
};
