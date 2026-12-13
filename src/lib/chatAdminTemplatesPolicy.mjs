// ChatAdmin message templates (Begruessung / Angebot / Nachfassen).
// Pure policy: no I/O, no sending. Rendering never invents a price:
// a price is rendered only when the caller supplies priceMinor + currency.

export class ChatAdminTemplateError extends Error {
  constructor(code) {
    super(code);
    this.name = "ChatAdminTemplateError";
    this.code = code;
  }
}

export const CHAT_ADMIN_TEMPLATE_CURRENCIES = Object.freeze(["EUR", "CHF", "USD", "GBP"]);

export const CHAT_ADMIN_TEMPLATE_PLACEHOLDERS = Object.freeze([
  "fanName",
  "characterName",
  "offerName",
  "price",
]);

const MAX_VALUE_LENGTH = 120;

export const CHAT_ADMIN_TEMPLATES = Object.freeze([
  Object.freeze({
    id: "greeting",
    label: "Begruessung",
    requiredPlaceholders: Object.freeze(["fanName", "characterName"]),
    optionalPlaceholders: Object.freeze([]),
  }),
  Object.freeze({
    id: "offer",
    label: "Angebot",
    requiredPlaceholders: Object.freeze(["fanName", "offerName"]),
    optionalPlaceholders: Object.freeze(["price"]),
  }),
  Object.freeze({
    id: "follow_up",
    label: "Nachfassen",
    requiredPlaceholders: Object.freeze(["fanName"]),
    optionalPlaceholders: Object.freeze(["offerName"]),
  }),
]);

const TEMPLATE_BY_ID = new Map(CHAT_ADMIN_TEMPLATES.map((t) => [t.id, t]));

export function listChatAdminTemplates() {
  return CHAT_ADMIN_TEMPLATES;
}

export function getChatAdminTemplate(templateId) {
  const template = TEMPLATE_BY_ID.get(templateId);
  if (!template) throw new ChatAdminTemplateError("unknown_template");
  return template;
}

export function extractChatAdminTemplatePlaceholders(body) {
  if (typeof body !== "string") throw new ChatAdminTemplateError("invalid_template_body");
  return [...body.matchAll(/\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}/gu)].map((m) => m[1]);
}

export function validateChatAdminTemplateBody(body) {
  const placeholders = extractChatAdminTemplatePlaceholders(body);
  const unknown = placeholders.filter((name) => !CHAT_ADMIN_TEMPLATE_PLACEHOLDERS.includes(name));
  if (unknown.length) throw new ChatAdminTemplateError("unknown_placeholder");
  // Unclosed or single-brace placeholders are malformed, never silently kept.
  const withoutValid = body.replace(/\{\{\s*[A-Za-z][A-Za-z0-9_]*\s*\}\}/gu, "");
  if (/\{\{|\}\}|\{[A-Za-z][A-Za-z0-9_]*\}/u.test(withoutValid)) {
    throw new ChatAdminTemplateError("malformed_placeholder");
  }
  return Object.freeze({ placeholders: Object.freeze([...new Set(placeholders)]) });
}

function boundedText(value, code) {
  if (typeof value !== "string") throw new ChatAdminTemplateError(code);
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_VALUE_LENGTH) throw new ChatAdminTemplateError(code);
  return trimmed;
}

function formatPrice(priceMinor, currency) {
  if (priceMinor == null) return null;
  if (!Number.isSafeInteger(priceMinor) || priceMinor < 0) {
    throw new ChatAdminTemplateError("invalid_price");
  }
  if (!CHAT_ADMIN_TEMPLATE_CURRENCIES.includes(currency)) {
    throw new ChatAdminTemplateError("invalid_currency");
  }
  const major = (priceMinor / 100).toFixed(2).replace(".", ",");
  return `${major} ${currency}`;
}

function renderPlaceholders(body, values) {
  // Single pass: inserted values are never re-scanned for placeholders.
  return body.replace(/\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}/gu, (match, name) => {
    if (!Object.hasOwn(values, name)) throw new ChatAdminTemplateError(`missing_placeholder_${name}`);
    return values[name];
  });
}

export function renderChatAdminTemplate(templateId, values = {}) {
  const template = getChatAdminTemplate(templateId);
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    throw new ChatAdminTemplateError("invalid_template_values");
  }

  const resolved = {};
  if (values.fanName != null) resolved.fanName = boundedText(values.fanName, "invalid_fan_name");
  if (values.characterName != null) resolved.characterName = boundedText(values.characterName, "invalid_character_name");
  if (values.offerName != null) resolved.offerName = boundedText(values.offerName, "invalid_offer_name");

  for (const name of template.requiredPlaceholders) {
    if (resolved[name] == null) throw new ChatAdminTemplateError(`missing_placeholder_${name}`);
  }

  // Price is optional and caller-owned. Without priceMinor there is no
  // price value at all, so no template can invent one.
  const price = formatPrice(values.priceMinor ?? null, values.currency);
  if (price != null) resolved.price = price;

  let body;
  if (template.id === "greeting") {
    body = "Hallo {{fanName}}, ich bin {{characterName}}. Schoen, dass du da bist! Worueber moechtest du sprechen?";
  } else if (template.id === "offer") {
    body = price != null
      ? "Hallo {{fanName}}, ich habe etwas Passendes fuer dich: {{offerName}} fuer {{price}}. Moechtest du mehr dazu erfahren?"
      : "Hallo {{fanName}}, ich habe etwas Passendes fuer dich: {{offerName}}. Moechtest du mehr dazu erfahren?";
  } else {
    body = resolved.offerName != null
      ? "Hallo {{fanName}}, ich wollte mich noch einmal bei dir melden. Hast du dir {{offerName}} schon anschauen koennen?"
      : "Hallo {{fanName}}, ich wollte mich noch einmal kurz bei dir melden. Wie geht es dir?";
  }

  // Braces inside an inserted value are literal user data, not a template
  // placeholder: the single-pass renderer above already resolved every
  // placeholder of the built-in body and fails on any missing one.
  return renderPlaceholders(body, resolved);
}
