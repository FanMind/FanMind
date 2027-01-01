import assert from "node:assert/strict";
import test from "node:test";

import {
  filterFanGroupsByTag,
  findPossibleDuplicates,
  getAvailableFanTags,
  getFansListHref,
  isProviderHandle,
  normalizeFanTag,
} from "../src/app/fans/filtering.mjs";

test("normalizes and compares tags exactly without substring matches", () => {
  const groups = [
    { id: "vip", tags: [" VIP "] },
    { id: "vip-plus", tags: ["VIP-plus"] },
    { id: "name-only", displayName: "VIP", tags: [] },
    { id: "note-only", note: "VIP", tags: [] },
  ];

  assert.equal(normalizeFanTag(" VIP "), "vip");
  assert.deepEqual(filterFanGroupsByTag(groups, "vip").map(({ id }) => id), ["vip"]);
  assert.deepEqual(filterFanGroupsByTag(groups, " VIP ").map(({ id }) => id), ["vip"]);
  assert.deepEqual(filterFanGroupsByTag(groups, ""), groups);
});

test("builds options only from active contacts and deduplicates case-insensitively", () => {
  assert.deepEqual(
    getAvailableFanTags([
      { status: "active", tags: ["VIP", " Newsletter "] },
      { status: "new", tags: [" vip ", "", "Berlin"] },
      { status: " archived ", tags: ["Archived only", "newsletter"] },
    ]),
    ["Berlin", "Newsletter", "VIP"],
  );
});

test("a grouped fan matches a tag present on any allowed contact in the group", () => {
  const groups = [
    { id: "grouped", tags: ["Newsletter", "VIP"] },
    { id: "other", tags: ["Lead"] },
  ];

  assert.deepEqual(filterFanGroupsByTag(groups, "vip").map(({ id }) => id), ["grouped"]);
});

test("tag filtering composes with channel and text search", () => {
  const groups = [
    { id: "anna", name: "Anna", platforms: ["instagram"], tags: ["VIP"] },
    { id: "bert", name: "Bert", platforms: ["instagram"], tags: ["VIP-plus"] },
    { id: "cara", name: "Cara", platforms: ["facebook"], tags: ["vip"] },
  ];
  const combined = filterFanGroupsByTag(
    groups.filter((group) => group.platforms.includes("instagram")),
    " VIP ",
  ).filter((group) => group.name.toLowerCase().includes("ann"));

  assert.deepEqual(combined.map(({ id }) => id), ["anna"]);
  assert.deepEqual(filterFanGroupsByTag(groups, "unknown"), []);
});

test("URL helpers preserve search, channel and locale while changing or clearing tag", () => {
  assert.equal(
    getFansListHref({
      channel: "instagram",
      searchQuery: " Anna ",
      tag: " VIP ",
      locale: "en",
    }),
    "/fans?channel=instagram&q=Anna&tag=VIP&lang=en#fans-list",
  );
  assert.equal(
    getFansListHref({
      channel: "instagram",
      searchQuery: "Anna",
      locale: "en",
    }),
    "/fans?channel=instagram&q=Anna&lang=en#fans-list",
  );
  assert.equal(getFansListHref({ tag: "   " }), "/fans#fans-list");
});

test("the edit, merge and archive addresses keep the filters of the list", () => {
  assert.equal(
    getFansListHref({ tag: "VIP", locale: "en", edit: "b", mergeWith: "a" }),
    "/fans?tag=VIP&lang=en&edit=b&merge=a#fans-list",
  );
  assert.equal(getFansListHref({ mergeWith: "a" }), "/fans#fans-list");
  assert.equal(getFansListHref({ archive: true }), "/fans?view=archive#fans-list");
});

test("sender ids of the providers are told apart from names people typed", () => {
  for (const handle of ["178414000000000001", "10000000-0000-4000-8000-000000000001:41000000123"]) {
    assert.equal(isProviderHandle(handle), true, handle);
  }
  assert.equal(isProviderHandle("+436601234567", "whatsapp"), true);
  assert.equal(isProviderHandle("+436601234567", "manual"), false);
  for (const handle of ["@sandra", "sandra1990", "", null]) assert.equal(isProviderHandle(handle, "whatsapp"), false);
});

test("possible duplicates share a name or a readable handle, placeholders and sender ids do not count", () => {
  const fan = (key, name, ...handles) => ({ key, name, handles });
  const keys = (fans) => findPossibleDuplicates(fans).map((group) => group.map(({ key }) => key));
  assert.deepEqual(keys([fan("a", "Zoë Müller", "@zoe"), fan("b", "zoe  muller"), fan("c", "Bert")]), [["a", "b"]]);
  assert.deepEqual(keys([fan("a", "Anna", "@anna.k"), fan("b", "A. K.", "Anna_K")]), [["a", "b"]]);
  // The same pair is shown once, even when name and handle match.
  assert.equal(keys([fan("a", "Anna", "@anna"), fan("b", "Anna", "anna")]).length, 1);
  assert.deepEqual(keys([
    fan("a", "Instagram Nutzer", "178414000000000001"),
    fan("b", "Instagram Nutzer", "178414000000000001"),
    fan("c", "Website-Besucher"), fan("d", "Website-Besucher"), fan("e", null), fan("f", ""),
  ]), []);
});
