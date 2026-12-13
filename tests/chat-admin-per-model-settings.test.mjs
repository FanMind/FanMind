import assert from "node:assert/strict";
import test from "node:test";

import {
  CHAT_ADMIN_PER_MODEL_AUTO_SEND,
  CHAT_ADMIN_PER_MODEL_REAL_ACTIVATION_BLOCKER,
  CHAT_ADMIN_PER_MODEL_VARIANT_COUNT,
  ChatAdminPerModelSettingsError,
  assertChatAdminPerModelOffer,
  assertChatAdminPerModelPriceFloor,
  assertChatAdminPerModelRealActivation,
  assertChatAdminPerModelVariants,
  buildChatAdminPerModelContextSnapshot,
  createSyntheticChatAdminPerModelSettings,
  evaluateChatAdminPerModelRealActivation,
  getChatAdminPerModelCharacterSettings,
  normalizeChatAdminPerModelCharacterSettings,
  normalizeChatAdminPerModelSettings,
} from "../src/lib/chatAdminPerModelSettingsPolicy.mjs";

const characterA = () => ({
  characterId: "synthetic-character-a",
  displayName: "Synthetic A",
  tone: {
    writingStyle: "kurz, warm, direkt",
    emojiStyle: "sparsam",
    sentenceStyle: "kurz",
    personality: "freundlich und aufmerksam",
  },
  priceFloorMinor: 2_500,
  priceCurrency: "EUR",
  rarity: { tier: "selten", maxActiveOffers: 5 },
});

const characterB = () => ({
  characterId: "synthetic-character-b",
  displayName: "Synthetic B",
  tone: {
    writingStyle: "ausfuehrlich, elegant, ruhig",
    emojiStyle: "keine",
    sentenceStyle: "mittel",
    personality: "sachlich und zurueckhaltend",
  },
  priceFloorMinor: 5_000,
  priceCurrency: "EUR",
  rarity: { tier: "exklusiv", maxActiveOffers: 2 },
});

const registry = () => ({
  version: 1,
  syntheticOnly: true,
  characters: [characterA(), characterB()],
});

function throwsCode(fn, code) {
  assert.throws(
    fn,
    (error) =>
      error instanceof ChatAdminPerModelSettingsError && error.code === code,
  );
}

test("synthetic registry holds exactly two Characters with own tone, floor and rarity", () => {
  const settings = normalizeChatAdminPerModelSettings(registry());
  assert.equal(settings.characters.length, 2);
  const [a, b] = settings.characters;
  assert.notEqual(a.characterId, b.characterId);
  assert.equal(a.tone.writingStyle, "kurz, warm, direkt");
  assert.equal(b.tone.writingStyle, "ausfuehrlich, elegant, ruhig");
  assert.equal(a.priceFloorMinor, 2_500);
  assert.equal(b.priceFloorMinor, 5_000);
  assert.equal(a.rarity.tier, "selten");
  assert.equal(b.rarity.tier, "exklusiv");
  assert.equal(a.rarity.maxActiveOffers, 5);
  assert.equal(b.rarity.maxActiveOffers, 2);
  assert.equal(settings.variantCount, 3);
  assert.equal(settings.autoSend, false);
  assert.equal(CHAT_ADMIN_PER_MODEL_VARIANT_COUNT, 3);
  assert.equal(CHAT_ADMIN_PER_MODEL_AUTO_SEND, false);

  const synthetic = createSyntheticChatAdminPerModelSettings();
  assert.deepEqual(
    synthetic.characters.map((c) => c.characterId),
    ["synthetic-character-a", "synthetic-character-b"],
  );
});

test("the two Characters stay isolated from each other and from caller input", () => {
  const input = registry();
  const settings = normalizeChatAdminPerModelSettings(input);
  input.characters[0].tone.writingStyle = "MUTATED";
  input.characters[0].priceFloorMinor = 1;
  input.characters[0].rarity.maxActiveOffers = 99;
  assert.equal(settings.characters[0].tone.writingStyle, "kurz, warm, direkt");
  assert.equal(settings.characters[0].priceFloorMinor, 2_500);
  assert.notEqual(settings.characters[0].tone, settings.characters[1].tone);
  assert.equal(Object.isFrozen(settings.characters[0]), true);
  assert.equal(Object.isFrozen(settings.characters[0].tone), true);
  // Changing character A settings never changes character B.
  const changedA = normalizeChatAdminPerModelCharacterSettings({
    ...characterA(),
    tone: { ...characterA().tone, writingStyle: "voellig anders" },
    priceFloorMinor: 9_900,
  });
  assert.equal(changedA.tone.writingStyle, "voellig anders");
  assert.equal(settings.characters[1].tone.writingStyle, "ausfuehrlich, elegant, ruhig");
  assert.equal(settings.characters[1].priceFloorMinor, 5_000);
});

