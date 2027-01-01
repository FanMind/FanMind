import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replace(/\r\n/gu, "\n");

async function sources(directory) {
  const entries = await readdir(new URL(`../${directory}/`, import.meta.url), {
    recursive: true,
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isFile() && /\.(?:tsx?|mjs)$/u.test(entry.name))
    .map((entry) => `${entry.parentPath}/${entry.name}`);
}

const greetingPages = ["dashboard", "fans", "settings", "top-fans"];
const workspaceViews = [
  "src/app/dashboard/page.tsx",
  "src/app/fans/page.tsx",
  "src/app/fans/[id]/page.tsx",
  "src/app/inbox/page.tsx",
  "src/app/top-fans/page.tsx",
  "src/app/settings/page.tsx",
  "src/components/WorkspaceKpiStrip.tsx",
  "src/lib/workspaceCopy.ts",
];

test("the workspace greeting carries no built-in name in either language", async () => {
  for (const path of await sources("src")) {
    assert.doesNotMatch(await readFile(path, "utf8"), /Pilot Test/u, path);
  }
  for (const page of greetingPages) {
    assert.match(
      await read(`src/app/${page}/page.tsx`),
      /wt\(locale, "Willkommen zurück 👋"\)/u,
      page,
    );
  }
  assert.match(
    await read("src/lib/workspaceCopy.ts"),
    /"Willkommen zurück 👋": "Welcome back 👋",/u,
  );
});

test("workspace views describe stored data without calling it real", async () => {
  for (const path of workspaceViews) {
    assert.doesNotMatch(
      await read(path),
      /Echte Daten|Echte Kontakte|Echt-Events|(?:mit|keine) echten (?:Workspace-Daten|Fans)|echte (?:Nachrichten|gespeicherte)|[Rr]eal (?:contacts|workspace data|events)/u,
      path,
    );
  }
  // The warning against entering real data must stay.
  const contact = await read("src/app/fans/[id]/page.tsx");
  assert.match(contact, /Keine echten Namen oder Nachrichten\./u);
  assert.match(contact, /No real names or messages\./u);
});

test("the replaced workspace texts are translated", async () => {
  const copy = await read("src/lib/workspaceCopy.ts");
  const used = {
    "src/components/WorkspaceKpiStrip.tsx": ["Kontakte im Workspace"],
    "src/app/top-fans/page.tsx": ["Manuell markiert"],
    "src/app/fans/page.tsx": ["Noch keine Fans gespeichert", "Ersten Fan anlegen"],
    "src/app/fans/[id]/page.tsx": [
      "Kontaktdetails aus dem Workspace",
      "Noch kein gespeicherter Nachrichtenverlauf.",
      "Sobald Nachrichten gespeichert sind, erscheinen sie hier chronologisch.",
    ],
  };
  for (const [path, texts] of Object.entries(used)) {
    const source = await read(path);
    for (const text of texts) {
      assert.ok(source.includes(`"${text}"`), `${path}: ${text}`);
      assert.ok(copy.includes(`"${text}": "`), `translation missing: ${text}`);
    }
  }
  assert.match(await read("src/app/top-fans/page.tsx"), /\n {6}locale=\{locale\}\n/u);
});

test("top fan, chat link and merge notices exist in German and English", async () => {
  const listCodes = [
    "top_fan_marked",
    "top_fan_removed",
    "top_fan_save_failed",
    "top_fan_forbidden",
    "top_fan_unknown_contact",
    "contacts_merged",
    "contacts_merge_failed",
    "contacts_merge_not_allowed",
    "contacts_merge_retry_failed",
    "contacts_merge_status_choice_failed",
    "contacts_merged_status_failed",
  ];
  const list = await read("src/app/fans/page.tsx");
  for (const code of listCodes) {
    assert.match(list, new RegExp(`${code}:\\s*locale === "en"\\s*\\? "`, "u"), code);
  }
  const contact = await read("src/app/fans/[id]/page.tsx");
  for (const code of [
    ...listCodes,
    "reply_target_saved",
    "reply_target_save_failed",
    "reply_target_storage_unavailable",
    "reply_target_invalid",
  ]) {
    assert.match(
      contact,
      new RegExp(`value === "${code}"\\)\\s*return locale === "en"\\s*\\? "`, "u"),
      code,
    );
  }
});

test("every notice of the contact list has its exact German and English wording", async () => {
  const [list, platforms, { isErrorNoticeCode }] = await Promise.all([
    read("src/app/fans/page.tsx"),
    read("src/lib/contactPlatform.ts"),
    import("../src/lib/manualEntry.mjs"),
  ]);
  const start = list.indexOf("function formatNotice(");
  const end = list.indexOf("\nfunction ", list.indexOf("function parseNoticePlatforms("));
  assert.ok(start !== -1 && end > start);
  const run = (code, bindings) => {
    const exports = {};
    runInNewContext(
      ts.transpileModule(code, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      }).outputText,
      { exports, ...bindings },
    );
    return exports;
  };
  const { formatNotice } = run(`${list.slice(start, end)}\nexport { formatNotice };`, {
    ...run(platforms, {}),
    isErrorNoticeCode,
  });

  const wording = {
    fan_created: ["Fan wurde angelegt.", "Fan was created."],
    fan_updated: ["Fan wurde aktualisiert.", "Fan was updated."],
    contact_archived: ["Kontakt wurde archiviert.", "Contact was archived."],
    contact_archive_failed: [
      "Der Fan konnte nicht vollständig archiviert werden. Bitte die Seite neu laden und prüfen.",
      "The fan could not be archived completely. Please reload the page and check.",
    ],
    fan_restored: ["Fan ist wieder in der Liste.", "Fan is back in the list."],
    fan_restore_failed: [
      "Der Fan konnte nicht zurückgeholt werden. Bitte erneut versuchen.",
      "The fan could not be brought back. Please try again.",
    ],
    contacts_merged: ["Fans wurden zusammengeführt.", "Fans were merged."],
    contact_deleted: ["Kontakt wurde gelöscht.", "Contact was deleted."],
    contact_deleted_others_remain: [
      "Kontakt wurde gelöscht. Weitere Einträge mit gleichem Namen oder Handle bestehen noch. Sie sind nicht sicher damit verknüpft und wurden nicht gelöscht. Bitte einzeln prüfen.",
      "Contact was deleted. Other entries with the same name or handle still exist. They are not reliably linked to it and were not deleted. Please check them one by one.",
    ],
    contact_delete_unchecked_failed: [
      "Wir konnten nicht prüfen, ob alles gelöscht wurde. Bitte die Fans-Liste prüfen und den Support kontaktieren.",
      "We could not check whether everything was deleted. Please check the Fans list and contact support.",
    ],
    contact_delete_remaining_failed: [
      "Es wurde nicht alles gelöscht: Archivierte Einträge dieses Fans bestehen noch. Bitte den Support kontaktieren.",
      "Not everything was deleted: archived entries of this fan still exist. Please contact support.",
    ],
    contact_delete_invalid: [
      "Kontakt wurde nicht erkannt.",
      "Contact could not be identified.",
    ],
    contact_delete_verification_failed: [
      "Kontakt gelöscht. Ob alle Lerndaten entfernt wurden, konnten wir nicht bestätigen. Bitte nicht erneut löschen, sondern den Support kontaktieren.",
      "Contact was deleted, but we could not confirm that all learning data was removed. Please do not delete it again; contact support instead.",
    ],
    fan_form_outdated_failed: [
      "Nichts wurde geändert: Das Handle wurde inzwischen in einem anderen Fenster geändert. Bitte den Fan neu öffnen.",
      "Nothing was changed: the handle was changed in another window meanwhile. Please open the fan again.",
    ],
    fan_update_failed: [
      "Kanäle konnten nicht aktualisiert werden. Bitte erneut versuchen oder Admin prüfen.",
      "Channels could not be updated. Please try again or ask an admin to check.",
    ],
    fan_list_added: ["Die Fans stehen auf deiner Liste.", "The fans are on your list."],
    fan_list_removed: ["Die Fans wurden von der Liste genommen.", "The fans were taken off the list."],
    fan_list_input_failed: [
      "Bitte mindestens einen Fan auswählen und einen Namen mit höchstens 40 Zeichen ohne Komma eingeben.",
      "Please select at least one fan and enter a name of up to 40 characters without a comma.",
    ],
    fan_list_failed: [
      "Die Liste konnte nicht für alle Fans gespeichert werden. Bitte prüfen und erneut versuchen.",
      "The list could not be saved for every fan. Please check it and try again.",
    ],
    top_fan_marked: [
      "Kontakt wurde als Top-Fan markiert.",
      "Contact was marked as a top fan.",
    ],
    top_fan_removed: ["Top-Fan-Markierung wurde entfernt.", "Top fan mark was removed."],
    top_fan_save_failed: [
      "Top-Fan-Markierung konnte nicht gespeichert werden.",
      "Top fan mark could not be saved.",
    ],
    top_fan_forbidden: [
      "Kontakt wurde im aktuellen Workspace nicht gefunden.",
      "Contact was not found in the current workspace.",
    ],
    top_fan_unknown_contact: [
      "Kontakt-ID fehlt oder ist unbekannt.",
      "Contact ID is missing or unknown.",
    ],
    contacts_merge_not_allowed: [
      "Nichts wurde geändert: Einer der Kontakte ist archiviert oder wurde bereits zusammengeführt. Bitte die Seite neu laden.",
      "Nothing was changed: one of the contacts is archived or has already been merged. Please reload the page.",
    ],
    contacts_merge_status_choice_failed: [
      "Nichts wurde geändert: Bitte auswählen, welcher Status bleiben soll.",
      "Nothing was changed: please choose which status stays.",
    ],
    contacts_merged_status_failed: [
      "Fans wurden zusammengeführt, aber der gewählte Status konnte nicht gespeichert werden. Bitte unter „Bearbeiten“ einstellen.",
      "Fans were merged, but the chosen status could not be saved. Please set it under “Edit”.",
    ],
    contacts_merge_retry_failed: [
      "Nichts wurde geändert: Die Kontakte werden gerade bearbeitet. Bitte das Zusammenführen wiederholen.",
      "Nothing was changed: the contacts are being updated right now. Please repeat the merge.",
    ],
    contacts_merge_failed: [
      "Fans konnten nicht zusammengeführt werden. Bitte Ziel-Fan prüfen und erneut versuchen.",
      "Fans could not be merged. Please check the target fan and try again.",
    ],
  };
  const labels = list.slice(list.indexOf("const noticeLabels", start), list.indexOf("\n  };", list.indexOf("const noticeLabels", start)));
  assert.deepEqual(
    [...labels.matchAll(/^ {4}([a-z_]+):/gmu)].map((match) => match[1]).sort(),
    Object.keys(wording).sort(),
    "a new notice code needs its wording here",
  );
  for (const [code, [de, en]] of Object.entries(wording)) {
    assert.equal(formatNotice(code, "de"), de, code);
    assert.equal(formatNotice(code, "en"), en, code);
  }

  // An unknown code is not from FanMind: no text, so the page shows no box.
  for (const code of ["other_failed", "other", "constructor", "__proto__"]) {
    for (const locale of ["de", "en"]) assert.equal(formatNotice(code, locale), "", code);
  }

  const active = "instagram,email,manual";
  assert.equal(
    formatNotice("fan_updated", "de", active, "2"),
    "Fan wurde aktualisiert: aktive Kanäle Instagram, E-Mail, Manuell; archivierte Kanäle: 2.",
  );
  assert.equal(
    formatNotice("fan_updated", "en", active, "2"),
    "Fan was updated: active channels Instagram, Email, Manual; archived channels: 2.",
  );
  assert.equal(
    formatNotice("fan_updated", "de", active),
    "Fan wurde aktualisiert: aktive Kanäle Instagram, E-Mail, Manuell.",
  );
  assert.equal(
    formatNotice("fan_updated", "en", active),
    "Fan was updated: active channels Instagram, Email, Manual.",
  );
  // The address may carry any code or text, none of it reaches the page.
  for (const foreign of ["contact_merge_failed", "Rufe 0900 an", "<b>x</b>"]) {
    for (const [index, locale] of ["de", "en"].entries()) {
      assert.equal(
        formatNotice("contacts_merge_failed", locale, foreign, foreign, foreign),
        wording.contacts_merge_failed[index],
      );
      assert.ok(!formatNotice("fan_updated", locale, active, foreign).includes(foreign));
    }
  }
  assert.doesNotMatch(list, /noticeError|errorParam/u);
});

