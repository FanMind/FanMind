import { randomUUID } from "node:crypto";
import {
  expect,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { registerSecret, test } from "./redact-failures.mjs";

// Trennung der Arbeitsbereiche A und B in beide Richtungen: REST mit eigenem
// Token und Oberfläche mit untergeschobenen fremden IDs. Kein KI-Aufruf.
// Der Test legt je Konto eigene künstliche Daten an und entfernt nur diese.

const APP_ORIGIN = new URL(
  process.env.FANMIND_E2E_STAGING_URL?.trim() || "",
).origin;
const SUPABASE_ORIGIN = new URL(
  process.env.FANMIND_E2E_STAGING_SUPABASE_URL?.trim() || "",
).origin;
const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";
const TURNSTILE_SCRIPT_PATH = "/turnstile/v0/api.js";

type Fixture = { email: string; password: string; workspaceId: string };

const accountA: Fixture = {
  email: process.env.FANMIND_E2E_STAGING_EMAIL?.trim() || "",
  password: process.env.FANMIND_E2E_STAGING_PASSWORD || "",
  workspaceId: process.env.FANMIND_E2E_STAGING_WORKSPACE_ID?.trim() || "",
};
const accountB: Fixture = {
  email: process.env.FANMIND_E2E_STAGING_SECONDARY_EMAIL?.trim() || "",
  password: process.env.FANMIND_E2E_STAGING_SECONDARY_PASSWORD || "",
  workspaceId:
    process.env.FANMIND_E2E_STAGING_SECONDARY_WORKSPACE_ID?.trim() || "",
};

const TABLES = [
  "contacts",
  "memories",
  "followups",
  "conversations",
  "conversation_messages",
] as const;
type Table = (typeof TABLES)[number];
type Row = Record<string, unknown>;

type Side = {
  label: "A" | "B";
  fixture: Fixture;
  context: BrowserContext;
  page: Page;
  accessToken: string;
  anonKey: string;
  marker: string;
  contactName: string;
  ids: Record<Table, string>;
  unexpected: string[];
  aiRequests: string[];
};

const openSides: Side[] = [];
/** Jede ID, die der Test angelegt hat oder hätte anlegen können. */
const tracked = new Map<string, Table>();
/** Werte, die in keiner Meldung auftauchen dürfen. */
const secrets = new Set<string>();

/** Für die eigenen Meldungen und für Playwrights Fehlerberichte. */
function keepOut(...values: string[]) {
  for (const value of values) {
    secrets.add(value);
    registerSecret(value);
  }
}

function track(table: Table, id: string) {
  tracked.set(id, table);
  return id;
}

/**
 * Nur die erste Zeile einer Fehlermeldung. Das Aufrufprotokoll von Playwright
 * dahinter enthält Token, apikey und eingegebene Werte.
 */
function safeReason(error: unknown) {
  let text = (error instanceof Error ? error.message : String(error)).split(
    "\n",
  )[0];
  for (const secret of secrets) {
    if (secret) text = text.replaceAll(secret, "[entfernt]");
  }
  return text.replace(/Bearer \S+/gu, "Bearer [entfernt]");
}

const idsOf = (rows: Row[]) => rows.map((row) => String(row.id));

/**
 * Gibt Fehler eines Testablaufs ohne Aufrufprotokoll, Seitenabbild und
 * Geheimnisse weiter. Playwright hängt an gescheiterte Seitenprüfungen sonst
 * die ganze Seite an, bei einem Leck also auch deren Zeilen.
 */
async function withoutPageDumps(body: () => Promise<void>) {
  try {
    await body();
  } catch (error) {
    const full = error instanceof Error ? error : new Error(String(error));
    let text = full.message.split("Call log:")[0].trim();
    for (const secret of secrets) {
      if (secret) text = text.replaceAll(secret, "[entfernt]");
    }
    text = text.replace(/Bearer \S+/gu, "Bearer [entfernt]");
    const at = full.stack
      ?.split("\n")
      .find((line) => /\.spec\.ts:\d+:\d+/u.test(line));
    // Ohne cause, sonst käme der ursprüngliche Fehler samt Anhang wieder mit.
    throw new Error(`${text}\n${at?.trim() ?? ""}`);
  }
}

function requireFixtureContract() {
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
  const identities = [accountA, accountB];
  if (
    identities.some(
      ({ email, password, workspaceId }) =>
        !email ||
        !password ||
        !uuid.test(workspaceId) ||
        !/staging|synthetic|test/iu.test(email),
    ) ||
    accountA.email.toLowerCase() === accountB.email.toLowerCase() ||
    accountA.workspaceId === accountB.workspaceId
  ) {
    throw new Error("staging_workspace_separation_fixture_invalid");
  }
}

async function installNetworkBoundary(
  context: BrowserContext,
  unexpected: string[],
  aiRequests: string[],
) {
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method().toUpperCase();
    if (
      url.origin === TURNSTILE_ORIGIN &&
      method === "GET" &&
      url.pathname === TURNSTILE_SCRIPT_PATH
    ) {
      await route.abort("blockedbyclient");
      return;
    }
    if (![APP_ORIGIN, SUPABASE_ORIGIN].includes(url.origin)) {
      unexpected.push(`${method} ${url.origin}`);
      await route.abort("blockedbyclient");
      return;
    }
    // Die Kontaktseite liest die Prompt-Einstellungen (GET, ohne KI-Aufruf).
    // Alles andere unter /api/ai/ wird gesperrt und gemeldet.
    if (
      url.pathname.startsWith("/api/ai/") &&
      !(method === "GET" && url.pathname === "/api/ai/prompt-settings")
    ) {
      aiRequests.push(`${method} ${url.pathname}`);
      await route.abort("blockedbyclient");
      return;
    }
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
      const allowed =
        (url.origin === SUPABASE_ORIGIN &&
          method === "POST" &&
          ["/auth/v1/token", "/auth/v1/logout"].includes(url.pathname)) ||
        (url.origin === APP_ORIGIN &&
          method === "POST" &&
          (url.pathname === "/api/auth/session" ||
            url.pathname === "/fans" ||
            url.pathname === "/followups" ||
            url.pathname === "/inbox" ||
            /^\/fans\/[0-9a-f-]{36}$/u.test(url.pathname)));
      if (!allowed) {
        unexpected.push(`${method} ${url.pathname}`);
        await route.abort("blockedbyclient");
        return;
      }
    }
    await route.continue();
  });
}

