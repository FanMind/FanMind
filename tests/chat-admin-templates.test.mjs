import assert from "node:assert/strict";
import test from "node:test";
import {
  CHAT_ADMIN_TEMPLATES,
  extractChatAdminTemplatePlaceholders,
  getChatAdminTemplate,
  listChatAdminTemplates,
  renderChatAdminTemplate,
  validateChatAdminTemplateBody,
} from "../src/lib/chatAdminTemplatesPolicy.mjs";

test("catalogue contains Begruessung, Angebot and Nachfassen exactly once", () => {
  assert.deepEqual(listChatAdminTemplates().map((t) => t.id), ["greeting", "offer", "follow_up"]);
  assert.deepEqual(listChatAdminTemplates().map((t) => t.label), ["Begruessung", "Angebot", "Nachfassen"]);
  assert.equal(CHAT_ADMIN_TEMPLATES.length, 3);
  assert.throws(() => getChatAdminTemplate("unknown"), /unknown_template/u);
  assert.throws(() => renderChatAdminTemplate("unknown", {}), /unknown_template/u);
});

test("greeting renders fan and character placeholders correctly", () => {
  const rendered = renderChatAdminTemplate("greeting", { fanName: "  Sam  ", characterName: "Anna" });
  assert.equal(rendered, "Hallo Sam, ich bin Anna. Schoen, dass du da bist! Worueber moechtest du sprechen?");
  assert.doesNotMatch(rendered, /\{\{|\}\}/u);
});

test("greeting and follow_up fail closed when required placeholders are missing", () => {
  assert.throws(() => renderChatAdminTemplate("greeting", { fanName: "Sam" }), /missing_placeholder_characterName/u);
  assert.throws(() => renderChatAdminTemplate("greeting", { characterName: "Anna" }), /missing_placeholder_fanName/u);
  assert.throws(() => renderChatAdminTemplate("follow_up", {}), /missing_placeholder_fanName/u);
  assert.throws(() => renderChatAdminTemplate("greeting", { fanName: " ", characterName: "Anna" }), /invalid_fan_name/u);
});

test("offer with a given price renders exactly that formatted price", () => {
  const rendered = renderChatAdminTemplate("offer", {
    fanName: "Sam", offerName: "Privates Foto", priceMinor: 2500, currency: "EUR",
  });
  assert.match(rendered, /Privates Foto fuer 25,00 EUR/u);
  const small = renderChatAdminTemplate("offer", {
    fanName: "Sam", offerName: "Clip", priceMinor: 5, currency: "CHF",
  });
  assert.match(small, /0,05 CHF/u);
});

test("offer without a given price invents no price, currency or placeholder", () => {
  const rendered = renderChatAdminTemplate("offer", { fanName: "Sam", offerName: "Privates Foto" });
  assert.doesNotMatch(rendered, /\{\{|\}\}/u);
  assert.doesNotMatch(rendered, /EUR|CHF|USD|GBP|€|\$|£/u);
  assert.doesNotMatch(rendered, /\d/u);
  assert.match(rendered, /Privates Foto/u);
});

test("a price without a valid currency or with an invalid amount fails closed", () => {
  assert.throws(
    () => renderChatAdminTemplate("offer", { fanName: "Sam", offerName: "Foto", priceMinor: 2500 }),
    /invalid_currency/u,
  );
  assert.throws(
    () => renderChatAdminTemplate("offer", { fanName: "Sam", offerName: "Foto", priceMinor: 2500, currency: "BTC" }),
    /invalid_currency/u,
  );
  assert.throws(
    () => renderChatAdminTemplate("offer", { fanName: "Sam", offerName: "Foto", priceMinor: 25.5, currency: "EUR" }),
    /invalid_price/u,
  );
  assert.throws(
    () => renderChatAdminTemplate("offer", { fanName: "Sam", offerName: "Foto", priceMinor: -100, currency: "EUR" }),
    /invalid_price/u,
  );
});

test("offer fails closed without offer name and never leaks a price into other templates", () => {
  assert.throws(() => renderChatAdminTemplate("offer", { fanName: "Sam" }), /missing_placeholder_offerName/u);
  const greeting = renderChatAdminTemplate("greeting", {
    fanName: "Sam", characterName: "Anna", priceMinor: 2500, currency: "EUR",
  });
  assert.doesNotMatch(greeting, /25,00|EUR/u);
});

test("follow_up optionally names the offer and works without it", () => {
  assert.match(
    renderChatAdminTemplate("follow_up", { fanName: "Sam", offerName: "Privates Foto" }),
    /Privates Foto/u,
  );
  const generic = renderChatAdminTemplate("follow_up", { fanName: "Sam" });
  assert.match(generic, /Hallo Sam/u);
  assert.doesNotMatch(generic, /\{\{|\}\}/u);
});

test("inserted values are never re-expanded as placeholders", () => {
  const rendered = renderChatAdminTemplate("greeting", {
    fanName: "{{characterName}}", characterName: "Anna",
  });
  assert.match(rendered, /Hallo \{\{characterName\}\}, ich bin Anna/u);
});

test("custom template bodies accept only known, well-formed placeholders", () => {
  assert.deepEqual(extractChatAdminTemplatePlaceholders("Hallo {{fanName}}: {{offerName}}"), ["fanName", "offerName"]);
  assert.deepEqual(validateChatAdminTemplateBody("Hallo {{ fanName }}").placeholders, ["fanName"]);
  assert.throws(() => validateChatAdminTemplateBody("Hallo {{secret}}"), /unknown_placeholder/u);
  assert.throws(() => validateChatAdminTemplateBody("Hallo {{fanName}"), /malformed_placeholder/u);
  assert.throws(() => validateChatAdminTemplateBody("Hallo {fanName}"), /malformed_placeholder/u);
});
