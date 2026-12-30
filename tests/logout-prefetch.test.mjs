import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

// A prefetched /logout signs the user out without a click.
const root = new URL("../src/", import.meta.url);

test("no link prefetches /logout", async () => {
  const links = [];
  for (const file of await readdir(root, { recursive: true })) {
    if (!file.endsWith(".tsx")) continue;
    const source = await readFile(new URL(file.replaceAll("\\", "/"), root), "utf8");
    for (const [tag] of source.matchAll(/<Link\b[^>]*href=["{']+\/logout\b[^>]*>/gu)) links.push([file, tag]);
  }
  assert.ok(links.length >= 3, String(links.length));
  for (const [file, tag] of links) assert.match(tag, /prefetch=\{false\}/u, file);
});