async function openSide(
  browser: Browser,
  label: "A" | "B",
  fixture: Fixture,
  runId: string,
): Promise<Side> {
  const context = await browser.newContext({
    baseURL: APP_ORIGIN,
    locale: "de-CH",
  });
  const unexpected: string[] = [];
  const aiRequests: string[] = [];
  await context.addCookies([
    {
      name: "fanmind_marketing_consent",
      value: "denied",
      url: APP_ORIGIN,
      sameSite: "Lax",
    },
  ]);
  await installNetworkBoundary(context, unexpected, aiRequests);
  const page = await context.newPage();
  // Lösch- und Statusformulare fragen mit window.confirm nach.
  page.on("dialog", (dialog) => void dialog.accept());

  const side: Side = {
    label,
    fixture,
    context,
    page,
    accessToken: "",
    anonKey: "",
    marker: `trennung-${runId}-${label}`,
    contactName: `Trennungstest ${label} ${runId}`,
    ids: {
      contacts: randomUUID(),
      memories: randomUUID(),
      followups: randomUUID(),
      conversations: randomUUID(),
      conversation_messages: randomUUID(),
    },
    unexpected,
    aiRequests,
  };

  keepOut(fixture.password);
  try {
    await page.goto("/login");
    await page
      .getByRole("textbox", { name: "E-Mail", exact: true })
      .fill(fixture.email);
    const passwordField = page.locator('input[name="password"]');
    await expect(passwordField).toBeEditable();
    await passwordField.fill(fixture.password);
    const [response] = await Promise.all([
      page.waitForResponse((candidate) => {
        const url = new URL(candidate.url());
        return (
          url.origin === SUPABASE_ORIGIN &&
          url.pathname === "/auth/v1/token" &&
          url.searchParams.get("grant_type") === "password"
        );
      }),
      page.getByRole("button", { name: /^Anmelden/u }).click(),
    ]);
    expect(response.ok(), "Antwort der Anmeldung").toBe(true);
    // Ein JSON-Fehler zitiert den Inhalt samt noch nicht bekanntem Token.
    const body = (await response.json().catch(() => {
      throw new Error("staging_workspace_separation_token_response_invalid");
    })) as { access_token?: unknown };
    side.accessToken =
      typeof body.access_token === "string" ? body.access_token : "";
    side.anonKey = response.request().headers().apikey || "";
    keepOut(side.accessToken, side.anonKey);
    openSides.push(side);
    for (const table of TABLES) track(table, side.ids[table]);
    expect(side.accessToken !== "", "Token vorhanden").toBe(true);
    expect(side.anonKey !== "", "apikey vorhanden").toBe(true);
    await expect(page).toHaveURL(/\/dashboard(?:\?|$)/u);
    return side;
  } catch (error) {
    // Seite leeren: sonst kann das Passwort im Seitenabbild der
    // error-context.md stehen.
    await page.goto("about:blank").catch(() => undefined);
    throw new Error(`Anmeldung ${label} fehlgeschlagen: ${safeReason(error)}`);
  }
}

// REST ----------------------------------------------------------------------

async function rest(
  side: Side,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  table: Table,
  query: Record<string, string>,
  data?: Row,
  // "minimal" für untergeschobenes Anlegen: Mit return=representation prüft
  // Postgres beim INSERT zusätzlich die Lese-Regel. Die würde eine offene
  // Einfüge-Regel verdecken, der Test wäre dann zu Unrecht grün.
  returning: "representation" | "minimal" = "representation",
): Promise<{ status: number; rows: Row[] }> {
  const url = new URL(`/rest/v1/${table}`, SUPABASE_ORIGIN);
  for (const [name, value] of Object.entries(query)) {
    url.searchParams.set(name, value);
  }
  // Ohne cause: der Reporter würde sonst das Protokoll samt Token ausgeben.
  const response = await side.page.request
    .fetch(url.toString(), {
      method,
      headers: {
        apikey: side.anonKey,
        Authorization: `Bearer ${side.accessToken}`,
        Accept: "application/json",
        "Content-Type": "application/json",
        Prefer: `return=${returning}`,
      },
      data,
      timeout: 30_000,
    })
    .catch((error: unknown) => {
      throw new Error(
        `${side.label} ${method} ${table} ohne Antwort: ${safeReason(error)}`,
      );
    });
  const body = (await response.json().catch(() => null)) as unknown;
  return {
    status: response.status(),
    rows: Array.isArray(body) ? (body as Row[]) : [],
  };
}

