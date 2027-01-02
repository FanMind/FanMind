"use client";

import { StagingInstagramIngressControls } from "./StagingInstagramIngressControls";
import { StagingFacebookIngressControls } from "./StagingFacebookIngressControls";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ComingSoonMark } from "@/components/ComingSoonMark";
import { getPlatformLogoLabel, PlatformLogo } from "@/components/PlatformLogo";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { SocialProviderConnection, type SocialProviderKey } from "./SocialProviderConnection";
import { ChannelConnectionSteps } from "./ChannelConnectionSteps";
import { FacebookCommentSyncForm } from "./FacebookCommentSyncForm";
import styles from "./channels.module.css";
import { type TelegramWebhookStatus } from "@/lib/telegramStatus";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { wt } from "@/lib/workspaceCopy";
import {
  formatMetaThrottleNotice,
  readMetaSyncFailureDetail,
  readMetaThrottleUntil,
} from "@/lib/metaProviderErrorPolicy.mjs";
import {
  syncFacebookMessengerHistoryFromChannelPage,
  syncInstagramMessengerHistoryFromChannelPage,
} from "./metaSyncActions";
import { WhatsAppConnectionBox, type WhatsAppConnection } from "./WhatsAppConnectionBox";

type ChannelStatus =
  | "Live / manuell nutzbar"
  | "Phase 3 / Beta oder Roadmap"
  | "Phase 7 / Roadmap"
  | "Phase 8 / noch nicht begonnen"
  | "Coming Soon / geplant / vorbereitet"
  | "Beta";
type ChannelPurpose =
  | "Nachrichten"
  | "Kommentare"
  | "Reviews"
  | "Community"
  | "Posteingang";
type ChannelCategory =
  | "Globale Hauptkanäle"
  | "Creator & Community"
  | "Business & Reviews"
  | "Internationale Märkte";

type FacebookConnection = {
  page_name: string | null;
  page_id: string | null;
  webhook_subscribed: boolean;
  last_event_at: string | null;
  has_page_access_token: boolean;
  scopes: string[] | null;
  last_comment_fetch_at: string | null;
  last_comment_fetch_count: number | null;
  last_comment_fetch_error: string | null;
  last_messenger_sync_at: string | null;
  last_messenger_sync_checked_count: number | null;
  last_messenger_sync_imported_inbound_count: number | null;
  last_messenger_sync_imported_outbound_count: number | null;
  last_messenger_sync_imported_media_count: number | null;
  last_messenger_sync_skipped_count: number | null;
  last_messenger_sync_error: string | null;
  last_messenger_sync_outbound_at: string | null;
};

type InstagramConnection = {
  unified?: boolean;
  account_name: string | null;
  account_id: string | null;
  has_access_token: boolean;
  scopes: string[] | null;
  token_expires_at: string | null;
  reconnect_notice: "soon" | "expired" | null;
  webhook_subscribed: boolean;
  last_messenger_sync_at: string | null;
  last_messenger_sync_checked_count: number | null;
  last_messenger_sync_imported_inbound_count: number | null;
  last_messenger_sync_imported_outbound_count: number | null;
  last_messenger_sync_skipped_count: number | null;
  last_messenger_sync_error: string | null;
};

type MetaWebhookStorageHealth = {
  serviceRoleConfigured: boolean;
  tableReadable: boolean;
  error: string | null;
};

type FacebookLiveSetupStatus = {
  facebookAppIdConfigured: boolean;
  facebookAppSecretConfigured: boolean;
  redirectUriConfigured: boolean;
  webhookVerifyTokenConfigured: boolean;
  publicBaseUrlConfigured: boolean;
  metaBusinessIdConfigured: boolean;
  tokenEncryptionConfigured: boolean;
  oauthCallbackUrl: string | null;
  stagingIngressEnabled?: boolean;
};

type TelegramMessage = {
  id: string;
  contact_id: string;
  author_label: string | null;
  content: string;
  source_type: string | null;
  created_at: string | null;
};

type MetaWebhookEvent = {
  id: string;
  event_type: string;
  page_id: string | null;
  sender_id: string | null;
  text: string | null;
  message_text: string | null;
  status: string;
  error_reason: string | null;
  received_at: string;
};

type ChannelInput = {
  key: string;
  name: string;
  description: string;
  status: ChannelStatus;
  purpose: ChannelPurpose;
  technology: string;
  live: boolean;
};

type Channel = {
  key: string;
  logoKey: string;
  name: string;
  category: ChannelCategory;
  description: string;
  status: ChannelStatus;
  purpose: ChannelPurpose;
  technology: string;
  live: boolean;
  inputs: ChannelInput[];
};

type ChannelGroup = {
  id: string;
  label: ChannelCategory;
  channels: Channel[];
};

const safetyNotice =
  "Keine automatische Sendefunktion. Antworten werden vorbereitet und manuell geprüft.";
const demoNotice =
  "Dieser Demo-Workspace ist öffentlich. Echte Kanalverbindungen und externe Tests sind deaktiviert.";

const phase3ChannelKeys = new Set(["facebook", "instagram", "whatsapp"]);
const phase7ChannelKeys = new Set(["tiktok", "twitter", "discord", "discord-server", "onlyfans"]);
const currentChannelKeys = new Set(["email", "website-chat", "webform", "manual"]);
const preparedPhase8ChannelKeys = new Set(["telegram", "threads"]);

function isMetaPilotChannel(key: string) {
  return key === "facebook" || key === "instagram";
}

function beginMetaAuthorization(provider: "facebook" | "instagram", scope: "messages" | "comments" | "insights") {
  // OAuth needs a document navigation: an SPA fetch cannot follow the external login.
  const target = new URL(`/api/integrations/${provider}/start`, window.location.origin);
  target.searchParams.set("type", `${provider}_${scope}`);
  window.location.assign(target.href);
}

function roadmapPhaseForChannel(key: string) {
  if (phase3ChannelKeys.has(key)) return 3;
  if (phase7ChannelKeys.has(key)) return 7;
  if (currentChannelKeys.has(key)) return null;
  return 8;
}

function roadmapStatusForPhase(phase: number | null): ChannelStatus {
  if (phase === 3) return "Phase 3 / Beta oder Roadmap";
  if (phase === 7) return "Phase 7 / Roadmap";
  if (phase === 8) return "Phase 8 / noch nicht begonnen";
  return "Coming Soon / geplant / vorbereitet";
}

const makeInput = (
  key: string,
  name: string,
  purpose: ChannelPurpose,
  description: string,
  technology = "Roadmap-Eingang vorbereitet",
  live = false,
): ChannelInput => ({
  key,
  name,
  description,
  status: live
    ? "Live / manuell nutzbar"
    : "Coming Soon / geplant / vorbereitet",
  purpose,
  technology,
  live,
});