test("each Character price floor is never undershot", () => {
  const settings = normalizeChatAdminPerModelSettings(registry());
  const [a, b] = settings.characters;
  assert.equal(assertChatAdminPerModelPriceFloor(a, 2_500), 2_500);
  assert.equal(assertChatAdminPerModelPriceFloor(a, 3_000), 3_000);
  throwsCode(() => assertChatAdminPerModelPriceFloor(a, 2_499), "per_model_price_below_floor");
  // B has the higher own floor: a price allowed for A is still below B floor.
  assert.equal(assertChatAdminPerModelPriceFloor(a, 4_999), 4_999);
  throwsCode(() => assertChatAdminPerModelPriceFloor(b, 4_999), "per_model_price_below_floor");
  assert.equal(assertChatAdminPerModelPriceFloor(b, 5_000), 5_000);
  throwsCode(() => assertChatAdminPerModelPriceFloor(a, 25.5), "invalid_per_model_price");
  throwsCode(() => assertChatAdminPerModelPriceFloor(a, 0), "per_model_price_below_floor");
});

test("offer prices and discounted effective price respect the own floor and currency", () => {
  const settings = normalizeChatAdminPerModelSettings(registry());
  const [a, b] = settings.characters;
  const okA = assertChatAdminPerModelOffer(a, {
    minimumPriceMinor: 2_500,
    recommendedPriceMinor: 3_000,
    maximumPriceMinor: 4_000,
    maximumDiscountPercent: 0,
    currency: "EUR",
  });
  assert.equal(okA.effectivePriceMinor, 3_000);
  throwsCode(
    () =>
      assertChatAdminPerModelOffer(a, {
        minimumPriceMinor: 2_400,
        recommendedPriceMinor: 3_000,
        maximumPriceMinor: 4_000,
        currency: "EUR",
      }),
    "per_model_price_below_floor",
  );
  // 10% discount on 2700 is 2430 and would undercut the 2500 floor.
  throwsCode(
    () =>
      assertChatAdminPerModelOffer(a, {
        minimumPriceMinor: 2_500,
        recommendedPriceMinor: 2_700,
        maximumPriceMinor: 4_000,
        maximumDiscountPercent: 10,
        currency: "EUR",
      }),
    "per_model_price_below_floor",
  );
  throwsCode(
    () =>
      assertChatAdminPerModelOffer(b, {
        minimumPriceMinor: 5_000,
        recommendedPriceMinor: 5_500,
        maximumPriceMinor: 6_000,
        currency: "USD",
      }),
    "per_model_offer_currency_mismatch",
  );
});

test("rarity is per Character and bounded by its declared tier", () => {
  const a = normalizeChatAdminPerModelCharacterSettings(characterA());
  assert.equal(a.rarity.tier, "selten");
  throwsCode(
    () =>
      normalizeChatAdminPerModelCharacterSettings({
        ...characterA(),
        rarity: { tier: "unikat", maxActiveOffers: 2 },
      }),
    "invalid_per_model_rarity",
  );
  throwsCode(
    () =>
      normalizeChatAdminPerModelCharacterSettings({
        ...characterA(),
        rarity: { tier: "exklusiv", maxActiveOffers: 6 },
      }),
    "invalid_per_model_rarity",
  );
  throwsCode(
    () =>
      normalizeChatAdminPerModelCharacterSettings({
        ...characterA(),
        rarity: { tier: "unbekannt", maxActiveOffers: 1 },
      }),
    "invalid_per_model_rarity",
  );
  throwsCode(
    () =>
      normalizeChatAdminPerModelCharacterSettings({
        ...characterA(),
        rarity: { tier: "selten", maxActiveOffers: 0 },
      }),
    "invalid_per_model_rarity",
  );
});