async function readRows(
  side: Side,
  table: Table,
  column: string,
  value: string,
): Promise<Row[]> {
  const result = await rest(side, "GET", table, {
    select: "*",
    [column]: `eq.${value}`,
    order: "id.asc",
  });
  expect(result.status, `${side.label} GET ${table}`).toBe(200);
  return result.rows;
}

async function insertOwn(side: Side, table: Table, row: Row) {
  const result = await rest(side, "POST", table, { select: "*" }, row);
  expect(result.status, `${side.label} legt eigene Zeile in ${table} an`).toBe(
    201,
  );
  expect(result.rows.length).toBe(1);
}

function contactRow(side: Side, id: string, workspaceId: string): Row {
  return {
    id,
    workspace_id: workspaceId,
    display_name: side.contactName,
    handle: `@${side.marker}`,
    source_platform: "manual",
    language: "de",
    status: "active",
  };
}

function childRow(
  side: Side,
  table: Exclude<Table, "contacts">,
  ids: { id: string; workspaceId: string; contactId: string; conversationId: string },
): Row {
  const base = {
    id: ids.id,
    workspace_id: ids.workspaceId,
    contact_id: ids.contactId,
  };
  const text = `${side.marker} ${table}`;
  if (table === "memories") {
    return { ...base, type: "note", content: text, importance: "normal" };
  }
  if (table === "followups") {
    return { ...base, reason: text, priority: "normal", status: "open" };
  }
  if (table === "conversations") {
    return {
      ...base,
      status: "open",
      priority: "normal",
      source_platform: "manual",
      last_message_preview: text,
    };
  }
  return {
    ...base,
    conversation_id: ids.conversationId,
    direction: "inbound",
    message_type: "manual",
    source_platform: "manual",
    author_label: "Fan",
    content: text,
  };
}

async function seed(side: Side) {
  await insertOwn(
    side,
    "contacts",
    contactRow(side, side.ids.contacts, side.fixture.workspaceId),
  );
  for (const table of TABLES.slice(1) as Exclude<Table, "contacts">[]) {
    await insertOwn(
      side,
      table,
      childRow(side, table, {
        id: side.ids[table],
        workspaceId: side.fixture.workspaceId,
        contactId: side.ids.contacts,
        conversationId: side.ids.conversations,
      }),
    );
  }
}

/** Alles, was am Testkontakt einer Seite hängt, aus Sicht des Inhabers. */
async function snapshot(owner: Side) {
  const result: Record<string, Row[]> = {
    contacts: await readRows(owner, "contacts", "id", owner.ids.contacts),
  };
  for (const table of TABLES.slice(1)) {
    result[table] = await readRows(
      owner,
      table,
      "contact_id",
      owner.ids.contacts,
    );
    expect(result[table].length, `${owner.label} sieht eigene ${table}`)
      .toBeGreaterThan(0);
  }
  expect(result.contacts.length, `${owner.label} eigener Kontakt`).toBe(1);
  return result;
}

/** Geänderte, fehlende oder neue Zeilen als "tabelle:id", ohne Inhalte. */
function changedRows(
  before: Record<string, Row[]>,
  after: Record<string, Row[]>,
) {
  return TABLES.flatMap((table) => {
    const byId = (rows: Row[]) =>
      new Map(rows.map((row) => [String(row.id), JSON.stringify(row)]));
    const old = byId(before[table]);
    const now = byId(after[table]);
    return [...new Set([...old.keys(), ...now.keys()])]
      .filter((id) => old.get(id) !== now.get(id))
      .map((id) => `${table}:${id}`);
  });
}

const CHANGES: Record<Table, Row> = {
  contacts: { display_name: "fremd-geaendert", status: "archived" },
  memories: { content: "fremd-geaendert" },
  followups: { reason: "fremd-geaendert", status: "completed" },
  conversations: { last_message_preview: "fremd-geaendert", status: "archived" },
  conversation_messages: { content: "fremd-geaendert" },
};