const makeChannel = (
  group: ChannelCategory,
  key: string,
  name: string,
  purpose: ChannelPurpose,
  description: string,
  technology = "Roadmap-Eingang vorbereitet",
  inputs?: ChannelInput[],
): Channel => {
  const phase = roadmapPhaseForChannel(key);
  const preparedPhase8Groundwork = phase === 8 && preparedPhase8ChannelKeys.has(key);
  const rawInputs = inputs ?? [
    makeInput(key, name, purpose, description, technology),
  ];
  const channelInputs = phase === 8 && !preparedPhase8Groundwork
    ? rawInputs.map((input) => ({
        ...input,
        description: "Diese Verbindung ist Phase 8 zugeordnet. Die Umsetzung hat noch nicht begonnen.",
        status: roadmapStatusForPhase(8),
        technology: "Phase 8 · noch nicht begonnen",
      }))
    : rawInputs.map((input) => ({
        ...input,
        status: input.live
          ? input.status
          : preparedPhase8Groundwork
            ? "Coming Soon / geplant / vorbereitet"
            : roadmapStatusForPhase(phase),
      }));
  const live = channelInputs.every((input) => input.live);

  return {
    key,
    logoKey: key,
    name,
    category: group,
    description: phase === 8 && !preparedPhase8Groundwork
      ? "Diese Plattform ist Phase 8 zugeordnet. Die Umsetzung hat noch nicht begonnen."
      : description,
    status: live
      ? "Live / manuell nutzbar"
      : preparedPhase8Groundwork
        ? "Coming Soon / geplant / vorbereitet"
        : roadmapStatusForPhase(phase),
    purpose,
    technology: phase === 8 && !preparedPhase8Groundwork ? "Phase 8 · noch nicht begonnen" : technology,
    live,
    inputs: channelInputs,
  };
};

const channelGroups: ChannelGroup[] = [
  {
    id: "global",
    label: "Globale Hauptkanäle",
    channels: [
      makeChannel(
        "Globale Hauptkanäle",
        "instagram",
        "Instagram",
        "Posteingang",
        "Direktnachrichten und Kommentare deines Professional-Kontos, je mit eigener Berechtigung.",
        "2 vorbereitete Eingänge",
        [
          makeInput(
            "instagram-messages",
            "Nachrichten / DM",
            "Nachrichten",
            "DM-Inbox als vorbereiteter Eingang.",
          ),
          makeInput(
            "instagram-comments",
            "Kommentare",
            "Kommentare",
            "Kommentar-Moderation als geplanter Eingang.",
          ),
        ],
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "tiktok",
        "TikTok",
        "Posteingang",
        "Offizielle Profilanmeldung. Nachrichten und Kommentare benötigen eine gesonderte Freigabe.",
        "Profilanbindung in Arbeit",
        [
          makeInput(
            "tiktok-messages",
            "Nachrichten",
            "Nachrichten",
            "Nachrichtenzugang wird separat geprüft; Login allein gibt keine DMs frei.",
          ),
          makeInput(
            "tiktok-comments",
            "Kommentare",
            "Kommentare",
            "Kommentar-Signale für spätere Prüfung.",
          ),
        ],
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "youtube",
        "YouTube",
        "Community",
        "Kommentare und Live-Chat sind getrennt sichtbar, aber unter YouTube gebündelt.",
        "2 vorbereitete Eingänge",
        [
          makeInput(
            "youtube-comments",
            "Kommentare",
            "Kommentare",
            "Kommentar-Eingang für Kanalfeedback.",
          ),
          makeInput(
            "youtube-live-chat",
            "Live-Chat",
            "Community",
            "Live-Chat-Auswertung ist geplant.",
          ),
        ],
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "facebook",
        "Facebook",
        "Posteingang",
        "Messenger-Nachrichten und Seiten-Kommentare, je mit eigener Meta-Berechtigung.",
        "2 Meta-Beta-Eingänge",
        [
          makeInput(
            "facebook-messages",
            "Nachrichten",
            "Nachrichten",
            "Messenger-Nachrichten werden nach erfolgreicher Verbindung beim Erstabgleich in FanMind eingelesen.",
            "Meta OAuth · DM-Import",
          ),
          makeInput(
            "facebook-comments",
            "Kommentare",
            "Kommentare",
            "Page-Kommentare benötigen eine separate Meta-Berechtigung und können danach in FanMind synchronisiert werden.",
            "Meta OAuth · Kommentar-Import",
          ),
        ],
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "whatsapp",
        "WhatsApp",
        "Nachrichten",
        "Die Anbindung an WhatsApp Business ist in Vorbereitung. Eine Verbindung ist noch nicht möglich.",
        "1 vorbereiteter Eingang",
        [
          makeInput(
            "whatsapp-messages",
            "Nachrichten",
            "Nachrichten",
            "WhatsApp Business Inbox als Roadmap-Kanal.",
          ),
        ],
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "telegram",
        "Telegram",
        "Posteingang",
        "Telegram bleibt Coming Soon, solange kein produktiver Kanal aktiv ist.",
        "Bot-/Account-Struktur vorbereitet",
        [
          makeInput(
            "telegram-inbox",
            "Telegram",
            "Posteingang",
            "Bot- oder Account-Struktur ist vorbereitet, aber nicht produktiv verbunden.",
            "Bot-/Account-Struktur vorbereitet",
          ),
        ],
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "snapchat",
        "Snapchat",
        "Nachrichten",
        "Snapchat-Inbox ist vorgemerkt.",
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "linkedin",
        "LinkedIn",
        "Posteingang",
        "LinkedIn-Nachrichten und Kommentare werden getrennt geplant.",
        "2 vorbereitete Eingänge",
        [
          makeInput(
            "linkedin-messages",
            "Nachrichten",
            "Nachrichten",
            "LinkedIn-Nachrichten als späterer Inbox-Eingang.",
          ),
          makeInput(
            "linkedin-comments",
            "Kommentare",
            "Kommentare",
            "LinkedIn-Kommentare als späterer Moderations-Eingang.",
          ),
        ],
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "discord",
        "Discord",
        "Community",
        "Discord Server / Channel Inbox als geplanter Community-Eingang.",
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "twitter",
        "X / Twitter",
        "Posteingang",
        "Offizielle Kontoanmeldung mit Lesevorschau für Direktnachrichten. Erwähnungen und Antworten sind nicht enthalten.",
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "threads",
        "Threads",
        "Kommentare",
        "Antworten auf deine Beiträge und Erwähnungen als Lesevorschau. Direktnachrichten gibt Threads nicht frei.",
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "reddit",
        "Reddit",
        "Community",
        "Reddit-Konversationen als geplanter Community-Eingang.",
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "email",
        "E-Mail",
        "Posteingang",
        "E-Mail-Postfach als geplanter Eingang.",
        "Roadmap-Eingang vorbereitet",
        [
          makeInput(
            "email-inbox",
            "E-Mail-Inbox",
            "Posteingang",
            "E-Mail-Postfach als geplanter Eingang.",
          ),
        ],
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "website-chat",
        "Website-Chat",
        "Nachrichten",
        "Website-Chat als späterer Inbox-Kanal.",
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "webform",
        "Webformular",
        "Posteingang",
        "Formular-Eingang für Leads und Support-Anfragen.",
      ),
      makeChannel(
        "Globale Hauptkanäle",
        "manual",
        "Manuell",
        "Posteingang",
        "Manuelle Erfassung ist live nutzbar.",
        "Manuelle Kontakte · Notizen",
        [
          makeInput(
            "manual",
            "Manuell",
            "Posteingang",
            "Manuelle Erfassung ist live nutzbar.",
            "Manuelle Kontakte · Notizen",
            true,
          ),
        ],
      ),
    ],
  },
  {
    id: "creator",
    label: "Creator & Community",
    channels: [
      makeChannel(
        "Creator & Community",
        "onlyfans",
        "OnlyFans",
        "Community",
        "Unverbindliche Phase-7-Prüfung; keine Anbindung oder Zusage.",
        "Phase 7 · technische und rechtliche Prüfung erforderlich",
      ),
      makeChannel(
        "Creator & Community",
        "twitch",
        "Twitch",
        "Community",
        "Streams, Chat und Community-Signale.",
      ),
      makeChannel(
        "Creator & Community",
        "pinterest",
        "Pinterest",
        "Kommentare",
        "Pins und Kommentare als geplanter Eingang.",
      ),
      makeChannel(
        "Creator & Community",
        "patreon",
        "Patreon / Memberships",
        "Community",
        "Membership-Nachrichten und Support-Kontext.",
      ),
      makeChannel(
        "Creator & Community",
        "ko-fi",
        "Ko-fi",
        "Community",
        "Supporter-Nachrichten und Membership-Signale.",
      ),
      makeChannel(
        "Creator & Community",
        "buy-me-a-coffee",
        "Buy Me a Coffee",
        "Community",
        "Supporter-Nachrichten als Roadmap-Kanal.",
      ),
      makeChannel(
        "Creator & Community",
        "substack",
        "Newsletter / Substack",
        "Posteingang",
        "Newsletter-Antworten und Community-Kontext.",
      ),
      makeChannel(
        "Creator & Community",
        "youtube-live-chat",
        "YouTube Live-Chat",
        "Community",
        "Live-Chat-Auswertung für Creator.",
      ),
      makeChannel(
        "Creator & Community",
        "discord-server",
        "Discord Server",
        "Community",
        "Server-Community und Channel-Nachrichten.",
      ),
      makeChannel(
        "Creator & Community",
        "reddit-communities",
        "Reddit Communities",
        "Community",
        "Subreddit-Konversationen und Kommentare.",
      ),
    ],
  },
  {
    id: "business",
    label: "Business & Reviews",
    channels: [
      "Google Business Profile",
      "Google Reviews",
      "Reviews / Bewertungen",
      "Trustpilot",
      "App Store Reviews",
      "Play Store Reviews",
      "Shopify",
      "Amazon",
      "Etsy",
      "Mercado Libre",
    ].map((name) =>
      makeChannel(
        "Business & Reviews",
        name,
        name,
        "Reviews",
        "Review-, Shop- oder Business-Feedback als geplanter Eingang.",
      ),
    ),
  },
  {
    id: "international",
    label: "Internationale Märkte",
    channels: [
      "WeChat",
      "Douyin",
      "Xiaohongshu / RedNote",
      "Weibo",
      "Kuaishou",
      "Bilibili",
      "QQ",
      "LINE",
      "KakaoTalk",
      "Viber",
      "ShareChat",
      "Moj",
      "Josh",
    ].map((name) =>
      makeChannel(
        "Internationale Märkte",
        name,
        name,
        "Community",
        "Internationaler Marktkanal als langfristige Roadmap-Vorbereitung.",
      ),
    ),
  },
];

