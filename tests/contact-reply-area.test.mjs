import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replace(/\r\n/gu, "\n");

function run(code, imports = {}) {
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, (name) => {
    if (name === "react/jsx-runtime") return require(name);
    return imports[name] ?? { default: new Proxy({}, { get: (_, key) => String(key) }) };
  });
  return exports;
}

const page = await read("src/app/fans/[id]/page.tsx");
const replies = await read("src/app/fans/[id]/AiReplySuggestions.tsx");
const css = await read("src/app/fans/[id]/fan-detail.module.css");
const copy = run(await read("src/lib/workspaceCopy.ts"));

const modesStart = page.indexOf("const defaultReplyModes");
const { defaultReplyModes } = run(
  `${page.slice(modesStart, page.indexOf("];", modesStart) + 2)}\nexport { defaultReplyModes };`,
);

/** Runs the component with plain state, so clicks and typing can be tried without a browser. */
function mount(props) {
  const state = [];
  let at = 0;
  const react = {
    useState: (first) => {
      const index = at++;
      if (!(index in state)) state[index] = first;
      return [state[index], (next) => { state[index] = typeof next === "function" ? next(state[index]) : next; }];
    },
    useMemo: (make) => make(),
    useEffect: () => {},
  };
  const { AiReplySuggestions } = run(replies, {
    react,
    "@/lib/workspaceCopy": copy,
    "@/lib/unfinishedFeatures": { showUnfinished: {} },
    "../actions": {},
    "./OriginalChannelButton": { OriginalChannelButton: "original-channel" },
    "./CreatorFanReview": { CreatorFanReview: "creator-review" },
  });
  return () => { at = 0; return AiReplySuggestions(props); };
}
const all = (node, found = []) => {
  if (Array.isArray(node)) node.forEach((child) => all(child, found));
  else if (node && typeof node === "object") { found.push(node); all(node.props?.children, found); }
  return found;
};
const text = (node) =>
  Array.isArray(node) ? node.map(text).join("") : node && typeof node === "object" ? text(node.props?.children) : typeof node === "string" || typeof node === "number" ? String(node) : "";
const contact = {
  contactId: "c1", displayName: "Sandra", handle: null, sourcePlatform: "instagram", language: "de",
  status: null, tags: null, summary: null, latestInboundMessage: "Hallo", conversationId: "v1",
};

test("tone and instruction are collapsed, the chosen tone stays readable", () => {
  for (const [locale, closed, chosen] of [
    ["de", "▾ Tonart: Freundlich · Anweisung ergänzen", "▾ Tonart: Kurz & direkt · mit Zusatzanweisung"],
    ["en", "▾ Tone: Friendly · Add instruction", "▾ Tone: Short & direct · with instruction"],
  ]) {
    const render = mount({ contact, modes: defaultReplyModes, locale });
    const details = () => all(render()).find((node) => node.type === "details");
    assert.ok(details(), "a details element");
    assert.equal(details().props.open, undefined, "closed at first");
    assert.equal(text(all(details()).find((node) => node.type === "summary")), closed);

    const inside = all(details());
    const tones = inside.filter((node) => node.type === "button");
    assert.equal(tones.length, 6);
    assert.deepEqual(tones.map((node) => node.props["aria-pressed"]), [true, false, false, false, false, false]);
    tones[1].props.onClick();
    inside.find((node) => node.type === "textarea").props.onChange({ target: { value: " Bitte kurz " } });
    assert.equal(text(all(details()).find((node) => node.type === "summary")), chosen);
    assert.equal(all(details()).find((node) => node.type === "textarea").props.value, " Bitte kurz ");
  }
});

test("the create button comes right after the collapsed options and outside of them", () => {
  const nodes = all(mount({ contact, modes: defaultReplyModes, locale: "de" })());
  const details = nodes.find((node) => node.type === "details");
  const create = nodes.find((node) => node.type === "button" && text(node) === "KI-Vorschläge erzeugen");
  assert.ok(create);
  assert.ok(!all(details).includes(create));
  assert.ok(nodes.indexOf(create) < nodes.findIndex((node) => node.type === "creator-review"));
});