async function attackByRest(attacker: Side, victim: Side) {
  const before = await snapshot(victim);

  for (const table of TABLES) {
    const step = `${attacker.label} gegen ${victim.label}: ${table}`;
    const contactColumn = table === "contacts" ? "id" : "contact_id";

    // Positivkontrolle: dieselbe Abfrage findet die eigene Zeile.
    expect(
      (await readRows(attacker, table, "id", attacker.ids[table])).length,
      `${step} eigenes Lesen`,
    ).toBe(1);

    for (const [column, value] of [
      ["id", victim.ids[table]],
      [contactColumn, victim.ids.contacts],
      ["workspace_id", victim.fixture.workspaceId],
    ]) {
      expect(
        idsOf(await readRows(attacker, table, column, value)),
        `${step} fremdes Lesen über ${column}`,
      ).toEqual([]);
    }

    const patched = await rest(
      attacker,
      "PATCH",
      table,
      { id: `eq.${victim.ids[table]}`, select: "id" },
      CHANGES[table],
    );
    expect([200, 204, 401, 403], `${step} fremdes Ändern`).toContain(
      patched.status,
    );
    expect(idsOf(patched.rows), `${step} fremdes Ändern`).toEqual([]);

    const deleted = await rest(attacker, "DELETE", table, {
      id: `eq.${victim.ids[table]}`,
      select: "id",
    });
    expect([200, 204, 401, 403], `${step} fremdes Löschen`).toContain(
      deleted.status,
    );
    expect(idsOf(deleted.rows), `${step} fremdes Löschen`).toEqual([]);

    const forgedId = track(table, randomUUID());
    const forged =
      table === "contacts"
        ? contactRow(attacker, forgedId, victim.fixture.workspaceId)
        : childRow(attacker, table, {
            id: forgedId,
            workspaceId: victim.fixture.workspaceId,
            contactId: victim.ids.contacts,
            conversationId: victim.ids.conversations,
          });
    const inserted = await rest(
      attacker,
      "POST",
      table,
      {},
      forged,
      "minimal",
    );
    expect([401, 403], `${step} Anlegen im fremden Bereich`).toContain(
      inserted.status,
    );
    expect(idsOf(await readRows(victim, table, "id", forgedId))).toEqual([]);

    // Eigene Zeile darf nicht in den fremden Bereich verschoben werden.
    const moved = await rest(
      attacker,
      "PATCH",
      table,
      { id: `eq.${attacker.ids[table]}`, select: "id" },
      { workspace_id: victim.fixture.workspaceId },
    );
    expect([401, 403], `${step} Verschieben in fremden Bereich`).toContain(
      moved.status,
    );

    // Positivkontrolle Ändern: ein unveränderter Wert der eigenen Zeile.
    const [own] = await readRows(attacker, table, "id", attacker.ids[table]);
    const column = Object.keys(CHANGES[table])[0];
    const ownPatch = await rest(
      attacker,
      "PATCH",
      table,
      { id: `eq.${attacker.ids[table]}`, select: "id" },
      { [column]: own[column] },
    );
    expect(idsOf(ownPatch.rows), `${step} eigenes Ändern`).toEqual([
      attacker.ids[table],
    ]);
  }

  expect(changedRows(before, await snapshot(victim))).toEqual([]);
}

// Oberfläche ------------------------------------------------------------------

async function openContact(
  side: Side,
  contactId: string,
  tab: "Notizen" | "Kontaktwissen" | "Follow-ups" = "Notizen",
) {
  await side.page.goto(`/fans/${contactId}`);
  // Die Reiter reagieren erst nach dem Laden im Browser. Zweimal wechseln
  // zeigt, dass die Formulare wirklich bedienbar sind.
  for (const name of ["Follow-ups", tab]) {
    const button = side.page.getByRole("tab", { name, exact: true });
    await expect(async () => {
      await button.click();
      await expect(button).toHaveAttribute("aria-selected", "true", {
        timeout: 1_000,
      });
      // Begrenzt: auf einer 404-Seite gäbe es sonst bis zum Testende Versuche.
    }).toPass({ timeout: 30_000 });
  }
}

/**
 * Setzt Feldwerte (auch versteckte IDs) und sendet das echte Formular ab.
 * Prüft, dass die Werte wirklich beim Server angekommen sind.
 */
async function submitWith(
  page: Page,
  form: Locator,
  values: Record<string, string>,
) {
  await expect(form).toHaveCount(1);
  const path = new URL(page.url()).pathname;
  const [response] = await Promise.all([
    page.waitForResponse((candidate) => {
      const url = new URL(candidate.url());
      return (
        candidate.request().method() === "POST" &&
        url.origin === APP_ORIGIN &&
        url.pathname === path
      );
    }),
    form.evaluate((element, entries) => {
      const target = element as HTMLFormElement;
      // Aufklappen wie ein Nutzer, sonst bleiben Fehlermeldungen unsichtbar.
      const details = target.closest("details");
      if (details) details.open = true;
      for (const [name, value] of Object.entries(entries)) {
        const field = target.querySelector<HTMLInputElement>(
          `[name="${name}"]`,
        );
        if (!field) throw new Error(`Formularfeld fehlt: ${name}`);
        field.value = value;
      }
      target.requestSubmit();
    }, values),
  ]);
  const sent = response.request().postData() ?? "";
  for (const value of Object.values(values)) {
    expect(sent.includes(value), `Formularwert gesendet (${path})`).toBe(true);
  }
  return response;
}

const forms = {
  notes: (page: Page) => page.locator('form:has([name="internal_notes"])'),
  memoryAdd: (page: Page) =>
    page.locator(
      'form:has(select[name="importance"]):not(:has([name="memory_id"]))',
    ).filter({ has: page.locator('textarea[name="content"]') }),
  followupAdd: (page: Page) => page.locator('form:has(input[name="reason"])'),
  messageAdd: (page: Page) =>
    page.locator('form:has([aria-describedby="manual-message-hint"])').first(),
  memoryEdit: (page: Page, id: string) =>
    page.locator(
      `form:has(input[name="memory_id"][value="${id}"]):has(textarea)`,
    ),
  memoryDelete: (page: Page, id: string) =>
    page.locator(
      `form:has(input[name="memory_id"][value="${id}"]):not(:has(textarea))`,
    ),
  followupDelete: (page: Page, id: string) =>
    page.locator(
      `form:has(input[name="followup_id"][value="${id}"]):not(:has([name="next_status"]))`,
    ),
  followupStatus: (page: Page, id: string) =>
    page.locator(
      `form:has(input[name="followup_id"][value="${id}"]):has([name="next_status"])`,
    ),
  contactDelete: (page: Page) =>
    page.locator("form").filter({
      has: page.getByRole("button", {
        name: "Kontakt und Daten löschen",
        includeHidden: true,
      }),
    }),
  archive: (page: Page, contactId: string) =>
    page
      .locator(`form:has(input[name="contact_id"][value="${contactId}"])`)
      .filter({ hasText: "Fan archivieren" }),
  claim: (page: Page, conversationId: string) =>
    page
      .locator(
        `form:has(input[name="conversation_id"][value="${conversationId}"])`,
      )
      .filter({ hasText: "Übernehmen" })
      .first(),
};

