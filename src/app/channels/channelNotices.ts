/**
 * Every code the channel connections put into the address. Only these may open
 * a message; a new code needs an entry here, or its message stays hidden.
 */
const sharedErrors = [
  "callback",
  "channel_unavailable",
  "config",
  "demo_disabled",
  "disconnect_unconfirmed",
  "encryption",
  "oauth",
  "role",
  "save",
  "workspace",
  "workspace_inactive",
];
const channelErrors = {
  facebook: new Set([
    ...sharedErrors,
    "comment_review",
    "insights_review",
    "no_page",
    "no_page_token",
    "page_permissions",
    "page_selection_expired",
    "page_selection_fetch",
    "page_selection_invalid",
    "page_selection_required",
    "processing",
  ]),
  instagram: new Set(sharedErrors),
};
const facebookDiscoveryError =
  /^page_discovery_(accounts_edge|accounts_field|granular_page|granular_targets|token_debug)_(transport|http|shape)_[0-9]{1,3}_[0-9]{1,4}$/;

const socialResults = new Set([
  "connected",
  "connection_changed",
  "connection_failed",
  "credential_invalid",
  "messaging_unavailable",
  "oauth_denied",
  "oauth_invalid",
  "owner_required",
  "pilot_unavailable",
  "provider_access_required",
  "provider_cleanup_required",
  "provider_failed",
  "provider_identity_invalid",
  "provider_invalid",
  "provider_scope_invalid",
  "rate_limited",
  "reconnect_required",
  "storage_unavailable",
  "unsupported_provider",
]);

/** The error code from the address, or null if FanMind never sends it. */
export function knownChannelError(
  channel: "facebook" | "instagram",
  code: string | null,
): string | null {
  if (!code) return null;
  if (channelErrors[channel].has(code)) return code;
  return channel === "facebook" && facebookDiscoveryError.test(code)
    ? code
    : null;
}

export function isKnownSocialResult(code: string | null): code is string {
  return code !== null && socialResults.has(code);
}
