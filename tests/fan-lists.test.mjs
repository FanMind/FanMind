import assert from "node:assert/strict";
import test from "node:test";

import { buildFanLists, getActiveFanList, parseListTag } from "../src/app/fans/fanLists.mjs";

const now = new Date("2027-01-31T12:00:00Z");
const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
const fan = (key, extra = {}) => ({
  key, contacts: [{ id: key, status: "active", created_at: ago(200) }], nextFollowup: null, isTopFan: false, ...extra,
});
const message = (contact_id, days, direction = "inbound") => ({ contact_id, direction, created_at: ago(days) });
const keys = (lists) => Object.fromEntries(Object.entries(lists).map(([list, fans]) => [list, [...fans]]));

test("each list follows its rule", () => {
  const groups = [
    fan("waiting"),
    fan("answered"),
    fan("noted"),
    fan("due", { nextFollowup: { due_date: "2027-01-31" } }),
    fan("later", { nextFollowup: { due_date: "2027-02-01" }, isTopFan: true }),
    fan("fresh", { contacts: [{ id: "fresh", created_at: ago(2) }] }),
    // A new channel of a known fan is no new fan.
    fan("known", { contacts: [{ id: "k1", created_at: ago(1) }, { id: "k2", created_at: ago(99) }] }),
    fan("rest", { contacts: [{ id: "rest", status: "do_not_push", created_at: ago(99) }] }),
  ];
  const messages = [
    message("waiting", 1), message("waiting", 2, "outbound"),
    message("answered", 1, "outbound"), message("answered", 2),
    message("noted", 1, "internal"), message("noted", 40),
    message("k1", 3, "outbound"), message("due", 31, "outbound"), message("stranger", 1),
  ];
  assert.deepEqual(keys(buildFanLists({ groups, messages, now })), {
    waiting: ["waiting", "noted"], due: ["due"], new: ["fresh"], top: ["later"], quiet: ["noted", "due", "later"],
  });
});

test("the quiet list is missing when the messages do not reach back thirty days", () => {
  const groups = [fan("a")];
  const many = (days) => Array.from({ length: 1000 }, () => message("b", days));
  assert.equal("quiet" in buildFanLists({ groups, messages: many(5), now }), false);
  assert.deepEqual([...buildFanLists({ groups, messages: many(31), now }).quiet], ["a"]);
  assert.deepEqual([...buildFanLists({ groups, messages: [], now }).quiet], ["a"]);
});

test("only known lists and single tags are accepted", () => {
  assert.deepEqual(["due", ["top", "x"], "constructor", undefined].map(getActiveFanList), ["due", "top", "", ""]);
  assert.deepEqual([" Konzert   Wien ", "a,b", "x".repeat(41), "", null].map(parseListTag), ["Konzert Wien", "", "", "", ""]);
});
