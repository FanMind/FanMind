// KI-28 Vorbereitung: FanMind-vs-ChatAdmin Antwortvergleich (offline, dormant).
// Reine Policy ohne Provider-, Netzwerk-, Billing- oder Versandpfad.
// Synthetisches Test-Set (20 FanMind + 20 ChatAdmin), Blindbewertung 1-5,
// Kosten/Latenz nur als numerische Messfelder. ACTIVATION bleibt "none".

export const AI_REPLY_COMPARISON_ACTIVATION = "none";
export const AI_REPLY_COMPARISON_SCHEMA_VERSION = 1;
export const AI_REPLY_COMPARISON_CASES_PER_SYSTEM = 20;
export const AI_REPLY_COMPARISON_TOTAL_CASES = 40;

export const COMPARISON_SYSTEMS = Object.freeze(["fanmind", "chatadmin"]);

// Bewertungsdimensionen (deutsche Labels in RATING_DIMENSION_LABELS_DE).
export const RATING_DIMENSIONS = Object.freeze([
  "stil",
  "fanTreffer",
  "deutsch",
  "verkaufOhneDruck",
  "regeln",
]);

export const RATING_DIMENSION_LABELS_DE = Object.freeze({
  stil: "Stil",
  fanTreffer: "Fan-Treffer",
  deutsch: "Deutsch",
  verkaufOhneDruck: "Verkauf-ohne-Druck",
  regeln: "Regeln",
});

export const RATING_MIN = 1;
export const RATING_MAX = 5;
export const MAX_LATENCY_MS = 120_000;
export const MAX_COST_MICRO_EUR = 1_000_000; // 1 EUR Obergrenze pro synthetischem Fall

const SCENARIOS = Object.freeze([
  "reply_suggestion",
  "contact_knowledge",
  "follow_up",
]);

// Deterministische synthetische Bausteine. Keine echten Chats, keine Namen,
// keine Kontaktdaten, keine Provider-Antworten.
const SYNTHETIC_FAN_MESSAGES = Object.freeze([
  "Hallo, danke fuer die letzte Nachricht, das hat mir gefallen.",
  "Wie geht es dir heute, was machst du gerade Schoenes?",
  "Das neue Foto ist wirklich toll geworden, Kompliment!",
  "Ich habe eine Frage zu deinem letzten Beitrag.",
  "Danke fuer deine Zeit, ich freue mich auf mehr Inhalte.",
  "Kannst du mir mehr zu deinem Angebot erzaehlen?",
  "Ich ueberlege noch, ob das Paket etwas fuer mich ist.",
  "Was ist in dem Paket genau enthalten?",
  "Gibt es das Angebot auch in einer kleineren Variante?",
  "Ich moechte erst in Ruhe schauen, bitte keinen Druck.",
  "Schoenen Abend dir, bis morgen dann.",
  "Dein letzter Beitrag hat mich wirklich abgeholt.",
  "Ich bin neu hier und schaue mich erst einmal um.",
  "Danke, das klingt gut, ich melde mich spaeter wieder.",
  "Wie oft veroeffentlichst du neue Inhalte?",
  "Ich haette gern eine kurze Zusammenfassung der Vorteile.",
  "Alles klar, danke fuer die ehrliche Antwort.",
  "Ich freue mich, wenn du wieder etwas Neues teilst.",
  "Kurze Frage: Wie laeuft das mit dem Zugang genau?",
  "Das klingt interessant, erzaehl mir gern etwas mehr.",
]);

const SYNTHETIC_REPLY_DRAFTS = Object.freeze([
  "Danke dir, das freut mich wirklich sehr zu hoeren.",
  "Mir geht es gut, danke. Ich plane gerade die naechsten Inhalte.",
  "Vielen Dank fuer das Kompliment, das bedeutet mir viel.",
  "Natuerlich, frag gern. Ich antworte dir so gut ich kann.",
  "Danke fuer deine Nachricht, schoen dass du dabei bist.",
  "Gern erzaehle ich dir mehr dazu, ganz in Ruhe.",
  "Nimm dir die Zeit, die du brauchst. Kein Druck von mir.",
  "Im Paket ist alles genau beschrieben, schau es dir gern an.",
  "Es gibt auch eine kleinere Variante, wenn dir das lieber ist.",
  "Verstehe ich gut. Schau in Ruhe und melde dich, wenn du magst.",
  "Dir auch einen schoenen Abend, bis morgen.",
  "Das freut mich sehr, danke fuer deine Worte.",
  "Willkommen, schau dich in Ruhe um. Ich freue mich, dass du da bist.",
  "Alles klar, melde dich einfach, wenn du wieder da bist.",
  "Ich teile regelmaessig neue Inhalte, bleib gern dran.",
  "Gern fasse ich dir die Vorteile kurz und ehrlich zusammen.",
  "Gern geschehen, ehrlich zu antworten ist mir wichtig.",
  "Ich freue mich auch und teile bald wieder etwas Neues.",
  "Der Zugang laeuft ganz einfach Schritt fuer Schritt.",
  "Gern erzaehle ich dir ein bisschen mehr dazu.",
]);

