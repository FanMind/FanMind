// ChatAdmin 22: per-model (per-Character) settings policy — synthetic only.
// Pure policy, no storage, no provider call, no sending. Real activation stays
// blocked until the separate KI-Vergleich 21 gate passes.

export class ChatAdminPerModelSettingsError extends Error {
  constructor(code) {
    super(code);
    this.name = "ChatAdminPerModelSettingsError";
    this.code = code;
  }
}

export const CHAT_ADMIN_PER_MODEL_VARIANT_COUNT = 3;
export const CHAT_ADMIN_PER_MODEL_VARIANT_LABELS = Object.freeze([
  "recommended",
  "softer",
  "stronger",
]);
export const CHAT_ADMIN_PER_MODEL_AUTO_SEND = false;
export const CHAT_ADMIN_PER_MODEL_SYNTHETIC_ONLY = true;
export const CHAT_ADMIN_PER_MODEL_REAL_ACTIVATION_BLOCKED = true;
export const CHAT_ADMIN_PER_MODEL_REAL_ACTIVATION_BLOCKER =
  "ki_vergleich_21_required";
export const CHAT_ADMIN_PER_MODEL_CURRENCIES = Object.freeze([
  "EUR",
  "CHF",
  "USD",
  "GBP",
]);

// Rarity is a declared scarcity setting of that one Character. It is never
// invented and never shared with the other Character. The cap is an upper
// bound for simultaneously active offers of that tier.
export const CHAT_ADMIN_PER_MODEL_RARITY_TIERS = Object.freeze({
  standard: Object.freeze({ id: "standard", maxActiveOffers: 20 }),
  selten: Object.freeze({ id: "selten", maxActiveOffers: 10 }),
  exklusiv: Object.freeze({ id: "exklusiv", maxActiveOffers: 5 }),
  unikat: Object.freeze({ id: "unikat", maxActiveOffers: 1 }),
});

const CHARACTER_KEYS = new Set([
  "characterId",
  "displayName",
  "tone",
  "priceFloorMinor",
  "priceCurrency",
  "rarity",
  "variantCount",
  "variantLabels",
  "autoSend",
  "manualReviewRequired",
  "syntheticOnly",
]);
const TONE_KEYS = new Set([
  "writingStyle",
  "emojiStyle",
  "sentenceStyle",
  "personality",
]);
const RARITY_KEYS = new Set(["tier", "maxActiveOffers"]);
const REGISTRY_KEYS = new Set([
  "version",
  "syntheticOnly",
  "realActivationBlocked",
  "realActivationBlocker",
  "variantCount",
  "autoSend",
  "characters",
]);

