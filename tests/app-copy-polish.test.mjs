import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

// Point 55: plain wording in the signed-in app, in German and English.
const read = async (path) => (await readFile(path, "utf8")).replaceAll("\r\n", "\n");

function run(source, modules = {}) {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const target = { exports: {} };
  new Function("module", "exports", "require", outputText)(target, target.exports, (id) => modules[id] ?? {});
  return target.exports;
}

const { wt } = run(await read("src/lib/workspaceCopy.ts"));
const { st } = run(await read("src/lib/settingsCopy.ts"), { "@/lib/workspaceCopy": { wt } });

const folders = ["dashboard", "fans", "top-fans", "followups", "inbox", "channels", "reach", "reactivation", "onboarding", "settings"];
const files = ["src/app/error.tsx", "src/app/account-deletion/page.tsx", "src/lib/workspaceCopy.ts", "src/lib/settingsCopy.ts", "src/lib/settingsNotices.ts", "src/lib/referrals.ts"];
for (const folder of [...folders.map((name) => `src/app/${name}`), "src/components"]) {
  for (const name of await readdir(folder, { recursive: true })) {
    if (/\.tsx?$/u.test(name) && !/^landing/u.test(name)) files.push(`${folder}/${name.replaceAll("\\", "/")}`);
  }
}

/** Visible strings only: no comments, no imports, no keys of the code. */
async function strings(path) {
  const found = [];
  const walk = (node) => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      found.push(node.text.replace(/\s+/gu, " "));
    }
    ts.forEachChild(node, walk);
  };
  walk(ts.createSourceFile(path, await read(path), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return found;
}

test("no internal words, no wrong grammar and no formal address in the app", async () => {
  const wrong = /Supabase(?: Auth|-Session| Service)|[Ss]ervice[ -][Rr]ole|Fan-Workbench|Conversation Workbench|Empty State|Connector-Aktionen|Reply-Targets|Kontakt-Datensatz|Kanal-Datensätze|LocalStorage|Preference-Logik|Sicherer Flow|All-time-Anteil|historisches done|Gerhard in der Demo|AI-Kapazität|Providerkosten|begleiteten Setup|Begleitetes Setup|\bist geschützt: |Nächster Follow-up|Sie werden|\bSie sich\b|Sende manuell|Memory gespeichert|Demo Modus|Top Fans?\b(?=.*(?:mark|geschützt))|SEPA/u;
  assert.ok(files.length > 90, String(files.length));
  for (const path of files) {
    for (const text of await strings(path)) assert.doesNotMatch(text, wrong, `${path}: ${text.slice(0, 80)}`);
  }
});

test("the follow-up rate is explained without field names, in both languages", async () => {
  const text = "Anteil erledigter Follow-ups an allen offenen und erledigten Follow-ups dieses Workspace, über den gesamten Zeitraum. Keine Conversion- oder Umsatzkennzahl.";
  assert.ok((await read("src/components/WorkspaceKpiStrip.tsx")).includes(`"${text}"`));
  assert.match(wt("en", text), /^Share of completed follow-ups .* Not a conversion or revenue metric\.$/u);
  assert.doesNotMatch(wt("en", text), /\bdone\b|historical/u);
});

test("English pages have an English browser title, German pages keep theirs", async () => {
  for (const [page, up] of [["dashboard", ".."], ["fans", ".."], ["fans/[id]", "../.."], ["top-fans", ".."], ["followups", ".."], ["inbox", ".."], ["channels", ".."], ["reactivation", ".."], ["channels/facebook/select", "../../.."]]) {
    const source = await read(`src/app/${page}/page.tsx`);
    assert.ok(source.includes(`export { generateAccountMetadata as generateMetadata } from "${up}/settings/accountMetadata";`), page);
  }
});

test("the Facebook page selection is written in the language of the user", async () => {
  const path = "src/app/channels/facebook/select/page.tsx";
  const source = await read(path);
  assert.match(source, /resolveWorkspaceLocale\(\{ user, lang: params\.lang \}\)/u);
  assert.match(source, /<DocumentLanguage language=\{locale\} \/>/u);
  const texts = [...source.matchAll(/\bt\("([^"]+)"\)/gu)].map((match) => match[1]);
  assert.ok(texts.length >= 14, String(texts.length));
  for (const text of texts) {
    assert.equal(wt("de", text), text);
    if (!text.startsWith("Facebook ·")) assert.notEqual(wt("en", text), text, text);
    assert.doesNotMatch(wt("en", text), /[äöüß]|\b(?:und|die|der|nicht)\b/u, text);
  }
  const plain = [];
  const walk = (node) => {
    if (ts.isJsxText(node) && /\p{L}{2}/u.test(node.text)) plain.push(node.text.trim());
    ts.forEachChild(node, walk);
  };
  walk(ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  assert.deepEqual(plain, []);
});

test("the technical Facebook report is only read for the platform administration", async () => {
  const page = await read("src/app/fans/[id]/page.tsx");
  const condition = page.slice(page.indexOf("let facebookDirectLinkDiagnosis"), page.indexOf("await diagnoseFacebookDirectLinkSource("));
  assert.match(condition, /isPlatformAdminEmail\(user\.email\) &&\n\s+!areDemoConnectionsDisabled\(user, workspace\) &&/u);
});

test("the daily package is named without a setup part in both languages", () => {
  assert.equal(st("en", "Daily · 1 €/Tag · täglich kündbar"), "Daily · €1/day · cancellable daily");
  assert.equal(st("en", "Daily · 1 €/Tag"), "Daily · €1/day");
});