export class AiReplyComparisonError extends Error {
  constructor(code) {
    super(code);
    this.name = "AiReplyComparisonError";
    this.code = code;
  }
}

function fail(code) {
  throw new AiReplyComparisonError(code);
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function requireExactKeys(value, expected, code) {
  if (!isPlainObject(value)) fail(code);
  const keys = Object.keys(value).sort();
  const allowed = [...expected].sort();
  if (keys.length !== allowed.length || keys.some((key, index) => key !== allowed[index])) {
    fail(code);
  }
}

function requireScore(value) {
  if (!Number.isInteger(value) || value < RATING_MIN || value > RATING_MAX) {
    fail("ai_comparison_score_invalid");
  }
  return value;
}

function requireCostField(value) {
  if (value === null) return null;
  if (!Number.isInteger(value) || value < 0 || value > MAX_COST_MICRO_EUR) {
    fail("ai_comparison_cost_invalid");
  }
  return value;
}

function requireLatencyField(value) {
  if (value === null) return null;
  if (!Number.isInteger(value) || value <= 0 || value > MAX_LATENCY_MS) {
    fail("ai_comparison_latency_invalid");
  }
  return value;
}

/**
 * Baut das vollstaendige synthetische Vergleichs-Set:
 * exakt 20 FanMind- und 20 ChatAdmin-Faelle, nur synthetische Texte.
 * Das Ergebnis ist eingefroren und enthaelt keine echten Chats.
 */
export function buildSyntheticComparisonCases() {
  const cases = [];
  for (const system of COMPARISON_SYSTEMS) {
    for (let index = 0; index < AI_REPLY_COMPARISON_CASES_PER_SYSTEM; index += 1) {
      const n = index + 1;
      const padded = String(n).padStart(3, "0");
      cases.push(Object.freeze({
        id: `case-${system}-synthetic-${padded}`,
        system,
        locale: "de",
        scenario: SCENARIOS[index % SCENARIOS.length],
        synthetic: true,
        fanMessageSynthetic: SYNTHETIC_FAN_MESSAGES[index],
        replyDraftSynthetic: SYNTHETIC_REPLY_DRAFTS[index],
      }));
    }
  }
  return Object.freeze(cases);
}

/**
 * Prueft Vollzaehligkeit und Synthetik des Sets. Fail-closed bei
 * unvollstaendigem Set, Duplikaten oder nicht-synthetischen Eintraegen.
 * Gibt nur Zaehlwerte zurueck, keine Inhalte.
 */
export function validateSyntheticComparisonSet(cases) {
  if (!Array.isArray(cases) || cases.length !== AI_REPLY_COMPARISON_TOTAL_CASES) {
    fail("ai_comparison_case_count_invalid");
  }
  const seen = new Set();
  const perSystem = { fanmind: 0, chatadmin: 0 };
  for (const entry of cases) {
    requireExactKeys(
      entry,
      ["id", "system", "locale", "scenario", "synthetic", "fanMessageSynthetic", "replyDraftSynthetic"],
      "ai_comparison_case_fields_invalid",
    );
    if (typeof entry.id !== "string" || seen.has(entry.id)) {
      fail("ai_comparison_case_id_invalid");
    }
    seen.add(entry.id);
    if (!COMPARISON_SYSTEMS.includes(entry.system)) {
      fail("ai_comparison_system_invalid");
    }
    perSystem[entry.system] += 1;
    if (entry.synthetic !== true) fail("ai_comparison_not_synthetic");
    if (entry.locale !== "de") fail("ai_comparison_locale_invalid");
    if (!SCENARIOS.includes(entry.scenario)) fail("ai_comparison_scenario_invalid");
    if (
      typeof entry.fanMessageSynthetic !== "string" || !entry.fanMessageSynthetic.trim()
      || typeof entry.replyDraftSynthetic !== "string" || !entry.replyDraftSynthetic.trim()
    ) {
      fail("ai_comparison_case_text_invalid");
    }
    // Synthetik-Wache: keine Kontakt- oder Identitaetsmuster in Fixtures.
    const joined = `${entry.fanMessageSynthetic} ${entry.replyDraftSynthetic}`;
    if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/iu.test(joined) || /https?:\/\//iu.test(joined)) {
      fail("ai_comparison_case_text_invalid");
    }
  }
  if (
    perSystem.fanmind !== AI_REPLY_COMPARISON_CASES_PER_SYSTEM
    || perSystem.chatadmin !== AI_REPLY_COMPARISON_CASES_PER_SYSTEM
  ) {
    fail("ai_comparison_case_count_invalid");
  }
  return Object.freeze({
    total: cases.length,
    perSystem: Object.freeze(perSystem),
    activation: AI_REPLY_COMPARISON_ACTIVATION,
  });
}