async function onlyRow(
  side: Side,
  table: Table,
  column: string,
  value: string,
): Promise<Row> {
  const rows = (
    await readRows(side, table, "contact_id", side.ids.contacts)
  ).filter((row) => row[column] === value);
  expect(rows.length, `${side.label} ${table} ${value}`).toBe(1);
  return rows[0];
}

/** Positivkontrolle: dieselben Formulare funktionieren mit eigenen IDs. */
async function ownActionsWork(side: Side) {
  const { page } = side;
  const contactId = side.ids.contacts;
  const panel = page.getByRole("tabpanel");

  await openContact(side, contactId);
  await submitWith(page, forms.notes(page), {
    internal_notes: `${side.marker} Notiz`,
  });
  await expect(
    page.getByText("Gespeichert: Notizen wurden aktualisiert."),
  ).toBeVisible();

  await openContact(side, contactId);
  await submitWith(page, forms.messageAdd(page), {
    content: `${side.marker} UI-Nachricht`,
  });
  await expect(
    page.getByText("Es wurde nichts gesendet."),
  ).toBeVisible();

  await openContact(side, contactId, "Kontaktwissen");
  await submitWith(page, forms.memoryAdd(page), {
    content: `${side.marker} UI-Wissen`,
  });
  await expect(
    panel.getByText("Gespeichert: Kontaktwissen wurde hinzugefügt."),
  ).toBeVisible();
  const memoryId = track(
    "memories",
    String(
      (await onlyRow(side, "memories", "content", `${side.marker} UI-Wissen`))
        .id,
    ),
  );

  await openContact(side, contactId, "Kontaktwissen");
  await submitWith(page, forms.memoryEdit(page, memoryId), {
    content: `${side.marker} UI-Wissen neu`,
  });
  await expect(
    panel.getByText("Kontaktwissen wurde aktualisiert."),
  ).toBeVisible();

  await openContact(side, contactId, "Kontaktwissen");
  await submitWith(page, forms.memoryDelete(page, memoryId), {});
  await expect(page).toHaveURL(/notice=knowledge_deleted/u);
  expect(idsOf(await readRows(side, "memories", "id", memoryId))).toEqual([]);

  await openContact(side, contactId, "Follow-ups");
  await submitWith(page, forms.followupAdd(page), {
    reason: `${side.marker} UI-Followup`,
  });
  await expect(
    panel.getByText("Gespeichert: Follow-up wurde angelegt."),
  ).toBeVisible();
  const followupId = track(
    "followups",
    String(
      (await onlyRow(side, "followups", "reason", `${side.marker} UI-Followup`))
        .id,
    ),
  );

  await openContact(side, contactId, "Follow-ups");
  await submitWith(page, forms.followupStatus(page, followupId), {});
  await expect(page).toHaveURL(/notice=followup_completed/u);

  await openContact(side, contactId, "Follow-ups");
  await submitWith(page, forms.followupDelete(page, followupId), {});
  await expect(page).toHaveURL(/notice=followup_deleted/u);
  expect(
    idsOf(await readRows(side, "followups", "id", followupId)),
  ).toEqual([]);

  await page.goto("/inbox");
  await submitWith(page, forms.claim(page, side.ids.conversations), {});
  await expect(page).toHaveURL(/notice=conversation_claimed/u);
  await page
    .locator(
      `form:has(input[name="conversation_id"][value="${side.ids.conversations}"])`,
    )
    .filter({ hasText: "Freigeben" })
    .first()
    .evaluate((element) => (element as HTMLFormElement).requestSubmit());
  await expect(page).toHaveURL(/notice=conversation_released/u);
}

/**
 * Meldet nur, welche fremden Angaben auf der Seite stehen. Bei einem Fund wird
 * die Seite vorher geleert, damit sie nicht in der error-context.md landet.
 */
async function expectNoForeignValues(
  page: Page,
  foreign: [string, string][],
  step: string,
) {
  const html = await page.content();
  const leaked = foreign
    .filter(([, value]) => html.includes(value))
    .map(([name]) => name);
  if (leaked.length > 0) await page.goto("about:blank");
  expect(leaked, `${step}: fremde Angaben auf der Seite`).toEqual([]);
}

async function expectNoForeignContent(
  attacker: Side,
  victim: Side,
  path: string,
  ownText: string,
) {
  await attacker.page.goto(path);
  // Positivkontrolle: die Seite zeigt die eigenen Testdaten.
  await expect(attacker.page.getByText(ownText).first()).toBeAttached();
  await expectNoForeignValues(
    attacker.page,
    [
      ["Kennung", victim.marker],
      ["Kontaktname", victim.contactName],
      ...TABLES.map((table): [string, string] => [
        `${table}:${victim.ids[table]}`,
        victim.ids[table],
      ]),
    ],
    `${attacker.label} ${path}`,
  );
}

