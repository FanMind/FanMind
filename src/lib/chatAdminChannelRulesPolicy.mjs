// Pure per-channel content rules for ChatAdmin (Jobs 12+14, channel part).
// No I/O, no persistence, no sending. Fail closed: unknown channel or
// unknown category is blocked, never allowed by default.

export class ChatAdminChannelRulesError extends Error {
  constructor(code) {
    super(code);
    this.name = "ChatAdminChannelRulesError";
    this.code = code;
  }
}

export const CHAT_ADMIN_CHANNELS = Object.freeze([
  "facebook",
  "instagram",
  "whatsapp",
  "tiktok",
  "x",
  "discord",
  "onlyfans",
  "telegram",
]);

export const CHAT_ADMIN_CONTENT_CATEGORIES = Object.freeze([
  "casual_chat",
  "flirt_mild",
  "erotic_teaser",
  "explicit_adult",
  "media_offer",
  "external_link",
  "off_platform_payment",
  "contact_exchange",
  "meeting_invitation",
]);

const CHANNEL_ALIASES = Object.freeze({
  facebook: "facebook",
  fb: "facebook",
  facebook_messenger: "facebook",
  messenger: "facebook",
  instagram: "instagram",
  ig: "instagram",
  whatsapp: "whatsapp",
  wa: "whatsapp",
  tiktok: "tiktok",
  tik_tok: "tiktok",
  x: "x",
  twitter: "x",
  x_twitter: "x",
  discord: "discord",
  onlyfans: "onlyfans",
  of: "onlyfans",
  telegram: "telegram",
  tg: "telegram",
});

const CATEGORY_ALIASES = Object.freeze({
  casual_chat: "casual_chat",
  casual: "casual_chat",
  chat: "casual_chat",
  flirt_mild: "flirt_mild",
  flirt: "flirt_mild",
  mild_flirt: "flirt_mild",
  erotic_teaser: "erotic_teaser",
  teaser: "erotic_teaser",
  explicit_adult: "explicit_adult",
  explicit: "explicit_adult",
  adult: "explicit_adult",
  adult_content: "explicit_adult",
  media_offer: "media_offer",
  paid_media: "media_offer",
  media: "media_offer",
  external_link: "external_link",
  link: "external_link",
  off_platform_link: "external_link",
  off_platform_payment: "off_platform_payment",
  external_payment: "off_platform_payment",
  payment: "off_platform_payment",
  contact_exchange: "contact_exchange",
  contact_info: "contact_exchange",
  contact: "contact_exchange",
  meeting_invitation: "meeting_invitation",
  meeting: "meeting_invitation",
  offline_meeting: "meeting_invitation",
});

// Complete matrix: every channel lists every category exactly once as
// allowed or blocked. Meeting invitations and off-platform payment are
// blocked on every channel (manual, on-platform handling only).
export const CHAT_ADMIN_CHANNEL_RULE_MATRIX = Object.freeze({
  facebook: Object.freeze({
    allowed: Object.freeze(["casual_chat", "flirt_mild", "media_offer", "external_link", "contact_exchange"]),
    blocked: Object.freeze(["erotic_teaser", "explicit_adult", "off_platform_payment", "meeting_invitation"]),
  }),
  instagram: Object.freeze({
    allowed: Object.freeze(["casual_chat", "flirt_mild"]),
    blocked: Object.freeze(["erotic_teaser", "explicit_adult", "media_offer", "external_link", "off_platform_payment", "contact_exchange", "meeting_invitation"]),
  }),
  whatsapp: Object.freeze({
    allowed: Object.freeze(["casual_chat", "flirt_mild", "external_link", "contact_exchange"]),
    blocked: Object.freeze(["erotic_teaser", "explicit_adult", "media_offer", "off_platform_payment", "meeting_invitation"]),
  }),
  tiktok: Object.freeze({
    allowed: Object.freeze(["casual_chat", "flirt_mild"]),
    blocked: Object.freeze(["erotic_teaser", "explicit_adult", "media_offer", "external_link", "off_platform_payment", "contact_exchange", "meeting_invitation"]),
  }),
  x: Object.freeze({
    allowed: Object.freeze(["casual_chat", "flirt_mild", "erotic_teaser", "media_offer", "external_link", "contact_exchange"]),
    blocked: Object.freeze(["explicit_adult", "off_platform_payment", "meeting_invitation"]),
  }),
  discord: Object.freeze({
    allowed: Object.freeze(["casual_chat", "flirt_mild", "erotic_teaser", "media_offer", "external_link", "contact_exchange"]),
    blocked: Object.freeze(["explicit_adult", "off_platform_payment", "meeting_invitation"]),
  }),
  onlyfans: Object.freeze({
    allowed: Object.freeze(["casual_chat", "flirt_mild", "erotic_teaser", "explicit_adult", "media_offer", "external_link"]),
    blocked: Object.freeze(["off_platform_payment", "contact_exchange", "meeting_invitation"]),
  }),
  telegram: Object.freeze({
    allowed: Object.freeze(["casual_chat", "flirt_mild", "erotic_teaser", "media_offer", "external_link", "contact_exchange"]),
    blocked: Object.freeze(["explicit_adult", "off_platform_payment", "meeting_invitation"]),
  }),
});