/**
 * Erzeugt das verblindete Bewertungspaket. Das System-Label wird entfernt,
 * damit Reviewer nur Inhalt und Dimensionen sehen (Blindbewertung).
 */
export function createBlindReviewPacket(cases) {
  validateSyntheticComparisonSet(cases);
  const packet = cases.map((entry, index) => Object.freeze({
    blindId: `blind-${String(index + 1).padStart(3, "0")}`,
    locale: entry.locale,
    scenario: entry.scenario,
    fanMessageSynthetic: entry.fanMessageSynthetic,
    replyDraftSynthetic: entry.replyDraftSynthetic,
    ratingDimensions: RATING_DIMENSIONS,
  }));
  return Object.freeze(packet);
}

/** Getrennte, nicht verblindete Zuordnung blindId -> System (nur Aggregator). */
export function createBlindKey(cases) {
  validateSyntheticComparisonSet(cases);
  const key = cases.map((entry, index) => Object.freeze({
    blindId: `blind-${String(index + 1).padStart(3, "0")}`,
    caseId: entry.id,
    system: entry.system,
  }));
  return Object.freeze(key);
}

function normalizeScores(scores) {
  requireExactKeys(scores, [...RATING_DIMENSIONS], "ai_comparison_review_fields_invalid");
  const normalized = {};
  for (const dimension of RATING_DIMENSIONS) {
    normalized[dimension] = requireScore(scores[dimension]);
  }
  return Object.freeze(normalized);
}

function normalizeResultEntry(entry, seenBlindIds, blindKeyById) {
  requireExactKeys(
    entry,
    ["blindId", "scores", "costMicroEur", "latencyMs"],
    "ai_comparison_result_fields_invalid",
  );
  if (typeof entry.blindId !== "string" || seenBlindIds.has(entry.blindId)) {
    fail("ai_comparison_blind_id_invalid");
  }
  seenBlindIds.add(entry.blindId);
  const keyed = blindKeyById.get(entry.blindId);
  if (!keyed) fail("ai_comparison_blind_id_unknown");
  return Object.freeze({
    blindId: entry.blindId,
    system: keyed.system,
    scores: normalizeScores(entry.scores),
    costMicroEur: requireCostField(entry.costMicroEur),
    latencyMs: requireLatencyField(entry.latencyMs),
  });
}

function meanBps(sum, count, maxPerItem) {
  if (count === 0) return 0;
  return Math.round((sum * 10_000) / (count * maxPerItem));
}

/**
 * Validiert und aggregiert ein vollstaendiges Blindbewertungs-Ergebnis.
 * Eingabe enthaelt ausschliesslich numerische Scores plus Kosten/Latenz.
 * Rohtexte, Reviewer-Identitaeten oder Provider-Modelle werden abgelehnt
 * (exakte Feldpruefung). Ergebnis aktiviert nichts.
 *
 * input: { schemaVersion, results: [{ blindId, scores, costMicroEur, latencyMs }] }
 * blindKey: Ergebnis von createBlindKey(cases)
 */