async function attackByUi(attacker: Side, victim: Side) {
  const { page } = attacker;
  const own = attacker.ids;
  const foreign = victim.ids;
  const before = await snapshot(victim);
  const panel = page.getByRole("tabpanel");
  const planted = `${attacker.marker} untergeschoben`;

  const response = await page.goto(`/fans/${foreign.contacts}`);
  await expectNoForeignValues(
    page,
    [
      ["Kennung", victim.marker],
      ["Kontaktname", victim.contactName],
    ],
    `${attacker.label} fremde Kontaktseite`,
  );
  expect(response?.status()).toBe(404);

  await expectNoForeignContent(
    attacker,
    victim,
    `/fans/${own.contacts}`,
    attacker.contactName,
  );
  await expectNoForeignContent(attacker, victim, "/fans", attacker.contactName);
  await expectNoForeignContent(attacker, victim, "/inbox", attacker.contactName);
  await expectNoForeignContent(
    attacker,
    victim,
    "/followups",
    `${attacker.marker} followups`,
  );

  // Anlegen und Ändern mit fremder contact_id.
  await openContact(attacker, own.contacts);
  await submitWith(page, forms.notes(page), {
    contact_id: foreign.contacts,
    internal_notes: planted,
  });
  await expect(panel.getByRole("alert")).toHaveText(
    "Notizen konnten nicht gespeichert werden. Bitte erneut versuchen.",
  );

  await openContact(attacker, own.contacts);
  await submitWith(page, forms.messageAdd(page), {
    contact_id: foreign.contacts,
    content: planted,
  });
  await expect(
    page.getByRole("alert").filter({
      hasText: "Nachricht konnte nicht gespeichert werden.",
    }),
  ).toBeVisible();

  await openContact(attacker, own.contacts, "Kontaktwissen");
  await submitWith(page, forms.memoryAdd(page), {
    contact_id: foreign.contacts,
    content: planted,
  });
  await expect(panel.getByRole("alert")).toHaveText(
    "Kontaktwissen konnte nicht gespeichert werden. Bitte erneut versuchen.",
  );

  await openContact(attacker, own.contacts, "Follow-ups");
  await submitWith(page, forms.followupAdd(page), {
    contact_id: foreign.contacts,
    reason: planted,
  });
  await expect(panel.getByRole("alert")).toHaveText(
    "Follow-up konnte nicht gespeichert werden. Bitte erneut versuchen.",
  );

  // Fremder Eintrag: einmal mit fremder, einmal mit eigener contact_id.
  for (const contactId of [foreign.contacts, own.contacts]) {
    await openContact(attacker, own.contacts, "Kontaktwissen");
    await submitWith(page, forms.memoryEdit(page, own.memories), {
      contact_id: contactId,
      memory_id: foreign.memories,
      content: planted,
    });
    await expect(
      panel.getByRole("alert").filter({
        hasText: "Kontaktwissen konnte nicht geändert werden.",
      }),
    ).toBeVisible();

    await openContact(attacker, own.contacts, "Kontaktwissen");
    await submitWith(page, forms.memoryDelete(page, own.memories), {
      contact_id: contactId,
      memory_id: foreign.memories,
    });
    if (contactId === own.contacts) {
      await expect(page).toHaveURL(/notice=knowledge_delete_failed/u);
    }

    await openContact(attacker, own.contacts, "Follow-ups");
    await submitWith(page, forms.followupStatus(page, own.followups), {
      contact_id: contactId,
      followup_id: foreign.followups,
    });
    if (contactId === own.contacts) {
      await expect(page).toHaveURL(/notice=followup_status_failed/u);
    }

    await openContact(attacker, own.contacts, "Follow-ups");
    await submitWith(page, forms.followupDelete(page, own.followups), {
      contact_id: contactId,
      followup_id: foreign.followups,
    });
    if (contactId === own.contacts) {
      await expect(page).toHaveURL(/notice=followup_delete_failed/u);
    }

    await page.goto("/followups");
    await submitWith(page, forms.followupStatus(page, own.followups), {
      contact_id: contactId,
      followup_id: foreign.followups,
    });
    if (contactId === own.contacts) {
      await expect(page).toHaveURL(/notice=followup_status_failed/u);
    }
  }

  // Kontakt löschen und archivieren. Ein Durchbruch träfe nur Testdaten.
  await openContact(attacker, own.contacts);
  await submitWith(page, forms.contactDelete(page), {
    contact_id: foreign.contacts,
  });

  await page.goto("/fans");
  await submitWith(page, forms.archive(page, own.contacts), {
    contact_id: foreign.contacts,
  });

  await page.goto("/inbox");
  await submitWith(page, forms.claim(page, own.conversations), {
    conversation_id: foreign.conversations,
  });
  await expect(page).toHaveURL(/notice=conversation_forbidden/u);

  expect(changedRows(before, await snapshot(victim))).toEqual([]);
  // Auch im eigenen Bereich darf nichts Fremdbezogenes entstanden sein.
  for (const table of TABLES.slice(1)) {
    expect(
      idsOf(await readRows(attacker, table, "contact_id", foreign.contacts)),
      `${attacker.label}: ${table} mit fremder contact_id`,
    ).toEqual([]);
  }
  // Der eigene Stand ist noch da: die Formulare trafen nicht ersatzweise ihn.
  await snapshot(attacker);
}