function normalizeKey(value) {
  return value.trim().toLowerCase().replace(/[\s-]+/gu, "_");
}

export function normalizeChatAdminChannel(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new ChatAdminChannelRulesError("invalid_channel");
  }
  const channel = CHANNEL_ALIASES[normalizeKey(value)];
  if (!channel) throw new ChatAdminChannelRulesError("unknown_channel");
  return channel;
}

export function normalizeChatAdminContentCategory(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new ChatAdminChannelRulesError("invalid_content_category");
  }
  const category = CATEGORY_ALIASES[normalizeKey(value)];
  if (!category) throw new ChatAdminChannelRulesError("unknown_content_category");
  return category;
}

export function getChatAdminChannelRules(channelInput) {
  const channel = normalizeChatAdminChannel(channelInput);
  const rules = CHAT_ADMIN_CHANNEL_RULE_MATRIX[channel];
  return Object.freeze({
    channel,
    allowed: Object.freeze([...rules.allowed]),
    blocked: Object.freeze([...rules.blocked]),
  });
}

function resolveEvaluationInput(channelOrInput, categoryInput) {
  if (channelOrInput && typeof channelOrInput === "object" && !Array.isArray(channelOrInput)) {
    return { channel: channelOrInput.channel, category: channelOrInput.category };
  }
  return { channel: channelOrInput, category: categoryInput };
}

// Returns a decision object and never throws for a blocked category.
// Throws only for malformed input shape; unknown names fail closed as block.
export function evaluateChatAdminChannelContent(channelOrInput, categoryInput) {
  const { channel: rawChannel, category: rawCategory } = resolveEvaluationInput(channelOrInput, categoryInput);
  if (typeof rawChannel !== "string" || !rawChannel.trim() || typeof rawCategory !== "string" || !rawCategory.trim()) {
    throw new ChatAdminChannelRulesError("invalid_channel_evaluation_input");
  }
  let channel;
  let category;
  try {
    channel = normalizeChatAdminChannel(rawChannel);
  } catch {
    return Object.freeze({ decision: "block", allowed: false, channel: null, category: null, reason: "unknown_channel" });
  }
  try {
    category = normalizeChatAdminContentCategory(rawCategory);
  } catch {
    return Object.freeze({ decision: "block", allowed: false, channel, category: null, reason: "unknown_content_category" });
  }
  const rules = CHAT_ADMIN_CHANNEL_RULE_MATRIX[channel];
  if (rules.blocked.includes(category)) {
    return Object.freeze({ decision: "block", allowed: false, channel, category, reason: "channel_content_blocked" });
  }
  if (rules.allowed.includes(category)) {
    return Object.freeze({ decision: "allow", allowed: true, channel, category, reason: "channel_content_allowed" });
  }
  // Unreachable while the matrix is complete; stay fail closed.
  return Object.freeze({ decision: "block", allowed: false, channel, category, reason: "channel_content_blocked" });
}

export function isChatAdminChannelContentAllowed(channelOrInput, categoryInput) {
  try {
    return evaluateChatAdminChannelContent(channelOrInput, categoryInput).allowed === true;
  } catch {
    return false;
  }
}

export function assertChatAdminChannelContentAllowed(channelOrInput, categoryInput) {
  const result = evaluateChatAdminChannelContent(channelOrInput, categoryInput);
  if (!result.allowed) {
    throw new ChatAdminChannelRulesError(result.reason);
  }
  return result;
}