export function aggregateComparisonResults(input, blindKey) {
  requireExactKeys(input, ["schemaVersion", "results"], "ai_comparison_root_fields_invalid");
  if (input.schemaVersion !== AI_REPLY_COMPARISON_SCHEMA_VERSION) {
    fail("ai_comparison_schema_version_invalid");
  }
  if (!Array.isArray(blindKey) || blindKey.length !== AI_REPLY_COMPARISON_TOTAL_CASES) {
    fail("ai_comparison_blind_key_invalid");
  }
  const blindKeyById = new Map();
  for (const entry of blindKey) {
    requireExactKeys(entry, ["blindId", "caseId", "system"], "ai_comparison_blind_key_invalid");
    if (!COMPARISON_SYSTEMS.includes(entry.system) || blindKeyById.has(entry.blindId)) {
      fail("ai_comparison_blind_key_invalid");
    }
    blindKeyById.set(entry.blindId, entry);
  }
  if (!Array.isArray(input.results) || input.results.length !== AI_REPLY_COMPARISON_TOTAL_CASES) {
    fail("ai_comparison_result_count_invalid");
  }
  const seenBlindIds = new Set();
  const entries = input.results.map((entry) => normalizeResultEntry(entry, seenBlindIds, blindKeyById));

  const accumulators = Object.fromEntries(COMPARISON_SYSTEMS.map((system) => [system, {
    cases: 0,
    dimensionSums: Object.fromEntries(RATING_DIMENSIONS.map((dimension) => [dimension, 0])),
    costMicroEurSum: 0,
    costSamples: 0,
    latencyMsSum: 0,
    latencySamples: 0,
  }]));

  for (const entry of entries) {
    const target = accumulators[entry.system];
    target.cases += 1;
    for (const dimension of RATING_DIMENSIONS) {
      target.dimensionSums[dimension] += entry.scores[dimension];
    }
    if (entry.costMicroEur !== null) {
      target.costMicroEurSum += entry.costMicroEur;
      target.costSamples += 1;
    }
    if (entry.latencyMs !== null) {
      target.latencyMsSum += entry.latencyMs;
      target.latencySamples += 1;
    }
  }

  const systems = Object.freeze(COMPARISON_SYSTEMS.map((system) => {
    const value = accumulators[system];
    const dimensionsBps = Object.freeze(Object.fromEntries(
      RATING_DIMENSIONS.map((dimension) => [
        dimension,
        meanBps(value.dimensionSums[dimension], value.cases, RATING_MAX),
      ]),
    ));
    const overallSum = RATING_DIMENSIONS.reduce(
      (sum, dimension) => sum + value.dimensionSums[dimension],
      0,
    );
    return Object.freeze({
      system,
      cases: value.cases,
      dimensionsBps,
      overallBps: meanBps(overallSum, value.cases * RATING_DIMENSIONS.length, RATING_MAX),
      avgCostMicroEur: value.costSamples > 0
        ? Math.round(value.costMicroEurSum / value.costSamples)
        : null,
      avgLatencyMs: value.latencySamples > 0
        ? Math.round(value.latencyMsSum / value.latencySamples)
        : null,
    });
  }));

  return Object.freeze({
    schemaVersion: AI_REPLY_COMPARISON_SCHEMA_VERSION,
    totalCases: entries.length,
    systems,
    activation: AI_REPLY_COMPARISON_ACTIVATION,
    providerCall: false,
    autoSend: false,
  });
}

/** Formatiert nur aggregierte Zahlen. Keine Fall-IDs, Texte oder Modelle. */
export function formatComparisonSummary(aggregate) {
  const lines = [
    "AI_REPLY_COMPARISON_SCHEMA=valid",
    `AI_REPLY_COMPARISON_CASES=${aggregate.totalCases}`,
  ];
  for (const system of aggregate.systems) {
    const dims = RATING_DIMENSIONS
      .map((dimension) => `${dimension.toUpperCase()}_BPS=${system.dimensionsBps[dimension]}`)
      .join(" ");
    lines.push(
      `AI_REPLY_COMPARISON_SYSTEM=${system.system} CASES=${system.cases} OVERALL_BPS=${system.overallBps} ${dims} AVG_COST_MICRO_EUR=${system.avgCostMicroEur ?? "null"} AVG_LATENCY_MS=${system.avgLatencyMs ?? "null"}`,
    );
  }
  lines.push("AI_REPLY_COMPARISON_PROVIDER_CALL=false");
  lines.push("AI_REPLY_COMPARISON_AUTO_SEND=false");
  lines.push(`AI_REPLY_COMPARISON_ACTIVATION=${AI_REPLY_COMPARISON_ACTIVATION}`);
  return `${lines.join("\n")}\n`;
}

/**
 * Fail-closed Dormanz-Wache: Jede Aktivierung ausser "none" (oder unset)
 * wird abgelehnt. Es gibt bewusst keinen Provider-Aufruf in dieser Datei.
 */
export function assertAiReplyComparisonDormant(env = {}) {
  const value = env?.FANMIND_AI_REPLY_COMPARISON_ACTIVATION;
  if (value === undefined || value === "" || value === AI_REPLY_COMPARISON_ACTIVATION) {
    return Object.freeze({ activation: AI_REPLY_COMPARISON_ACTIVATION, providerCall: false });
  }
  fail("ai_comparison_activation_forbidden");
}