/** Channels with a working entry or a real connection, and WhatsApp for the launch. The others stay in the catalogue above. */
const connectableChannelKeys = new Set(["facebook", "instagram", "whatsapp", "tiktok", "twitter", "manual"]);

const visibleChannelGroups: ChannelGroup[] = showUnfinished.plannedChannels
  ? channelGroups
  : channelGroups
      .map((group) => ({
        ...group,
        channels: group.channels.filter((channel) => connectableChannelKeys.has(channel.key)),
      }))
      .filter((group) => group.channels.length > 0);

/** The planning words belong to the catalogue above and are only shown together with it. */
const plainChannelTexts = new Map([
  ["Phase 3 / Beta oder Roadmap", "In Vorbereitung"],
  ["Phase 7 / Roadmap", "In Vorbereitung"],
  ["Coming Soon / geplant / vorbereitet", "In Vorbereitung"],
  ["Roadmap-Eingang vorbereitet", "Eingang vorbereitet"],
  ["Kanal-Roadmap", "Kanal"],
]);

/** Step and error numbers of the last fetch; the stored text itself is not shown. */
function MetaSyncFailureDetail({ locale, stored }: { locale: FanMindLanguage; stored: string }) {
  const detail = readMetaSyncFailureDetail(stored, locale);
  const pausedUntil = readMetaThrottleUntil(stored);
  return (
    <>
      {pausedUntil ? <small> {formatMetaThrottleNotice(pausedUntil, locale)}</small> : null}
      {detail ? <small> ({detail})</small> : null}
    </>
  );
}

function channelText(locale: FanMindLanguage, text: string): string {
  return wt(locale, showUnfinished.plannedChannels ? text : plainChannelTexts.get(text) ?? text);
}

/** With the server switch on, WhatsApp is a working beta channel, not a plan. */
const whatsappLiveTexts = {
  description: "WhatsApp-Nachrichten empfangen und selbst beantworten.",
  status: "Beta" as const,
  technology: "Cloud API · Textnachrichten",
};

/** The WhatsApp card exists only while the server switch is on. */
const whatsappChannelGroups: ChannelGroup[] = channelGroups
  .map((group) => ({
    ...group,
    channels: group.channels
      .filter(
        (channel) =>
          channel.key === "whatsapp" ||
          visibleChannelGroups.some((visible) =>
            visible.channels.some((entry) => entry.key === channel.key),
          ),
      )
      .map((channel) =>
        channel.key === "whatsapp"
          ? {
              ...channel,
              ...whatsappLiveTexts,
              inputs: channel.inputs.map((input) => ({ ...input, ...whatsappLiveTexts })),
            }
          : channel,
      ),
  }))
  .filter((group) => group.channels.length > 0);

