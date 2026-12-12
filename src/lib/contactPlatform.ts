export type PlatformValue =
  | "whatsapp"
  | "instagram"
  | "tiktok"
  | "facebook"
  | "x"
  | "discord"
  | "telegram"
  | "email"
  | "onlyfans"
  | "manual";

export const PLATFORM_OPTIONS: Array<{
  value: PlatformValue;
  label: string;
  shortLabel: string;
}> = [
  { value: "whatsapp", label: "WhatsApp", shortLabel: "WA" },
  { value: "instagram", label: "Instagram", shortLabel: "IG" },
  { value: "tiktok", label: "TikTok", shortLabel: "TT" },
  { value: "facebook", label: "Facebook", shortLabel: "FB" },
  { value: "x", label: "X / Twitter", shortLabel: "X" },
  { value: "discord", label: "Discord", shortLabel: "DC" },
  { value: "telegram", label: "Telegram", shortLabel: "TG" },
  { value: "email", label: "E-Mail", shortLabel: "@" },
  { value: "onlyfans", label: "OnlyFans", shortLabel: "OF" },
  { value: "manual", label: "Manuell", shortLabel: "M" },
];

const PLATFORM_ALIAS_MAP: Record<string, PlatformValue> = {
  whatsapp: "whatsapp",
  whats_app: "whatsapp",
  instagram: "instagram",
  instagram_messages: "instagram",
  instagram_comments: "instagram",
  insta: "instagram",
  ig: "instagram",
  tiktok: "tiktok",
  tik_tok: "tiktok",
  facebook: "facebook",
  fb: "facebook",
  twitter: "x",
  x: "x",
  x_com: "x",
  discord: "discord",
  telegram: "telegram",
  tg: "telegram",
  telegram_messages: "telegram",
  mail: "email",
  e_mail: "email",
  email: "email",
  onlyfans: "onlyfans",
  only_fans: "onlyfans",
  manual: "manual",
  manuell: "manual",
  other: "manual",
  sonstiges: "manual",
};

function getPlatformKey(value: string | null | undefined): string {
  return (
    value
      ?.trim()
      .toLowerCase()
      .replace(/@/g, "email")
      .replace(/&/g, "and")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") ?? ""
  );
}

function normalizeKnownPlatform(
  value: string | null | undefined,
): PlatformValue | null {
  const key = getPlatformKey(value);
  return key ? (PLATFORM_ALIAS_MAP[key] ?? null) : null;
}

export function normalizePlatform(
  value: string | null | undefined,
): PlatformValue {
  return normalizeKnownPlatform(value) ?? "manual";
}

export function formatPlatformLabel(value: string | null | undefined): string {
  const platform = normalizePlatform(value);

  return (
    PLATFORM_OPTIONS.find((option) => option.value === platform)?.label ??
    "Manuell"
  );
}

export function getPlatformShortLabel(
  value: string | null | undefined,
): string {
  const platform = normalizePlatform(value);

  return (
    PLATFORM_OPTIONS.find((option) => option.value === platform)?.shortLabel ??
    "M"
  );
}