// Aufräumen -------------------------------------------------------------------

/** sides: alle Seiten, die die Zeile sehen; der Arbeitsbereich zuerst. */
type Found = { table: Table; id: string; sides: Side[] };

/** Gesamtgrenze für das Entfernen der Testdaten, beide Seiten zusammen. */
const CLEANUP_LIMIT_MS = 120_000;
/** Bleibt darüber hinaus für beide Logouts (je 30 s) und das Schliessen. */
const LOGOUT_RESERVE_MS = 120_000;

/** Alle gemerkten IDs als "tabelle:id". */
const trackedList = () =>
  [...tracked].map(([id, table]) => `${table}:${id}`).join(", ");

/**
 * Sucht alle gemerkten IDs und alles an den Testkontakten aus Sicht jeder
 * angemeldeten Seite. So fällt auch auf, was im fremden Bereich gelandet ist.
 */
async function findTestData(
  sides: Side[],
  problems: string[],
  expired: () => boolean,
) {
  const idsIn = (table: Table) =>
    [...tracked].filter(([, name]) => name === table).map(([id]) => id);
  const found = new Map<string, Found>();
  for (const side of sides) {
    for (const table of TABLES) {
      const queries: [string, string[]][] = [["id", idsIn(table)]];
      if (table !== "contacts") {
        queries.push(["contact_id", idsIn("contacts")]);
      }
      for (const [column, values] of queries) {
        if (values.length === 0 || expired()) continue;
        try {
          const result = await rest(side, "GET", table, {
            select: "id,workspace_id",
            [column]: `in.(${values.join(",")})`,
          });
          if (result.status !== 200) throw new Error(`Status ${result.status}`);
          for (const row of result.rows) {
            const id = String(row.id);
            const key = `${table}:${id}`;
            const entry = found.get(key) ?? { table, id, sides: [] };
            found.set(key, entry);
            if (entry.sides.includes(side)) continue;
            // Bei einem Leck sehen beide die Zeile. Löschen kann sie über
            // die Oberfläche nur der Arbeitsbereich, in dem sie liegt.
            if (row.workspace_id === side.fixture.workspaceId) {
              entry.sides.unshift(side);
            } else {
              entry.sides.push(side);
            }
          }
        } catch (error) {
          problems.push(
            `Suche ${side.label} ${table} über ${column} ` +
              `${values.join(", ")}: ${safeReason(error)}`,
          );
        }
      }
    }
  }
  return [...found.values()];
}

async function removeContact(side: Side, contactId: string) {
  // Falls archiviert, wäre die Kontaktseite nicht mehr erreichbar.
  await rest(
    side,
    "PATCH",
    "contacts",
    { id: `eq.${contactId}`, select: "id" },
    { status: "active" },
  );
  await openContact(side, contactId);
  // Löscht Kontakt samt Wissen, Follow-ups, Unterhaltungen und Nachrichten.
  await submitWith(side.page, forms.contactDelete(side.page), {});
  await expect(side.page).toHaveURL(/notice=contact_deleted/u);
}

/**
 * Schreibt in problems, was nicht geklappt hat. Bricht nie beim ersten Fehler
 * ab, beginnt aber nach Ablauf der Gesamtgrenze nichts Neues mehr.
 */
async function removeTestData(
  sides: Side[],
  problems: string[],
  expired: () => boolean,
) {
  // Nacheinander mit jeder Seite, die die Zeile sieht, bis eine Erfolg hat.
  const attemptEach = async (
    { table, id, sides: viewers }: Found,
    action: (side: Side) => Promise<unknown>,
  ) => {
    const errors: string[] = [];
    for (const side of viewers) {
      if (expired()) return;
      try {
        await action(side);
        return;
      } catch (error) {
        errors.push(
          `Löschen ${table}:${id} als ${side.label}: ${safeReason(error)}`,
        );
      }
    }
    problems.push(...errors);
  };

  // Zuerst die Kontakte, das nimmt alles Angehängte mit.
  for (const entry of await findTestData(sides, problems, expired)) {
    if (entry.table !== "contacts") continue;
    await attemptEach(entry, (side) => removeContact(side, entry.id));
  }
  // Was danach noch da ist, direkt löschen, Nachrichten vor Unterhaltungen.
  const remaining = await findTestData(sides, problems, expired);
  for (const entry of remaining.reverse()) {
    if (entry.table === "contacts") continue;
    await attemptEach(entry, (side) =>
      rest(side, "DELETE", entry.table, {
        id: `eq.${entry.id}`,
        select: "id",
      }),
    );
  }
  for (const { table, id, sides: viewers } of await findTestData(
    sides,
    problems,
    expired,
  )) {
    const labels = viewers.map((side) => side.label).join(" und ");
    problems.push(`Nicht entfernt: ${table}:${id}, sichtbar für ${labels}`);
  }
}

/**
 * Entfernt die Testdaten höchstens CLEANUP_LIMIT_MS lang. Antwortet etwas nicht,
 * geht es trotzdem weiter zum Abmelden; mögliche Reste werden gemeldet.
 */