test("exactly three variants are required and labelled in fixed order", () => {
  const variants = assertChatAdminPerModelVariants(["eins", "zwei", "drei"]);
  assert.equal(variants.length, 3);
  assert.deepEqual(
    variants.map((v) => v.label),
    ["recommended", "softer", "stronger"],
  );
  throwsCode(() => assertChatAdminPerModelVariants(["eins", "zwei"]), "per_model_exactly_three_variants_required");
  throwsCode(() => assertChatAdminPerModelVariants(["a", "b", "c", "d"]), "per_model_exactly_three_variants_required");
  throwsCode(() => assertChatAdminPerModelVariants(["a", " ", "c"]), "per_model_exactly_three_variants_required");
  throwsCode(() => assertChatAdminPerModelVariants("drei"), "per_model_exactly_three_variants_required");
  throwsCode(
    () => normalizeChatAdminPerModelCharacterSettings({ ...characterA(), variantCount: 2 }),
    "per_model_variant_count_must_be_three",
  );
  throwsCode(
    () => normalizeChatAdminPerModelCharacterSettings({ ...characterA(), variantCount: 4 }),
    "per_model_variant_count_must_be_three",
  );
});

test("auto-send stays false, manual review stays required, synthetic scope is enforced", () => {
  const a = normalizeChatAdminPerModelCharacterSettings(characterA());
  assert.equal(a.autoSend, false);
  assert.equal(a.manualReviewRequired, true);
  assert.equal(a.syntheticOnly, true);
  const snapshot = buildChatAdminPerModelContextSnapshot(a);
  assert.equal(snapshot.autoSend, false);
  assert.equal(snapshot.variantCount, 3);
  assert.equal(snapshot.priceFloorMinor, 2_500);
  throwsCode(
    () => normalizeChatAdminPerModelCharacterSettings({ ...characterA(), autoSend: true }),
    "per_model_auto_send_forbidden",
  );
  throwsCode(
    () => normalizeChatAdminPerModelCharacterSettings({ ...characterA(), syntheticOnly: false }),
    "per_model_synthetic_only_required",
  );
});

test("real activation stays blocked until KI-Vergleich 21", () => {
  const evaluation = evaluateChatAdminPerModelRealActivation();
  assert.equal(evaluation.allowed, false);
  assert.equal(evaluation.blocked, true);
  assert.equal(evaluation.blocker, "ki_vergleich_21_required");
  assert.equal(evaluation.blocker, CHAT_ADMIN_PER_MODEL_REAL_ACTIVATION_BLOCKER);
  assert.equal(evaluation.syntheticOnly, true);
  assert.equal(evaluation.autoSend, false);
  throwsCode(() => assertChatAdminPerModelRealActivation(), "ki_vergleich_21_required");
  throwsCode(
    () =>
      normalizeChatAdminPerModelSettings({
        ...registry(),
        realActivationBlocked: false,
      }),
    "per_model_real_activation_must_stay_blocked",
  );
});

test("registry rejects duplicate, missing or extra Characters and invalid floors fail closed", () => {
  throwsCode(
    () => normalizeChatAdminPerModelSettings({ characters: [characterA()] }),
    "per_model_exactly_two_characters_required",
  );
  throwsCode(
    () =>
      normalizeChatAdminPerModelSettings({
        characters: [characterA(), characterB(), { ...characterA(), characterId: "synthetic-character-c" }],
      }),
    "per_model_exactly_two_characters_required",
  );
  throwsCode(
    () => normalizeChatAdminPerModelSettings({ characters: [characterA(), characterA()] }),
    "per_model_duplicate_character",
  );
  throwsCode(
    () => normalizeChatAdminPerModelCharacterSettings({ ...characterA(), priceFloorMinor: 0 }),
    "invalid_per_model_price_floor",
  );
  throwsCode(
    () => normalizeChatAdminPerModelCharacterSettings({ ...characterA(), priceCurrency: "JPY" }),
    "invalid_per_model_price_currency",
  );
  throwsCode(() => normalizeChatAdminPerModelCharacterSettings(null), "invalid_per_model_character");
  throwsCode(() => normalizeChatAdminPerModelSettings(null), "invalid_per_model_settings");

  const settings = normalizeChatAdminPerModelSettings(registry());
  assert.equal(
    getChatAdminPerModelCharacterSettings(settings, "synthetic-character-b").priceFloorMinor,
    5_000,
  );
  throwsCode(
    () => getChatAdminPerModelCharacterSettings(settings, "synthetic-character-c"),
    "per_model_character_not_found",
  );
});
