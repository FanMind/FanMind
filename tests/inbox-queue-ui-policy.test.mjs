import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { getInboxMessageTexts, sortInboxItemsForView } from "../src/lib/inboxViewPolicy.mjs";

const pagePath = new URL("../src/app/inbox/page.tsx", import.meta.url);
const navigationPath = new URL("../src/lib/workspaceNavigation.ts", import.meta.url);

test("workspace navigation exposes the real inbox", async () => {
  const navigation = await readFile(navigationPath, "utf8");

  assert.match(navigation, /localizedWorkspaceHref\("\/inbox", locale\)/u);
  assert.match(navigation, /return `\$\{url\.pathname\}\$\{url\.search\}\$\{url\.hash\}`/u);
  assert.match(navigation, /active: activeRoute === "inbox"/u);
});

test("inbox uses one unified queue instead of replacing follow-ups", async () => {
  const page = await readFile(pagePath, "utf8");

  assert.match(page, /buildUnifiedInboxQueue\([\s\S]*?conversations:[\s\S]*?followups:/u);
  assert.doesNotMatch(page, /activeConversations\.length\s*\?/u);
  assert.match(page, /if \(!contactFollowups\.length\) continue;/u);
});

test("queue has no inactive selection controls and one waiting label", async () => {
  const page = await readFile(pagePath, "utf8");

  assert.doesNotMatch(page, /type="checkbox"/u);
  assert.doesNotMatch(page, />Auswahl</u);
  assert.equal(page.match(/inboxText\(locale, "Wartet seit"\)/gu)?.length, 1);
});

test("comments are newest first and other views keep the queue order", () => {
  const items = [
    { id: "old", lastMessageAt: "2027-01-01T08:00:00+00:00" },
    { id: "new", lastMessageAt: "2027-01-01T12:00:00+00:00" },
    { id: "mid", lastMessageAt: "2027-01-01T10:00:00+00:00" },
  ];
  const ids = (view) => sortInboxItemsForView(items, view).map((item) => item.id);

  assert.deepEqual(ids("comments"), ["new", "mid", "old"]);
  assert.deepEqual(ids("all"), ["old", "new", "mid"]);
  assert.deepEqual(ids("chats"), ["old", "new", "mid"]);
  assert.equal(items[0].id, "old");
});

test("a queue row shows the same message only once", () => {
  assert.deepEqual(getInboxMessageTexts("Servus", "Servus"), ["Servus"]);
  assert.deepEqual(getInboxMessageTexts("Servus", " Servus\n"), ["Servus"]);
  assert.deepEqual(getInboxMessageTexts("Servus", undefined), ["Servus"]);
  assert.deepEqual(getInboxMessageTexts("Servus", "Griass di"), ["Servus", "Griass di"]);
  assert.deepEqual(getInboxMessageTexts("Servus", "Servus beinand"), ["Servus", "Servus beinand"]);
  const long = "a".repeat(300);
  assert.deepEqual(getInboxMessageTexts(long.slice(0, 240), long), [long]);
});

test("view tabs count with the active channel, filter and search", async () => {
  const page = await readFile(pagePath, "utf8");

  assert.match(page, /filterQueueItems\(getViewItems\(view\), activeFilter, searchQuery\)\.length/u);
  assert.match(page, /matchesInboxView\(item, view\) && matchesInboxChannel\(item, activeChannel\)/u);
  assert.match(page, /\["comments", "Kommentare"\]/u);
  assert.match(page, /activeView === "comments" \? "KI-Antwort vorschlagen" : "Antwort vorbereiten"/u);
});