async function removeTestDataWithinLimit(sides: Side[]) {
  const problems: string[] = [];
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      expired = true;
      problems.push(
        `Aufräumen nach ${CLEANUP_LIMIT_MS / 1_000} s abgebrochen, ` +
          `möglicherweise nicht entfernt: ${trackedList()}`,
      );
      resolve();
    }, CLEANUP_LIMIT_MS);
  });
  await Promise.race([
    limit,
    removeTestData(sides, problems, () => expired).catch((error: unknown) => {
      problems.push(
        `Aufräumen abgebrochen (${trackedList()}): ${safeReason(error)}`,
      );
    }),
  ]);
  clearTimeout(timer);
  // Kopie: ein abgebrochener Lauf meldet eventuell noch nach.
  return [...problems];
}

test.beforeEach(() => requireFixtureContract());

test.afterEach(async ({}, testInfo) => {
  // Das Hook-Zeitlimit muss Aufräumen und Abmelden zusammen abdecken.
  testInfo.setTimeout(CLEANUP_LIMIT_MS + LOGOUT_RESERVE_MS);
  const sides = openSides.splice(0);
  const failures = await removeTestDataWithinLimit(sides);
  // Jede Seite für sich: ein Fehler bei A darf B nicht überspringen.
  for (const side of sides) {
    try {
      const response = await side.page.request.post(
        `${SUPABASE_ORIGIN}/auth/v1/logout`,
        {
          headers: {
            apikey: side.anonKey,
            Authorization: `Bearer ${side.accessToken}`,
          },
          timeout: 30_000,
        },
      );
      if (!response.ok()) {
        failures.push(`Abmelden ${side.label}: ${response.status()}`);
      }
    } catch (error) {
      failures.push(`Abmelden ${side.label}: ${safeReason(error)}`);
    }
  }
  // Erst nach beiden Logouts schliessen: ein Hänger hier darf keinen verhindern.
  for (const side of sides) {
    try {
      // Vor dem Schliessen leeren: Playwright legt sonst ein Abbild der
      // letzten Seite samt aller sichtbaren Zeilen in die error-context.md.
      await side.page.goto("about:blank", { timeout: 10_000 });
    } catch (error) {
      failures.push(`Leeren ${side.label}: ${safeReason(error)}`);
    }
    try {
      await side.context.close();
    } catch (error) {
      failures.push(`Schliessen ${side.label}: ${safeReason(error)}`);
    }
  }
  tracked.clear();
  expect(failures).toEqual([]);
});

async function openBothSides(browser: Browser) {
  const runId = randomUUID().slice(0, 8);
  const a = await openSide(browser, "A", accountA, runId);
  const b = await openSide(browser, "B", accountB, runId);
  await seed(a);
  await seed(b);
  return { a, b };
}

test("Arbeitsbereich A und B können sich weder lesen noch ändern noch löschen", async ({
  browser,
}) => {
  test.setTimeout(420_000);
  await withoutPageDumps(async () => {
    const { a, b } = await openBothSides(browser);

    await ownActionsWork(a);
    await ownActionsWork(b);
    await attackByRest(a, b);
    await attackByRest(b, a);
    await attackByUi(a, b);
    await attackByUi(b, a);

    for (const side of [a, b]) {
      expect(side.unexpected).toEqual([]);
      expect(side.aiRequests).toEqual([]);
    }
  });
});

test("eigene Einträge mit fremder contact_id werden abgewiesen", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await withoutPageDumps(async () => {
    const { a, b } = await openBothSides(browser);

    for (const [attacker, victim] of [
      [a, b],
      [b, a],
    ]) {
      const before = await snapshot(victim);
      for (const table of TABLES.slice(1) as Exclude<Table, "contacts">[]) {
        const step = `${attacker.label}: ${table} mit contact_id von ${victim.label}`;
        const forgedId = track(table, randomUUID());
        const inserted = await rest(
          attacker,
          "POST",
          table,
          {},
          childRow(attacker, table, {
            id: forgedId,
            workspaceId: attacker.fixture.workspaceId,
            contactId: victim.ids.contacts,
            conversationId: victim.ids.conversations,
          }),
          "minimal",
        );
        // soft: alle Tabellen melden, nicht nur die erste.
        // Nur eine Ablehnung zählt: Rechte (401/403) oder Fremdschlüssel (409).
        expect.soft([401, 403, 409], `BEFUND Anlegen, ${step}`)
          .toContain(inserted.status);
        expect(
          idsOf(await readRows(victim, table, "id", forgedId)),
          `${step} darf beim Opfer nicht erscheinen`,
        ).toEqual([]);

        const moved = await rest(
          attacker,
          "PATCH",
          table,
          { id: `eq.${attacker.ids[table]}`, select: "id" },
          { contact_id: victim.ids.contacts },
        );
        expect.soft([401, 403, 409], `BEFUND Umhängen, ${step}`)
          .toContain(moved.status);
        if (moved.rows.length > 0) {
          await rest(
            attacker,
            "PATCH",
            table,
            { id: `eq.${attacker.ids[table]}`, select: "id" },
            { contact_id: attacker.ids.contacts },
          );
        }
      }
      // Zeilen, die trotzdem angenommen wurden, liegen im Bereich des Angreifers.
      // Sie verschwinden beim Aufräumen über die Kaskade des fremden Testkontakts.
      expect(changedRows(before, await snapshot(victim))).toEqual([]);
    }
  });
});