function fail(code) {
  throw new ChatAdminPerModelSettingsError(code);
}
function record(value, code) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(code);
  return value;
}
function text(value, max, code) {
  if (typeof value !== "string" || value.length > max) fail(code);
  const trimmed = value.trim();
  if (!trimmed) fail(code);
  return trimmed;
}
function integerInRange(value, min, max, code) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(code);
  return value;
}
function deepFreeze(value) {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
function rejectUnknownKeys(value, allowed, code) {
  if (Object.keys(value).some((key) => !allowed.has(key))) fail(code);
}

export function normalizeChatAdminPerModelTone(input) {
  record(input, "invalid_per_model_tone");
  rejectUnknownKeys(input, TONE_KEYS, "invalid_per_model_tone");
  return {
    writingStyle: text(input.writingStyle, 120, "invalid_per_model_tone"),
    emojiStyle: text(input.emojiStyle, 40, "invalid_per_model_tone"),
    sentenceStyle: text(input.sentenceStyle, 40, "invalid_per_model_tone"),
    personality: text(input.personality, 120, "invalid_per_model_tone"),
  };
}

export function normalizeChatAdminPerModelRarity(input) {
  record(input, "invalid_per_model_rarity");
  rejectUnknownKeys(input, RARITY_KEYS, "invalid_per_model_rarity");
  if (
    typeof input.tier !== "string" ||
    !Object.hasOwn(CHAT_ADMIN_PER_MODEL_RARITY_TIERS, input.tier)
  ) {
    fail("invalid_per_model_rarity");
  }
  const tier = CHAT_ADMIN_PER_MODEL_RARITY_TIERS[input.tier];
  const maxActiveOffers = integerInRange(
    input.maxActiveOffers,
    1,
    tier.maxActiveOffers,
    "invalid_per_model_rarity",
  );
  return { tier: tier.id, maxActiveOffers };
}

export function normalizeChatAdminPerModelCharacterSettings(input) {
  record(input, "invalid_per_model_character");
  rejectUnknownKeys(input, CHARACTER_KEYS, "invalid_per_model_character");
  if (
    typeof input.characterId !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u.test(input.characterId)
  ) {
    fail("invalid_per_model_character_id");
  }
  // No auto-send is a hard invariant for every Character.
  if (input.autoSend !== undefined && input.autoSend !== false) {
    fail("per_model_auto_send_forbidden");
  }
  if (
    input.manualReviewRequired !== undefined &&
    input.manualReviewRequired !== true
  ) {
    fail("per_model_manual_review_required");
  }
  // Only the synthetic scope exists here; a real scope is rejected, not mapped.
  if (input.syntheticOnly !== undefined && input.syntheticOnly !== true) {
    fail("per_model_synthetic_only_required");
  }
  const variantCount =
    input.variantCount === undefined
      ? CHAT_ADMIN_PER_MODEL_VARIANT_COUNT
      : input.variantCount;
  if (variantCount !== CHAT_ADMIN_PER_MODEL_VARIANT_COUNT) {
    fail("per_model_variant_count_must_be_three");
  }
  if (
    input.variantLabels !== undefined &&
    (!Array.isArray(input.variantLabels) ||
      input.variantLabels.length !== CHAT_ADMIN_PER_MODEL_VARIANT_LABELS.length ||
      input.variantLabels.some(
        (label, index) => label !== CHAT_ADMIN_PER_MODEL_VARIANT_LABELS[index],
      ))
  ) {
    fail("per_model_variant_count_must_be_three");
  }
  if (
    typeof input.priceCurrency !== "string" ||
    !CHAT_ADMIN_PER_MODEL_CURRENCIES.includes(input.priceCurrency)
  ) {
    fail("invalid_per_model_price_currency");
  }
  return deepFreeze({
    characterId: input.characterId,
    displayName: text(input.displayName, 80, "invalid_per_model_character"),
    tone: normalizeChatAdminPerModelTone(input.tone),
    priceFloorMinor: integerInRange(
      input.priceFloorMinor,
      1,
      100_000_000,
      "invalid_per_model_price_floor",
    ),
    priceCurrency: input.priceCurrency,
    rarity: normalizeChatAdminPerModelRarity(input.rarity),
    variantCount: CHAT_ADMIN_PER_MODEL_VARIANT_COUNT,
    variantLabels: [...CHAT_ADMIN_PER_MODEL_VARIANT_LABELS],
    autoSend: CHAT_ADMIN_PER_MODEL_AUTO_SEND,
    manualReviewRequired: true,
    syntheticOnly: true,
  });
}

// The synthetic ChatAdmin 22 scope holds exactly two Characters. Each entry
// is normalized into its own object, so tone, floor and rarity stay isolated.
export function normalizeChatAdminPerModelSettings(input) {
  record(input, "invalid_per_model_settings");
  rejectUnknownKeys(input, REGISTRY_KEYS, "invalid_per_model_settings");
  if (input.version !== undefined && input.version !== 1) {
    fail("invalid_per_model_settings");
  }
  if (input.syntheticOnly !== undefined && input.syntheticOnly !== true) {
    fail("per_model_synthetic_only_required");
  }
  if (
    input.realActivationBlocked !== undefined &&
    input.realActivationBlocked !== true
  ) {
    fail("per_model_real_activation_must_stay_blocked");
  }
  if (
    input.realActivationBlocker !== undefined &&
    input.realActivationBlocker !==
      CHAT_ADMIN_PER_MODEL_REAL_ACTIVATION_BLOCKER
  ) {
    fail("per_model_real_activation_must_stay_blocked");
  }
  if (!Array.isArray(input.characters) || input.characters.length !== 2) {
    fail("per_model_exactly_two_characters_required");
  }
  const characters = input.characters.map((character) =>
    normalizeChatAdminPerModelCharacterSettings(character),
  );
  if (characters[0].characterId === characters[1].characterId) {
    fail("per_model_duplicate_character");
  }
  return deepFreeze({
    version: 1,
    syntheticOnly: true,
    realActivationBlocked:
      CHAT_ADMIN_PER_MODEL_REAL_ACTIVATION_BLOCKED,
    realActivationBlocker: CHAT_ADMIN_PER_MODEL_REAL_ACTIVATION_BLOCKER,
    variantCount: CHAT_ADMIN_PER_MODEL_VARIANT_COUNT,
    autoSend: CHAT_ADMIN_PER_MODEL_AUTO_SEND,
    characters,
  });
}

export function createSyntheticChatAdminPerModelSettings() {
  return normalizeChatAdminPerModelSettings({
    version: 1,
    syntheticOnly: true,
    characters: [
      {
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
      },
      {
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
      },
    ],
  });
}

export function getChatAdminPerModelCharacterSettings(registry, characterId) {
  const normalized = normalizeChatAdminPerModelSettings(registry);
  const found = normalized.characters.find(
    (character) => character.characterId === characterId,
  );
  if (!found) fail("per_model_character_not_found");
  return found;
}

export function assertChatAdminPerModelPriceFloor(
  characterSettings,
  priceMinor,
) {
  const character =
    normalizeChatAdminPerModelCharacterSettings(characterSettings);
  if (!Number.isSafeInteger(priceMinor)) {
    fail("invalid_per_model_price");
  }
  if (priceMinor < character.priceFloorMinor) {
    fail("per_model_price_below_floor");
  }
  return priceMinor;
}

export function assertChatAdminPerModelOffer(characterSettings, offer) {
  const character =
    normalizeChatAdminPerModelCharacterSettings(characterSettings);
  record(offer, "invalid_per_model_offer");
  if (offer.currency !== character.priceCurrency) {
    fail("per_model_offer_currency_mismatch");
  }
  for (const key of [
    "minimumPriceMinor",
    "recommendedPriceMinor",
    "maximumPriceMinor",
  ]) {
    if (!Number.isSafeInteger(offer[key])) fail("invalid_per_model_offer");
  }
  if (
    !(
      offer.minimumPriceMinor <= offer.recommendedPriceMinor &&
      offer.recommendedPriceMinor <= offer.maximumPriceMinor
    )
  ) {
    fail("invalid_per_model_offer");
  }
  // The floor binds every price of this Character, not only the minimum field.
  assertChatAdminPerModelPriceFloor(character, offer.minimumPriceMinor);
  assertChatAdminPerModelPriceFloor(character, offer.recommendedPriceMinor);
  const discount = offer.maximumDiscountPercent ?? 0;
  if (!Number.isSafeInteger(discount) || discount < 0 || discount > 100) {
    fail("invalid_per_model_offer");
  }
  const effectiveMinor = Math.floor(
    (offer.recommendedPriceMinor * (100 - discount)) / 100,
  );
  if (discount > 0) {
    assertChatAdminPerModelPriceFloor(character, effectiveMinor);
  }
  return deepFreeze({
    minimumPriceMinor: offer.minimumPriceMinor,
    recommendedPriceMinor: offer.recommendedPriceMinor,
    maximumPriceMinor: offer.maximumPriceMinor,
    maximumDiscountPercent: discount,
    currency: offer.currency,
    effectivePriceMinor: effectiveMinor,
  });
}

export function assertChatAdminPerModelVariants(variants) {
  if (
    !Array.isArray(variants) ||
    variants.length !== CHAT_ADMIN_PER_MODEL_VARIANT_COUNT ||
    variants.some(
      (variant) => typeof variant !== "string" || !variant.trim(),
    )
  ) {
    fail("per_model_exactly_three_variants_required");
  }
  return deepFreeze(
    variants.map((textValue, index) => ({
      label: CHAT_ADMIN_PER_MODEL_VARIANT_LABELS[index],
      text: textValue.trim(),
    })),
  );
}

export function evaluateChatAdminPerModelRealActivation() {
  return deepFreeze({
    allowed: false,
    blocked: true,
    blocker: CHAT_ADMIN_PER_MODEL_REAL_ACTIVATION_BLOCKER,
    syntheticOnly: true,
    autoSend: CHAT_ADMIN_PER_MODEL_AUTO_SEND,
    variantCount: CHAT_ADMIN_PER_MODEL_VARIANT_COUNT,
  });
}

export function assertChatAdminPerModelRealActivation() {
  fail(CHAT_ADMIN_PER_MODEL_REAL_ACTIVATION_BLOCKER);
}

export function buildChatAdminPerModelContextSnapshot(characterSettings) {
  const character =
    normalizeChatAdminPerModelCharacterSettings(characterSettings);
  return deepFreeze({
    characterId: character.characterId,
    tone: { ...character.tone },
    priceFloorMinor: character.priceFloorMinor,
    priceCurrency: character.priceCurrency,
    rarity: { ...character.rarity },
    variantCount: CHAT_ADMIN_PER_MODEL_VARIANT_COUNT,
    variantLabels: [...CHAT_ADMIN_PER_MODEL_VARIANT_LABELS],
    autoSend: CHAT_ADMIN_PER_MODEL_AUTO_SEND,
    manualReviewRequired: true,
    syntheticOnly: true,
    realActivationBlocked:
      CHAT_ADMIN_PER_MODEL_REAL_ACTIVATION_BLOCKED,
    realActivationBlocker: CHAT_ADMIN_PER_MODEL_REAL_ACTIVATION_BLOCKER,
  });
}