test("the sidebar never reads the browser state while React hydrates", async () => {
  const shell = await read("src/components/WorkspaceShell.tsx");

  assert.doesNotMatch(shell, /typeof window === "undefined"/u);
  assert.match(shell, /\(\) => null,\n {2}\);/u, "the viewport is unknown on the server");
  assert.match(
    shell,
    /if \(isNarrow\) \{\n {6}setNarrowCollapsed\(next\);\n {6}return;\n {4}\}\n {4}localStorage\.setItem/u,
    "opening on a phone must not change the saved desktop choice",
  );
});

test("narrow viewports start with the rail in CSS, using one shared limit", async () => {
  const [shell, sidebar, responsive] = await Promise.all([
    read("src/components/WorkspaceShell.tsx"),
    read("src/components/WorkspaceSidebar.module.css"),
    read("src/components/WorkspaceSidebarResponsive.module.css"),
  ]);

  assert.match(shell, /NARROW_VIEWPORT_QUERY = "\(max-width: 960px\)"/u);
  assert.match(
    responsive,
    /@media \(max-width: 960px\) \{[\s\S]*\.shellInitial,\n {2}\.shellCollapsed \{\n {4}grid-template-columns: 76px/u,
  );
  assert.match(
    sidebar,
    /@media \(max-width: 960px\) \{\n {2}\.sidebarInitial \{\n {4}width: var\(--sidebar-collapsed-width\);/u,
  );
  assert.match(sidebar, /\.sidebarTogglePending \{\n {4}visibility: hidden;/u);
});