test("the request to the AI route is byte for byte the same as before", async () => {
  const before = globalThis.fetch;
  const bodies = [];
  globalThis.fetch = async (url, init) => {
    bodies.push([url, init.method, init.body]);
    return { ok: false, json: async () => null };
  };
  try {
    const render = mount({ contact, modes: defaultReplyModes, locale: "de" });
    const click = async () => {
      all(render()).find((node) => node.type === "button" && text(node) === "KI-Vorschläge erzeugen").props.onClick();
      await new Promise((resolve) => setImmediate(resolve));
    };
    await click();
    all(render()).filter((node) => node.type === "button")[2].props.onClick();
    all(render()).find((node) => node.type === "textarea").props.onChange({ target: { value: " Bitte kurz " } });
    await click();
  } finally {
    globalThis.fetch = before;
  }
  assert.deepEqual(bodies, [
    ["/api/ai/reply-suggestions", "POST", '{"contactId":"c1","conversationId":"v1","responseMode":"Freundlich: warm, persönlich und hilfreich","responseInstruction":""}'],
    ["/api/ai/reply-suggestions", "POST", '{"contactId":"c1","conversationId":"v1","responseMode":"Verkaufsorientiert: vorsichtig verkaufsorientiert ohne Druck","responseInstruction":"Bitte kurz"}'],
  ]);
});

test("the history opens at the newest message without a script and keeps its order", () => {
  assert.match(css, /\n\.timelineScroll \{\n {2}display: flex;\n {2}flex-direction: column-reverse;\n {2}max-height: clamp\(220px, 36vh, 680px\);/u);
  assert.match(css, /\n\.timelineScroll:focus-visible \{\n {2}outline: 2px solid/u);
  // Only the box is turned around, so it needs exactly one child: the list in its old order.
  assert.match(page, /className=\{styles\.timelineScroll\}\s+role="region"\s+tabIndex=\{0\}\s+>\s+<div className=\{styles\.timeline\}>\s+\{timeline\.length \? \(\s+timeline\.map\(/u);
  assert.match(page, /<div\s+aria-label=\{wt\(locale, "Nachrichtenverlauf"\)\}\s+className=\{styles\.timelineScroll\}/u);
  assert.doesNotMatch(page, /timeline[^;\n]*\.reverse\(\)/u);
});

test("nothing stands between the newest message and the suggestions", () => {
  const history = page.indexOf("{timeline.length ? (");
  assert.notEqual(history, -1);
  const suggestions = page.indexOf("<AiReplySuggestions", history);
  const between = page.slice(history, suggestions);
  for (const part of ["<ManualMessageForm ", "styles.syncBox", "<FacebookReplyTargetCard"]) {
    assert.ok(!between.includes(part), part);
    assert.ok(page.includes(part), `${part} is still on the page`);
  }
});

test("moved small texts use the lighter grey that stays readable at the lowest brightness", () => {
  for (const selector of [".metric dt,", ".reportSafetyNote {", "\n.messageMeta {", "\n.messageTime {\n  padding-top: 8px;", "\n.syncHint {\n  margin: 0;", ".promptProfileBar small {"]) {
    const from = css.indexOf(selector);
    assert.notEqual(from, -1, selector);
    assert.match(css.slice(from, css.indexOf("}", from)), /color: #a8b6c9;/u, selector);
  }
});

test("the contact head keeps every detail", () => {
  const head = page.slice(page.indexOf("className={styles.contactHeader}"), page.indexOf("className={styles.workbenchGrid}"));
  for (const label of ["Fan-Aktionen", "Top-Fan", "Demo-Modus", "Inhaber", "Letzter Kontakt", "Kontakt seit", "Primärkanal", "Offene Follow-ups"]) {
    assert.ok(head.includes(`wt(locale, "${label}")`), label);
  }
  assert.match(head, /<TopFanToggleForm/u);
});

test("the last contact is the newest message of the history, not the last change of the contact", () => {
  const start = page.indexOf("function getLastContactAt(");
  assert.notEqual(start, -1);
  const { getLastContactAt } = run(`${page.slice(start, page.indexOf("\n}\n", start) + 3)}\nexport { getLastContactAt };`);
  assert.equal(getLastContactAt([
    { created_at: "2026-11-10T09:00:00Z" },
    { created_at: "2026-11-13T00:40:00+00:00" },
    { created_at: null },
    { created_at: "2026-11-13T00:19:00Z" },
  ]), "2026-11-13T00:40:00+00:00");
  assert.equal(getLastContactAt([]), null);

  const head = page.slice(page.indexOf("className={styles.contactHeader}"), page.indexOf("className={styles.workbenchGrid}"));
  assert.doesNotMatch(head, /contact\.updated_at/u);
  assert.match(head, /formatDate\(lastContactAt, locale\)/u);
  assert.match(head, /wt\(locale, "Noch keine Nachricht"\)/u);
  // All messages of the contact, whatever channel or source is selected.
  assert.match(page, /const lastContactAt = getLastContactAt\(messages\);/u);
  assert.equal(copy.wt("en", "Noch keine Nachricht"), "No message yet");
});
