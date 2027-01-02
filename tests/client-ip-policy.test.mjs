import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_FORWARDED_FOR_HEADER_LENGTH,
  MAX_FORWARDED_FOR_HOPS,
  getLastForwardedForIp,
  getTrustedClientIpValue,
  normalizeClientIp,
  resolveTrustedClientIp,
  visitorNetwork,
  visitorSite,
} from "../src/lib/clientIpPolicy.mjs";

function headers(values = {}) {
  const normalized = new Map(
    Object.entries(values).map(([key, value]) => [key.toLowerCase(), value]),
  );
  return {
    get(name) {
      return normalized.get(String(name).toLowerCase()) ?? null;
    },
  };
}

test("single IP normalization accepts IPv4, IPv6 and mapped IPv4 only", () => {
  assert.equal(normalizeClientIp("203.0.113.42"), "203.0.113.42");
  assert.equal(normalizeClientIp("2001:DB8::A"), "2001:db8::a");
  assert.equal(normalizeClientIp("[2001:db8::1]:443"), "2001:db8::1");
  assert.equal(normalizeClientIp("::ffff:192.0.2.9"), "192.0.2.9");
  assert.equal(normalizeClientIp("client.example"), null);
  assert.equal(normalizeClientIp("198.51.100.1, 203.0.113.9"), null);
  assert.equal(normalizeClientIp("198.51.100.1:1234"), null);
});

test("an IPv6 visitor counts by /64 network, an IPv4 visitor by address", () => {
  const network = "2001:db8:1:2::/64";
  for (const ip of ["2001:db8:1:2::1", "2001:db8:1:2:ffff:aaaa:1:9", "2001:0db8:0001:0002::"]) assert.equal(visitorNetwork(ip), network);
  assert.notEqual(visitorNetwork("2001:db8:1:3::1"), network);
  assert.equal(visitorNetwork("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(visitorNetwork("::1"), "0:0:0:0::/64");
  for (const value of ["203.0.113.42", "anonymous", "fe80::1%eth0"]) assert.equal(visitorNetwork(value), value);
});

test("switching between the networks of one IPv6 connection keeps the same site", () => {
  for (const ip of ["2001:db8:1:200::1", "2001:db8:1:2ff::9"]) assert.equal(visitorSite(ip), "2001:db8:1:200::/56");
  assert.equal(visitorSite("2001:db8:1:300::1"), "2001:db8:1:300::/56");
  assert.equal(visitorSite("2001:db8:1:2::1"), "2001:db8:1:0::/56");
  for (const value of ["203.0.113.42", "::ffff:c633:6401", "anonymous", "fe80::1%eth0"]) assert.equal(visitorSite(value), null);
});

test("every spelling of an IPv4 address in IPv6 counts as that address", () => {
  for (const ip of ["::ffff:c633:6401", "::FFFF:198.51.100.1", "0:0:0:0:0:ffff:c633:6401"]) {
    assert.equal(normalizeClientIp(ip), "198.51.100.1");
    assert.equal(visitorNetwork(ip), "198.51.100.1");
  }
});

test("canonical X-Real-IP wins over spoofed forwarding and Cloudflare headers", () => {
  const result = resolveTrustedClientIp(
    headers({
      "x-real-ip": "203.0.113.77",
      "x-forwarded-for": "198.51.100.23, 203.0.113.77",
      "cf-connecting-ip": "192.0.2.66",
    }),
  );

  assert.deepEqual(result, { ip: "203.0.113.77", source: "x-real-ip" });
});

test("X-Forwarded-For fallback uses only the final valid nginx-appended hop", () => {
  assert.equal(
    getLastForwardedForIp("198.51.100.10, 192.0.2.20, 203.0.113.30"),
    "203.0.113.30",
  );

  const result = resolveTrustedClientIp(
    headers({
      "x-real-ip": "invalid",
      "x-forwarded-for": "198.51.100.10, 203.0.113.30",
    }),
  );
  assert.deepEqual(result, {
    ip: "203.0.113.30",
    source: "x-forwarded-for-last",
  });
});

test("CF-Connecting-IP is ignored when nginx does not establish Cloudflare trust", () => {
  const result = resolveTrustedClientIp(
    headers({ "cf-connecting-ip": "203.0.113.88" }),
  );
  assert.deepEqual(result, { ip: null, source: "none" });
  assert.equal(getTrustedClientIpValue(headers({ "cf-connecting-ip": "203.0.113.88" })), "anonymous");
});

test("invalid, ambiguous and overlong forwarding chains fail closed", () => {
  assert.equal(getLastForwardedForIp("198.51.100.1, not-an-ip, 203.0.113.2"), null);
  assert.equal(getLastForwardedForIp("198.51.100.1, , 203.0.113.2"), null);
  assert.equal(
    getLastForwardedForIp(Array(MAX_FORWARDED_FOR_HOPS + 1).fill("203.0.113.1").join(",")),
    null,
  );
  assert.equal(
    getLastForwardedForIp("1".repeat(MAX_FORWARDED_FOR_HEADER_LENGTH + 1)),
    null,
  );

  const result = resolveTrustedClientIp(
    headers({
      "x-real-ip": "203.0.113.1, 198.51.100.1",
      "x-forwarded-for": "malformed",
      "cf-connecting-ip": "203.0.113.9",
    }),
  );
  assert.deepEqual(result, { ip: null, source: "none" });
});