function BodyPortal({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return null;

  return createPortal(children, document.body);
}

const threadsChannel = channelGroups.flatMap((group) => group.channels).find((channel) => channel.key === "threads");

/** The Threads card exists only while its server switch is on or an account is still connected. */
function withThreads(groups: ChannelGroup[]): ChannelGroup[] {
  if (!threadsChannel || groups.some((group) => group.channels.some((channel) => channel.key === "threads"))) return groups;
  return groups.map((group) => group.label === threadsChannel.category ? { ...group, channels: [...group.channels, threadsChannel] } : group);
}

export function ChannelsGrid({
  facebookConnection,
  facebookError,
  facebookLiveSetupStatus,
  instagramConnection,
  instagramError,
  connectedSocialChannels = [],
  threadsEnabled = false,
  instagramOAuthConfigured,
  metaChannelsEnabled = { facebook: false, instagram: false },
  instagramCommentsOffered = true,
  facebookCommentsOffered = true,
  demoConnectionsDisabled = false,
  locale,
  whatsappEnabled = false,
  whatsappConnection = null,
  whatsappError = null,
  whatsappDisconnected = false,
}: {
  whatsappEnabled?: boolean;
  whatsappConnection?: WhatsAppConnection | null;
  whatsappError?: string | null;
  /** The browser just came back from disconnecting the number. */
  whatsappDisconnected?: boolean;
  facebookConnection: FacebookConnection | null;
  facebookError?: string | null;
  instagramConnection: InstagramConnection | null;
  instagramError?: string | null;
  instagramOAuthConfigured: boolean;
  /** Which Meta channels take new connections. The server routes enforce it. */
  metaChannelsEnabled?: { facebook: boolean; instagram: boolean; facebookAccess?: boolean };
  /** False where comments are not subscribed, as on Production. */
  instagramCommentsOffered?: boolean;
  facebookCommentsOffered?: boolean;
  connectedSocialChannels?: string[];
  /** Switched on for this test account, or still connected. The server routes enforce it. */
  threadsEnabled?: boolean;
  metaWebhookEvents: MetaWebhookEvent[];
  metaWebhookError?: string | null;
  metaWebhookStorageHealth: MetaWebhookStorageHealth;
  facebookLiveSetupStatus: FacebookLiveSetupStatus;
  telegramMessages: TelegramMessage[];
  telegramMessagesError?: string | null;
  telegramSetupStatus: TelegramWebhookStatus;
  telegramCheckRequested: boolean;
  demoConnectionsDisabled?: boolean;
  locale: FanMindLanguage;
}) {
  const baseChannelGroups = whatsappEnabled ? whatsappChannelGroups : visibleChannelGroups;
  const shownChannelGroups = threadsEnabled ? withThreads(baseChannelGroups) : baseChannelGroups;
  const [activeGroupId, setActiveGroupId] = useState(shownChannelGroups[0].id);
  const [activeChannel, setActiveChannel] = useState<Channel | null>(null);
  const [notice, setNotice] = useState("");
  const modalRef = useRef<HTMLDivElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  const activeGroup =
    shownChannelGroups.find((group) => group.id === activeGroupId) ??
    shownChannelGroups[0];
  const showTabs = shownChannelGroups.length > 1;
  const facebookOAuthConfigured =
    facebookLiveSetupStatus.facebookAppIdConfigured &&
    facebookLiveSetupStatus.facebookAppSecretConfigured &&
    facebookLiveSetupStatus.redirectUriConfigured &&
    facebookLiveSetupStatus.tokenEncryptionConfigured;
  const facebookCommentsAuthorized = Boolean(
    facebookConnection?.scopes?.includes("pages_read_engagement") &&
      facebookConnection?.scopes?.includes("pages_read_user_content"),
  );
  // The scope of the Instagram login and the one of the shared Meta login.
  const instagramCommentsAuthorized = Boolean(
    instagramConnection?.scopes?.some((scope) => scope === "instagram_business_manage_comments" || scope === "instagram_manage_comments"),
  );

  const [socialConnected, setSocialConnected] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(connectedSocialChannels.map((key) => [key, true])),
  );
  // The dialog reports a change, so the card behind it stays right.
  const onSocialConnection = useCallback((provider: SocialProviderKey, connected: boolean) => {
    setSocialConnected((current) => ({ ...current, [provider === "x" ? "twitter" : provider]: connected }));
  }, []);

  /** A channel that is switched off takes no new or renewed connection. */
  const isUnavailable = (key: string) =>
    (key === "facebook" && !metaChannelsEnabled.facebook) ||
    (key === "instagram" && !metaChannelsEnabled.instagram) ||
    (key === "whatsapp" && !whatsappEnabled);
  const channelDescription = (channel: Channel) => {
    if (!isUnavailable(channel.key)) return wt(locale, channel.description);
    // A working Facebook or Instagram connection stays usable, so the sentence must not deny it.
    const stillConnected =
      (channel.key === "facebook" && facebookConnection && facebookConnection.has_page_access_token !== false) ||
      (channel.key === "instagram" && instagramConnection && instagramConnection.has_access_token !== false);
    return wt(locale, stillConnected
      ? "Deine Verbindung besteht weiter. Neue Verbindungen sind derzeit nicht möglich."
      : "Derzeit nicht verfügbar. Eine neue Verbindung ist noch nicht möglich.");
  };

  /** The only status of a channel. Card and dialog both show it, so they always agree. */
  const channelStatus = (channel: Channel): { label: string; connected: boolean } => {
    const status = (label: string, connected = false) => ({ label: channelText(locale, label), connected });
    if (isMetaPilotChannel(channel.key)) {
      const [connection, access, configured] = channel.key === "facebook"
        ? [facebookConnection, facebookConnection?.has_page_access_token, facebookOAuthConfigured]
        : [instagramConnection, instagramConnection?.has_access_token, instagramOAuthConfigured];
      if (connection && access !== false) return status("Verbunden", true);
      if (isUnavailable(channel.key)) return status("Nicht verfügbar");
      if (connection) return status("Erneut verbinden nötig");
      return status(configured ? "Nicht verbunden" : "In Vorbereitung");
    }
    if (channel.key === "whatsapp") {
      if (!whatsappEnabled) return status("Nicht verfügbar");
      if (!whatsappConnection) return status("Nicht verbunden");
      return whatsappConnection.has_access_token ? status("Verbunden", true) : status("Erneut verbinden nötig");
    }
    if (socialConnected[channel.key]) return status("Verbunden", true);
    return status(channel.status, channel.live);
  };
  const activeStatus = activeChannel ? channelStatus(activeChannel) : null;

  useEffect(() => {
    const openReturnedChannel = () => {
      const query = new URLSearchParams(window.location.search);
      const provider = query.get("social");
      const connected = query.get("connected");
      const instagramReturn = ["instagram_messages", "instagram_comments", "instagram_insights"].includes(connected ?? "") || (query.has("instagram_error") && Boolean(instagramError));
      const facebookReturn = ["facebook_messages", "facebook_comments", "facebook_insights"].includes(connected ?? "") || (query.has("facebook_error") && Boolean(facebookError));
      const whatsappReturn = connected === "whatsapp" || query.has("whatsapp_error") || query.get("disconnected") === "whatsapp";
      const key = provider === "x" ? "twitter" : provider === "tiktok" ? "tiktok" : provider === "threads" && threadsEnabled ? "threads" : instagramReturn ? "instagram" : facebookReturn ? "facebook" : whatsappReturn ? "whatsapp" : null;
      if (!key) return;
      const group = channelGroups.find(group => group.channels.some(channel => channel.key === key));
      // The beta texts of the WhatsApp dialog only apply while the switch is on.
      const groups = whatsappReturn && whatsappEnabled ? whatsappChannelGroups : channelGroups;
      const channel = groups.flatMap(entry => entry.channels).find(channel => channel.key === key);
      if (group && channel) { setActiveGroupId(group.id); setActiveChannel(channel); }
    };
    const frame = window.requestAnimationFrame(openReturnedChannel);
    window.addEventListener("popstate", openReturnedChannel);
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("popstate", openReturnedChannel); };
  }, [facebookError, instagramError, threadsEnabled, whatsappEnabled]);

  useEffect(() => {
    if (!activeChannel) return;

    modalBodyRef.current?.scrollTo({ top: 0, left: 0 });
    modalRef.current?.focus({ preventScroll: true });

    const previousBodyOverflow = document.body.style.overflow;
    const previousDocumentOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActiveChannel(null);
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousDocumentOverflow;
    };
  }, [activeChannel]);

  const openModal = (channel: Channel) => {
    setNotice("");
    setActiveChannel(channel);
  };

  return (
    <section className={styles.gridSection} aria-label={wt(locale, "Kanalkarten")}>
      {demoConnectionsDisabled ? (
        <p className={styles.modalNotice} role="status">
          {wt(locale, demoNotice)}
        </p>
      ) : null}

      {showTabs ? (
        <div className={styles.tabs} role="tablist" aria-label={wt(locale, "Kanalgruppen")}>
          {shownChannelGroups.map((group) => {
            const active = group.id === activeGroup.id;

            return (
              <button
                key={group.id}
                type="button"
                className={`${styles.tabButton} ${active ? styles.tabButtonActive : ""}`}
                role="tab"
                aria-selected={active}
                aria-controls="channel-tab-panel"
                id={`channel-tab-${group.id}`}
                onClick={() => setActiveGroupId(group.id)}
              >
                <span>{wt(locale, group.label)}</span>
                <span className={styles.tabCount}>{group.channels.length}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div
        id="channel-tab-panel"
        role={showTabs ? "tabpanel" : undefined}
        aria-labelledby={showTabs ? `channel-tab-${activeGroup.id}` : undefined}
        className={styles.channelGrid}
      >
        {activeGroup.channels.map((channel) => {
          const status = channelStatus(channel);
          return (
          <article className={styles.channelCard} key={channel.key}>
            <button
              type="button"
              className={styles.cardButton}
              onClick={() => openModal(channel)}
            >
              <div className={styles.cardTopline}>
                <div className={styles.identityGroup}>
                  <PlatformLogo
                    className={styles.logoTile}
                    label={wt(locale, getPlatformLogoLabel(channel.logoKey))}
                    platform={channel.logoKey}
                    size="md"
                  />
                  <div>
                    <h3>{wt(locale, channel.name)}</h3>
                    <p>{channelDescription(channel)}</p>
                  </div>
                </div>
                <span
                  className={styles.infoIcon}
                  title={wt(locale, "Keine automatische Sendefunktion")}
                  aria-label="Info"
                >
                  i
                </span>
              </div>

              <span className={styles.metaRow}>
                <span
                  className={`${styles.statusBadge} ${
                    status.connected ? styles.statusConnected : styles.statusPreview
                  }`}
                >
                  {status.connected ? (
                    <span className={styles.signalDot} aria-hidden="true" />
                  ) : null}
                  {status.label}
                </span>
                {showUnfinished.plannedChannels ? (
                  <span className={styles.techBadge}>{channelText(locale, channel.technology)}</span>
                ) : null}
              </span>

              <span className={styles.cardSummary}>
                {showUnfinished.plannedChannels ? (
                <span className={styles.inputCountBadge}>
                  {channel.status === "Phase 8 / noch nicht begonnen"
                    ? wt(locale, "Noch keine Eingänge umgesetzt")
                    : whatsappEnabled && channel.key === "whatsapp"
                      ? wt(locale, "1 Beta-Eingang")
                      : isMetaPilotChannel(channel.key)
                      ? `${channel.inputs.length} ${wt(locale, "Beta-Eingänge")}`
                      : channel.inputs.length === 1
                        ? wt(locale, "1 Eingang vorbereitet")
                        : `${channel.inputs.length} ${wt(locale, "Eingänge vorbereitet")}`}
                </span>
                ) : null}
                <span className={styles.inputTypeHint}>
                  {channel.inputs.map((input) => wt(locale, input.purpose)).join(" · ")}
                </span>
              </span>

              <span className={styles.cardSpacer} />
              <span className={styles.cardActions}>
                <span className={styles.primaryCardAction}>{wt(locale, "Details")}</span>
              </span>
              {showUnfinished.plannedChannels && !channel.live && !isMetaPilotChannel(channel.key) ? (
                <ComingSoonMark
                  className={styles.soonCornerBadge}
                  size="overlay"
                />
              ) : null}
            </button>
          </article>
          );
        })}
      </div>

      {activeChannel ? (
        <BodyPortal>
          <div
            className={styles.modalBackdrop}
            role="presentation"
            onMouseDown={() => setActiveChannel(null)}
          >
            <div
              ref={modalRef}
              className={styles.modal}
              role="dialog"
              aria-modal="true"
              aria-labelledby="channel-modal-title"
              tabIndex={-1}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <div className={styles.modalHeader}>
                <PlatformLogo
                  className={styles.modalLogo}
                  label={wt(locale, getPlatformLogoLabel(activeChannel.logoKey))}
                  platform={activeChannel.logoKey}
                  size="lg"
                />
                <div>
                  <p className={styles.modalEyebrow}>
                    {whatsappEnabled && activeChannel.key === "whatsapp" ? wt(locale, "Kanal-Beta") : channelText(locale, "Kanal-Roadmap")}
                  </p>
                  <h2 id="channel-modal-title">{wt(locale, activeChannel.name)}</h2>
                  <div className={styles.metaRow}>
                    {showUnfinished.plannedChannels && !activeChannel.live && !isMetaPilotChannel(activeChannel.key) ? (
                      <ComingSoonMark
                        className={styles.soonBadgeImage}
                        size="small"
                        alt={wt(locale, "Coming Soon / geplant / vorbereitet")}
                      />
                    ) : (
                      <span
                        className={`${styles.statusBadge} ${
                          activeStatus?.connected ? styles.statusConnected : styles.statusPreview
                        }`}
                      >
                        {activeStatus?.label}
                      </span>
                    )}
                    <span className={styles.techBadge}>
                      {wt(locale, activeChannel.category)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.modalClose}
                  aria-label={wt(locale, "Schließen")}
                  onClick={() => setActiveChannel(null)}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>

              <div ref={modalBodyRef} className={styles.modalBody}>
                <p className={styles.modalText}>{channelDescription(activeChannel)}</p>
                <div className={styles.modalDetailGrid}>
                  {["facebook", "instagram", "onlyfans", "website-chat"].includes(activeChannel.key) ? (
                    <div className={`${styles.releaseBox} ${styles.fullWidthBlock}`}>
                      <strong>{wt(locale, "KI-Antworten mit menschlicher Übergabe")}</strong>
                      <p>{wt(locale, "Jeder Creator verwendet seinen eigenen FanMind-Account. Öffne den passenden Fan und prüfe den KI-Entwurf. Du sendest jede Antwort selbst, im Originalkanal oder, wo freigeschaltet, mit deinem Klick in FanMind. Sendest du im Originalkanal, speichere anschließend nur den tatsächlich gesendeten Text als bestätigten Ausgang.")}</p>
                      <p>{wt(locale, "Das Öffnen oder Kopieren einer Antwort ist weder ein Versand- noch ein Kaufnachweis.")}</p>
                      {activeChannel.key === "onlyfans" ? <p>{wt(locale, "OnlyFans kann als manuelle Quelle verwendet werden. Eine direkte API-Anbindung, automatischer Abruf oder automatisches Senden ist damit nicht freigegeben. Die technische und rechtliche Prüfung bleibt offen.")}</p> : null}
                      <Link href="/fans">{wt(locale, "Fans und Antwortentwürfe öffnen")}</Link>{" · "}<Link href="/settings/ai-usage">{wt(locale, "Creator-Stimme vorbereiten")}</Link>
                    </div>
                  ) : null}
                  {activeChannel.key === "facebook" ? (
                    <div
                      className={`${styles.releaseBox} ${styles.fullWidthBlock}`}
                    >
                      <strong>{facebookConnection ? wt(locale, "Eigene Facebook-Seite · Beta") : metaChannelsEnabled.facebook ? wt(locale, "Eigene Facebook-Seite verbinden · Beta") : wt(locale, "Facebook ist derzeit nicht verfügbar")}</strong>
                      {metaChannelsEnabled.facebook ? (
                        <ChannelConnectionSteps name="Facebook" locale={locale} />
                      ) : (
                        <p role="status">{facebookConnection && metaChannelsEnabled.facebookAccess === false
                          ? wt(locale, "Deine Verbindung besteht weiter. Neue Verbindungen sind derzeit nicht möglich.")
                          : facebookConnection
                          ? wt(locale, "Neue Verbindungen und erneute Freigaben sind derzeit nicht verfügbar. Deine bestehende Verbindung kannst du weiter abgleichen und trennen.")
                          : wt(locale, "Derzeit nicht verfügbar. Eine neue Verbindung ist noch nicht möglich.")}</p>
                      )}
                      {facebookError && facebookError !== "channel_unavailable" ? (
                        <p className={styles.modalNotice} role="alert">
                          {facebookError === "disconnect_unconfirmed"
                            ? wt(locale, "FanMind konnte die Trennung von Facebook nicht bestätigen. Prüfe den angezeigten Verbindungsstatus.")
                            : facebookError === "page_selection_required"
                            ? wt(locale, "Dieses Meta-Konto verwaltet mehrere Seiten. FanMind hat bewusst keine Seite automatisch gewählt. Die ausdrückliche Seitenauswahl wird vor dieser Verbindung benötigt.")
                            : facebookError === "workspace_inactive"
                              ? wt(locale, "Die Freigabe deines Workspaces konnte nicht bestätigt werden. Bitte lass deinen Zugang im FanMind-Adminbereich prüfen und versuche die Verbindung danach erneut.")
                              : facebookError === "config"
                                ? wt(locale, "Die Facebook-Serverkonfiguration ist noch nicht vollständig. Es wurde keine Meta-Verbindung gestartet.")
                                : facebookError === "page_permissions"
                                  ? wt(locale, "Meta hat die benötigten Messenger-Berechtigungen nicht bestätigt. Die Verbindung wurde nicht gespeichert.")
                                  : /^page_discovery_(accounts_edge|accounts_field|granular_page|granular_targets|token_debug)_(transport|http|shape)_[0-9]{1,3}_[0-9]{1,4}$/.test(facebookError)
                                    ? `${wt(locale, "Die Meta-Seitenliste konnte nicht vollständig geladen werden. Diagnose:")} ${facebookError}. ${wt(locale, "Es wurde keine Verbindung gespeichert.")}`
                                  : facebookError === "no_page"
                                    ? wt(locale, "Meta hat keine technisch abrufbare Seite geliefert. Prüfe die ausgewählten Seiten und deine Seitenzugriffsrechte bei Facebook und verbinde erneut.")
                                    : facebookError === "no_page_token"
                                      ? wt(locale, "Für diese Seite fehlt ein gültiger Seitentoken. Prüfe deine Seitenrechte bei Meta.")
                                      : facebookError === "page_selection_fetch"
                                        ? wt(locale, "Die Seitenliste konnte nicht vollständig geladen werden. Bitte starte die Facebook-Verbindung erneut.")
                                  : facebookError === "comment_review"
                                    ? wt(locale, "Meta hat die benötigten Kommentar-Berechtigungen noch nicht freigegeben.")
                                    : wt(locale, "Die Facebook-Verbindung wurde nicht abgeschlossen. Es wurden keine fremden Kontodaten übernommen.")}
                        </p>
                      ) : null}
                      {facebookConnection ? (
                        <>
                          <MetaConnectionSummary
                            locale={locale}
                            accountLabel="Verbundene Seite:"
                            account={facebookConnection.page_name}
                            lastFetchAt={facebookConnection.last_messenger_sync_at}
                            newMessages={(facebookConnection.last_messenger_sync_imported_inbound_count ?? 0) + (facebookConnection.last_messenger_sync_imported_outbound_count ?? 0)}
                            commentsApproved={facebookCommentsAuthorized}
                          >
                            {facebookConnection.last_messenger_sync_error ? (
                              <li>{wt(locale, "Der letzte Nachrichtenabruf ist fehlgeschlagen.")}</li>
                            ) : null}
                            {facebookConnection.last_comment_fetch_error ? (
                              <li>
                                {facebookConnection.last_comment_fetch_error.startsWith("__fanmind_comment_cursor_v1__:")
                                  ? wt(locale, "Noch nicht alles abgerufen: weitere Kommentare warten auf Fortsetzung.")
                                  : wt(locale, "Der letzte Kommentarabruf ist fehlgeschlagen.")}
                              </li>
                            ) : null}
                          </MetaConnectionSummary>
                          {facebookLiveSetupStatus.stagingIngressEnabled && facebookConnection.page_id === "1208778912321696" ? <StagingFacebookIngressControls locale={locale} /> : null}
                          <div className={styles.connectionCardActions}>
                            <form action={syncFacebookMessengerHistoryFromChannelPage}>
                              {/* The server refuses to fetch while Facebook is closed for this workspace. */}
                              <button type="submit" disabled={demoConnectionsDisabled || metaChannelsEnabled.facebookAccess === false}>{wt(locale, "Facebook-DMs jetzt synchronisieren")}</button>
                            </form>
                            {metaChannelsEnabled.facebook ? (
                              <>
                                <button type="button" disabled={demoConnectionsDisabled} onClick={() => beginMetaAuthorization("facebook", "messages")}>{wt(locale, "Messenger-Berechtigung prüfen")}</button>
                                {facebookCommentsAuthorized || !facebookCommentsOffered ? null : (
                                  <button type="button" disabled={demoConnectionsDisabled} onClick={() => beginMetaAuthorization("facebook", "comments")}>{wt(locale, "Kommentare freigeben")}</button>
                                )}
                              </>
                            ) : null}
                            {facebookCommentsOffered ? (
                              <FacebookCommentSyncForm
                                disabled={demoConnectionsDisabled || metaChannelsEnabled.facebookAccess === false}
                                authorized={facebookCommentsAuthorized}
                                locale={locale}
                              />
                            ) : null}
                            {showUnfinished.insightsPermissions && metaChannelsEnabled.facebook ? (
                              <button type="button" disabled={demoConnectionsDisabled} onClick={() => beginMetaAuthorization("facebook", "insights")}>{wt(locale, "Insights freigeben")}</button>
                            ) : null}
                            <form action="/api/integrations/facebook/disconnect" method="post">
                              <button type="submit" disabled={demoConnectionsDisabled}>{wt(locale, "Verbindung trennen")}</button>
                            </form>
                          </div>
                        </>
                      ) : !metaChannelsEnabled.facebook ? null : (
                        <>
                          <ul className={styles.compactStatusList}>
                            <li>{wt(locale, "Login erfolgt direkt bei Meta; kein Passwort wird an FanMind übergeben.")}</li>
                            <li>{wt(locale, "Die Verbindung gilt nur für den aktuell angemeldeten FanMind-Workspace.")}</li>
                            <li>{wt(locale, "Mehrere verwaltete Seiten werden nicht automatisch ausgewählt.")}</li>
                            {showUnfinished.insightsPermissions ? (
                              <li>{wt(locale, "Eigene Posts und Insights werden als Workspace-Cache gespeichert.")}</li>
                            ) : null}
                            <li>{wt(locale, "Nach dem Verbinden werden bis zu 150 aktuelle Nachrichten je Chat geladen.")}</li>
                            <li>{wt(locale, "Persönliche fremde Posts und Profile werden nicht kopiert oder automatisch ausgelesen.")}</li>
                          </ul>
                          <div className={styles.connectionCardActions}>
                            <button
                                type="button"
                                disabled={demoConnectionsDisabled || !facebookOAuthConfigured}
                               onClick={() => beginMetaAuthorization("facebook", "messages")}>{wt(locale, "Eigene Facebook-Seite verbinden")}</button>
                          </div>
                        </>
                      )}
                    </div>
                  ) : null}

                  {activeChannel.key === "instagram" ? (
                    <div
                      className={`${styles.releaseBox} ${styles.fullWidthBlock}`}
                    >
                      <strong>{instagramConnection || metaChannelsEnabled.instagram ? wt(locale, "Eigenes Instagram-Professional-Konto · Beta") : wt(locale, "Instagram ist derzeit nicht verfügbar")}</strong>
                      {metaChannelsEnabled.instagram ? (
                        <ChannelConnectionSteps name="Instagram" locale={locale} />
                      ) : (
                        <p role="status">{instagramConnection
                          ? wt(locale, "Deine Verbindung besteht weiter. Neue Verbindungen sind derzeit nicht möglich.")
                          : wt(locale, "Derzeit nicht verfügbar. Eine neue Verbindung ist noch nicht möglich.")}</p>
                      )}
                      {instagramError && instagramError !== "channel_unavailable" ? (
                        <p className={styles.modalNotice} role="alert">
                          {instagramError === "disconnect_unconfirmed"
                            ? wt(locale, "FanMind konnte die Trennung von Instagram nicht bestätigen. Prüfe den angezeigten Verbindungsstatus.")
                            : instagramError === "workspace_inactive"
                            ? wt(locale, "Die Freigabe deines Workspaces konnte nicht bestätigt werden. Bitte lass deinen Zugang im FanMind-Adminbereich prüfen und versuche die Verbindung danach erneut.")
                            : wt(locale, "Die Instagram-Verbindung wurde nicht abgeschlossen. Es wurden keine fremden Kontodaten oder Meta-Rohinhalte gespeichert.")}
                        </p>
                      ) : null}
                      {instagramConnection ? (
                        <>
                          <MetaConnectionSummary
                            locale={locale}
                            accountLabel="Verbundener Account:"
                            account={instagramConnection.account_name ? `@${instagramConnection.account_name}` : null}
                            lastFetchAt={instagramConnection.last_messenger_sync_at}
                            newMessages={(instagramConnection.last_messenger_sync_imported_inbound_count ?? 0) + (instagramConnection.last_messenger_sync_imported_outbound_count ?? 0)}
                            commentsApproved={instagramCommentsAuthorized}
                          >
                            {instagramConnection.token_expires_at ? (
                              <li>{wt(locale, "Verbindung gültig bis:")} {formatSyncTimestamp(locale, instagramConnection.token_expires_at)}</li>
                            ) : null}
                            {showUnfinished.insightsPermissions ? (
                              <li>{wt(locale, "Eigene Posts/Insights: als Workspace-Cache vorgesehen")}</li>
                            ) : null}
                            {instagramConnection.last_messenger_sync_error ? (
                              <li>
                                {wt(locale, "Der letzte Nachrichtenabruf ist fehlgeschlagen.")}
                                <MetaSyncFailureDetail locale={locale} stored={instagramConnection.last_messenger_sync_error} />
                              </li>
                            ) : null}
                          </MetaConnectionSummary>
                          {instagramConnection.reconnect_notice && metaChannelsEnabled.instagram ? (
                            <div role="status">
                              <p>{wt(locale, instagramConnection.reconnect_notice === "expired"
                                ? "Die Instagram-Verbindung ist abgelaufen. Es kommen keine neuen Nachrichten an."
                                : "Die Instagram-Verbindung läuft bald ab und wurde nicht automatisch verlängert.")}</p>
                              <button type="button" disabled={demoConnectionsDisabled || !instagramOAuthConfigured} onClick={() => beginMetaAuthorization("instagram", "messages")}>{wt(locale, "Instagram neu verbinden")}</button>
                            </div>
                          ) : null}
                          {instagramConnection.unified ? <StagingInstagramIngressControls locale={locale} /> : null}
                          <div className={styles.connectionCardActions}>
                            <form action={syncInstagramMessengerHistoryFromChannelPage}>
                              {/* The server refuses to fetch while Instagram is off for this workspace. */}
                              <button type="submit" disabled={demoConnectionsDisabled || !metaChannelsEnabled.instagram}>{wt(locale, "Instagram-DMs jetzt synchronisieren")}</button>
                            </form>
                            {metaChannelsEnabled.instagram ? (
                              <>
                                <button type="button" disabled={demoConnectionsDisabled} onClick={() => beginMetaAuthorization("instagram", "messages")}>{wt(locale, "DM-Zugriff prüfen")}</button>
                                {instagramCommentsAuthorized || !instagramCommentsOffered ? null : (
                                  <button type="button" disabled={demoConnectionsDisabled} onClick={() => beginMetaAuthorization("instagram", "comments")}>{wt(locale, "Kommentare freigeben")}</button>
                                )}
                              </>
                            ) : null}
                            {showUnfinished.insightsPermissions && metaChannelsEnabled.instagram ? (
                              <button type="button" disabled={demoConnectionsDisabled} onClick={() => beginMetaAuthorization("instagram", "insights")}>{wt(locale, "Insights freigeben")}</button>
                            ) : null}
                            <form action="/api/integrations/instagram/disconnect" method="post">
                              <button type="submit" disabled={demoConnectionsDisabled}>{wt(locale, "Verbindung trennen")}</button>
                            </form>
                          </div>
                        </>
                      ) : !metaChannelsEnabled.instagram ? null : (
                        <>
                          <ul className={styles.compactStatusList}>
                            <li>{wt(locale, "Login erfolgt direkt bei Instagram; kein Passwort wird an FanMind übergeben.")}</li>
                            <li>{wt(locale, "Unterstützt werden nur Professional-Konten.")}</li>
                            <li>{showUnfinished.insightsPermissions
                              ? wt(locale, "Eigene Posts/Insights werden gecacht; autorisierte Chats werden inkrementell gespeichert.")
                              : wt(locale, "Freigegebene Chats werden in FanMind gespeichert.")}</li>
                            <li>{wt(locale, "Persönliche fremde Posts und Profile werden nicht kopiert oder automatisch ausgelesen.")}</li>
                            <li>{wt(locale, "Vollständige Followerlisten und rein private Konten werden nicht unterstützt.")}</li>
                          </ul>
                          <div className={styles.connectionCardActions}>
                            <button
                                type="button"
                                disabled={demoConnectionsDisabled || !instagramOAuthConfigured}
                               onClick={() => beginMetaAuthorization("instagram", "messages")}>{wt(locale, "Eigenes Instagram-Konto verbinden")}</button>
                          </div>
                        </>
                      )}
                    </div>
                  ) : null}

                  {activeChannel.key === "whatsapp" && (whatsappEnabled || whatsappConnection || whatsappError || whatsappDisconnected) ? (
                    <WhatsAppConnectionBox
                      available={whatsappEnabled}
                      connection={whatsappConnection}
                      error={whatsappError}
                      disconnected={whatsappDisconnected}
                      disabled={demoConnectionsDisabled}
                      locale={locale}
                    />
                  ) : null}

                  {activeChannel.key === "tiktok" || activeChannel.key === "twitter" || (activeChannel.key === "threads" && threadsEnabled) ? (
                    <SocialProviderConnection key={activeChannel.key} provider={activeChannel.key === "twitter" ? "x" : activeChannel.key === "threads" ? "threads" : "tiktok"} demo={demoConnectionsDisabled} locale={locale} onConnection={onSocialConnection} />
                  ) : null}

                  <div className={styles.releaseBox}>
                    <strong>{wt(locale, "Details")}</strong>
                    <ul className={styles.compactStatusList}>
                      <li>{wt(locale, "Kanalname:")} {wt(locale, activeChannel.name)}</li>
                      <li>{wt(locale, "Kategorie:")} {wt(locale, activeChannel.category)}</li>
                      <li>Status: {activeStatus?.label}</li>
                      <li>{wt(locale, "Zweck:")} {wt(locale, activeChannel.purpose)}</li>
                      {showUnfinished.plannedChannels ? (
                        <li>
                          {wt(locale, "Verbindungen:")} {activeChannel.inputs.length} {wt(locale, "getrennte Eingänge")}
                        </li>
                      ) : null}
                      {isUnavailable(activeChannel.key) ? (
                        <li>{wt(locale, "Neue Verbindungen sind derzeit nicht möglich.")}</li>
                      ) : activeChannel.key === "facebook" || activeChannel.key === "instagram" ? (
                        <>
                          <li>{wt(locale, "Nachrichten werden erst nach erfolgreicher Kontoautorisierung importiert; Kommentare benötigen eine separate Berechtigung.")}</li>
                          <li>{wt(locale, "Automatisches Senden bleibt deaktiviert.")}</li>
                        </>
                      ) : activeChannel.key === "tiktok" || activeChannel.key === "twitter" || (activeChannel.key === "threads" && threadsEnabled) ? (
                        activeStatus?.connected ? null : <li>{wt(locale, "Offizielle Kontoanbindung in Vorbereitung; Nutzung erst nach Testfreigabe.")}</li>
                      ) : whatsappEnabled && activeChannel.key === "whatsapp" ? (
                        <li>{locale === "en" ? "Receiving text messages; replies only by your own click." : "Empfang von Textnachrichten; Antworten nur mit eigenem Klick."}</li>
                      ) : (
                        <>
                          <li>{wt(locale, "Keine OAuth-, Connect- oder Sync-Aktion")}</li>
                          <li>{wt(locale, "Externe Kanalaktionen bleiben deaktiviert")}</li>
                        </>
                      )}
                    </ul>
                  </div>

                  {showUnfinished.plannedChannels && !isMetaPilotChannel(activeChannel.key) ? (
                  <div
                    className={`${styles.releaseBox} ${styles.fullWidthBlock}`}
                  >
                    <strong>{wt(locale, "Geplante Verbindungsblöcke")}</strong>
                    <div className={styles.connectionGrid}>
                      {activeChannel.inputs.map((input) => (
                        <article
                          className={styles.connectionCard}
                          key={input.key}
                        >
                          <div className={styles.connectionCardHeader}>
                            <strong>
                              {wt(locale, activeChannel.name)} {wt(locale, input.name)}
                            </strong>
                            <span
                              className={`${styles.statusBadge} ${
                                input.live
                                  ? styles.statusConnected
                                  : styles.statusPreview
                              }`}
                            >
                              {input.live ? wt(locale, "Live / manuell") : wt(locale, input.status)}
                            </span>
                          </div>
                          <p>{wt(locale, input.description)}</p>
                          <div className={styles.inputMeta}>
                            <span>{wt(locale, input.purpose)}</span>
                            <span>{wt(locale, input.technology)}</span>
                          </div>
                          <span className={styles.connectionHint}>{wt(locale, "Separat verbindbar, sobald freigegeben.")}</span>
                          <div className={styles.connectionCardActions}>
                            <button
                              type="button"
                              disabled={demoConnectionsDisabled}
                              onClick={() =>
                                setNotice(
                                  demoConnectionsDisabled
                                    ? wt(locale, demoNotice)
                                    : `${wt(locale, activeChannel.name)} ${wt(locale, input.name)} ${wt(locale, "wurde lokal vorgemerkt. Es wurde keine API-Aktion gestartet.")}`,
                                )
                              }
                            >
                              {demoConnectionsDisabled
                                ? wt(locale, "Im Demo-Modus deaktiviert")
                                : input.live
                                  ? wt(locale, "Details vormerken")
                                  : wt(locale, "Verbindung vormerken")}
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                  ) : null}
                  <div className={styles.releaseBox}>
                    <strong>{wt(locale, "Sicherheit")}</strong>
                    <ul>
                      <li>{wt(locale, safetyNotice)}</li>
                      {demoConnectionsDisabled ? <li>{wt(locale, demoNotice)}</li> : null}
                    </ul>
                  </div>
                </div>
                {notice ? (
                  <p className={styles.modalNotice} role="status">
                    {notice}
                  </p>
                ) : null}
                <div className={styles.modalActions}>
                  {showUnfinished.plannedChannels && !isMetaPilotChannel(activeChannel.key) ? (
                    <button
                      type="button"
                      className={styles.secondaryModalButton}
                      disabled={demoConnectionsDisabled}
                      onClick={() =>
                        setNotice(
                          demoConnectionsDisabled
                            ? wt(locale, demoNotice)
                            : `${wt(locale, activeChannel.name)} ${wt(locale, "wurde lokal vorgemerkt. Es wurde keine API-Aktion gestartet.")}`,
                        )
                      }
                    >
                      {demoConnectionsDisabled
                        ? wt(locale, "Demo-Modus aktiv")
                        : wt(locale, "Details vormerken")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={styles.secondaryModalButton}
                    onClick={() => setActiveChannel(null)}
                  >{wt(locale, "Schließen")}</button>
                </div>
              </div>
            </div>
          </div>
        </BodyPortal>
      ) : null}
    </section>
  );
}

/** Connected Facebook and Instagram accounts: the same lines, in everyday words. */
function MetaConnectionSummary({ locale, accountLabel, account, lastFetchAt, newMessages, commentsApproved, children }: {
  locale: FanMindLanguage;
  accountLabel: string;
  account: string | null;
  lastFetchAt: string | null;
  newMessages: number;
  commentsApproved: boolean;
  children?: ReactNode;
}) {
  return (
    <ul className={styles.compactStatusList}>
      <li>{wt(locale, accountLabel)} {account ?? wt(locale, "Name nicht verfügbar")}</li>
      <li>{wt(locale, "Letzter Abruf:")} {formatSyncTimestamp(locale, lastFetchAt)}</li>
      {lastFetchAt ? <li>{wt(locale, "Zuletzt geladen:")} {newMessages}</li> : null}
      <li>{wt(locale, "Kommentare:")} {wt(locale, commentsApproved ? "freigegeben" : "nicht freigegeben")}</li>
      {children}
    </ul>
  );
}

function formatSyncTimestamp(locale: FanMindLanguage, value: string | null): string {
  if (!value) return wt(locale, "noch nicht ausgeführt");
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return wt(locale, "Zeitpunkt nicht verfügbar");
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "de-CH", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
