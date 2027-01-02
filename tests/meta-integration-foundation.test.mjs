import "./instagram-unified.cases.mjs";
import "./instagram-login.cases.mjs";
import "./instagram-token-refresh.cases.mjs";
import './facebook-staging-ingress.cases.mjs';
import "./facebook-single-workspace.cases.mjs";
import "./production-meta-reply.cases.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  META_CONNECTION_CAPABILITIES,
  META_GRAPH_API_VERSION,
  PROHIBITED_SENSITIVE_INFERENCES,
  canManageMetaConnections,
  evaluateAnalysisActivation,
  evaluateExternalAccountBinding,
} from "../src/lib/metaIntegrationPolicy.mjs";
import {
  FACEBOOK_PAGE_SELECTION_MAX_AGE_SECONDS,
  normalizeFacebookPageSelectionId,
  normalizeFacebookPageSelectionPayload,
} from "../src/lib/facebookPageSelectionPolicy.mjs";
import {
  META_INCREMENTAL_CHAT_FETCH_LIMIT,
  META_INITIAL_CHAT_BACKFILL_LIMIT,
  META_PERSONAL_CONTENT_RETENTION_DAYS,
  META_SYNC_MODE,
  buildMinimalFanProfile,
  evaluateMetaDataUse,
} from "../src/lib/metaDataHandlingPolicy.mjs";
import {
  describeMetaSyncFailure,
  readMetaSyncFailureDetail,
  sanitizeMetaProviderError,
} from "../src/lib/metaProviderErrorPolicy.mjs";
import { assertMetaConversationSyncBudget } from "../src/lib/metaConversationPaginationPolicy.mjs";
import {
  isUsableMetaAppId,
  isUsableMetaAppSecret,
  normalizeMetaCallbackUrl,
  normalizeMetaRuntimeValue,
} from "../src/lib/metaRuntimeConfigPolicy.mjs";

async function source(path) {
  // Patterns are written for LF; a Windows checkout may use CRLF.
  return (await readFile(path, "utf8")).replace(/\r\n/gu, "\n");
}

test("Meta runtime configuration rejects deploy placeholders and binds callbacks to the active app", () => {
  const previous = {
    ack: process.env.FANMIND_CORE_FLOW_FIXTURE_ACK,
    app: process.env.NEXT_PUBLIC_APP_URL,
    fanmindApp: process.env.FANMIND_APP_URL,
    supabase: process.env.NEXT_PUBLIC_SUPABASE_URL,
  };
  try {
    process.env.NEXT_PUBLIC_APP_URL = "https://fanmind.ch";
    delete process.env.FANMIND_APP_URL;
    delete process.env.FANMIND_CORE_FLOW_FIXTURE_ACK;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;

    assert.equal(normalizeMetaRuntimeValue("replace_with_facebook_app_id"), null);
    assert.equal(normalizeMetaRuntimeValue(" replace_with_meta_app_secret "), null);
    assert.equal(isUsableMetaAppId("replace_with_facebook_app_id"), false);
    assert.equal(isUsableMetaAppId("123456789012345"), true);
    assert.equal(isUsableMetaAppSecret("replace_with_meta_app_secret"), false);
    assert.equal(isUsableMetaAppSecret("0123456789abcdef0123456789abcdef"), true);
    assert.equal(
      normalizeMetaCallbackUrl(
        "https://your-domain.example/api/integrations/facebook/callback",
        "/api/integrations/facebook/callback",
      ),
      null,
    );
    assert.equal(
      normalizeMetaCallbackUrl(
        "https://fanmind.ch/api/integrations/facebook/callback",
        "/api/integrations/facebook/callback",
      ),
      "https://fanmind.ch/api/integrations/facebook/callback",
    );
    assert.equal(
      normalizeMetaCallbackUrl(
        "https://other.fanmind.ch/api/integrations/facebook/callback",
        "/api/integrations/facebook/callback",
      ),
      null,
    );
    assert.equal(
      normalizeMetaCallbackUrl(
        "https://fanmind.ch/api/integrations/instagram/callback",
        "/api/integrations/facebook/callback",
      ),
      null,
    );

    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.FANMIND_APP_URL;
    assert.equal(
      normalizeMetaCallbackUrl(
        "https://fanmind.ch/api/integrations/facebook/callback",
        "/api/integrations/facebook/callback",
      ),
      null,
    );
    for (const host of ["fanmind.example", "fanmind.test", "fanmind.invalid"]) {
      assert.equal(
        normalizeMetaCallbackUrl(
          `https://${host}/api/integrations/facebook/callback`,
          "/api/integrations/facebook/callback",
        ),
        null,
      );
    }
    assert.equal(
      normalizeMetaCallbackUrl(
        "http://localhost:3100/api/integrations/facebook/callback",
        "/api/integrations/facebook/callback",
      ),
      null,
    );

    process.env.FANMIND_CORE_FLOW_FIXTURE_ACK =
      "fanmind-local-synthetic-core-flow";
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3100";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
    assert.equal(
      normalizeMetaCallbackUrl(
        "http://localhost:3100/api/integrations/facebook/callback",
        "/api/integrations/facebook/callback",
      ),
      "http://localhost:3100/api/integrations/facebook/callback",
    );
  } finally {
    if (previous.ack === undefined) delete process.env.FANMIND_CORE_FLOW_FIXTURE_ACK;
    else process.env.FANMIND_CORE_FLOW_FIXTURE_ACK = previous.ack;
    if (previous.app === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = previous.app;
    if (previous.fanmindApp === undefined) delete process.env.FANMIND_APP_URL;
    else process.env.FANMIND_APP_URL = previous.fanmindApp;
    if (previous.supabase === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previous.supabase;
  }
});

test("Meta channel UI fails closed on incomplete config and exposes real Facebook sync controls", async () => {
  const [facebook, instagram, channels, page, syncActions, facebookActions, startRoute, callbackRoute, server, runtimePolicy] = await Promise.all([
    source("src/lib/facebookIntegration.ts"),
    source("src/lib/instagramIntegration.ts"),
    source("src/app/channels/ChannelsGrid.tsx"),
    source("src/app/channels/page.tsx"),
    source("src/app/channels/metaSyncActions.ts"),
    source("src/app/channels/facebookWebhookActions.ts"),
    source("src/app/api/integrations/facebook/start/route.ts"),
    source("src/app/api/integrations/facebook/callback/route.ts"),
    source("src/lib/supabase/server.ts"),
    source("src/lib/metaRuntimeConfigPolicy.mjs"),
  ]);

  assert.match(facebook, /requireFacebookAppId/u);
  assert.match(facebook, /requireFacebookRedirectUri/u);
  assert.match(facebook, /getFacebookRuntimeConfigurationStatus/u);
  assert.match(facebook, /resolveValidatedFacebookValue/u);
  assert.match(facebook, /\["FACEBOOK_APP_ID", "META_APP_ID"\]/u);
  assert.match(facebook, /\["FACEBOOK_APP_SECRET", "META_APP_SECRET"\]/u);
  assert.match(facebook, /resolveFacebookRedirectUri/u);
  assert.match(facebook, /isFacebookOAuthRuntimeReady/u);
  assert.match(
    startRoute,
    /if \(!isFacebookOAuthRuntimeReady\(\)\)[\s\S]*facebook_error=config/u,
  );
  assert.match(
    callbackRoute,
    /getFacebookRuntimeConfigurationStatus\(\)\.oauthCallbackUrl/u,
  );
  assert.doesNotMatch(
    callbackRoute,
    /FACEBOOK_REDIRECT_URI \?\? process\.env\.META_REDIRECT_URI/u,
  );
  assert.match(
    server,
    /platform === "facebook"[\s\S]*new Set\(input\.scopes \?\? \[\]\)/u,
  );
  assert.match(instagram, /normalizeMetaCallbackUrl/u);
  assert.match(page, /redirectUriConfigured/u);
  assert.match(page, /tokenEncryptionConfigured/u);
  assert.match(
    channels,
    /facebookLiveSetupStatus\.redirectUriConfigured[\s\S]*facebookLiveSetupStatus\.tokenEncryptionConfigured/u,
  );
  assert.match(
    channels,
    /facebookError === "config"[\s\S]*Facebook-Serverkonfiguration ist noch nicht vollständig/u,
  );
  assert.match(channels, /<FacebookCommentSyncForm/u);
  const commentForm = await source("src/app/channels/FacebookCommentSyncForm.tsx");
  assert.match(commentForm, /Facebook-Kommentare jetzt synchronisieren/u);
  assert.match(channels, /facebookCommentsAuthorized/u);
  assert.match(syncActions, /fetchFacebookCommentsNow/u);
  assert.match(
    facebookActions,
    /hasFacebookCommentFeedScopes\(tokenScopes\)[\s\S]*keine gültige Kommentar-Berechtigung/u,
  );
  assert.match(
    facebookActions,
    /!content \|\| \(senderId && senderId === connection\.page_id\)/u,
  );
  assert.match(
    facebookActions,
    /externalThreadId = `\$\{comment\.postId\}:\$\{senderId \?\? comment\.id\}`/u,
  );
  assert.match(facebookActions, /receivedAt: comment\.created_time \?\? null/u);
  assert.match(facebookActions, /direction: "inbound"/u);
  assert.match(
    facebook,
    /post\.comments\?\.paging\?\.next[\s\S]*fetchGraphCollection/u,
  );
  assert.match(
    facebook,
    /validatedNext && items\.length >= maxItems[\s\S]*Paginierungslimit/u,
  );
  assert.match(
    facebook,
    /fetchGraphCollection<FacebookPagePostWithInlineComments>\([\s\S]*feedUrl[\s\S]*25,[\s\S]*true/u,
  );
  assert.match(
    facebook,
    /fetchGraphCollection<FacebookPagePost>\([\s\S]*postsUrl[\s\S]*25,[\s\S]*true/u,
  );
  assert.match(
    facebook,
    /if \(stopAtLimit\) return items/u,
  );
  assert.match(
    facebookActions,
    /normalizeFacebookCommentAttachments\(comment\)[\s\S]*buildAttachmentFallbackText\(attachments, "inbound"\)/u,
  );
  assert.match(facebookActions, /attachments,[\s\S]*messageKind:/u);
  assert.match(
    facebookActions,
    /facebookCommentSyncInFlight\.get\(connection\.id\)[\s\S]*facebookCommentSyncInFlight\.set\(connection\.id, sync\)/u,
  );
  assert.match(
    facebookActions,
    /orderedComments = \[\.\.\.comments\]\.sort\(compareFacebookCommentsByTime\)/u,
  );
  assert.match(
    facebookActions,
    /leftValid !== rightValid\) return leftValid \? -1 : 1/u,
  );
  assert.match(
    facebookActions,
    /FACEBOOK_COMMENT_SYNC_MAX_PERSISTED_PER_RUN = 100/u,
  );
  assert.match(
    facebookActions,
    /FACEBOOK_COMMENT_SYNC_EXECUTION_BUDGET_MS = 8_000/u,
  );
  assert.match(
    facebookActions,
    /decodeFacebookCommentContinuation\([\s\S]*connection\.last_comment_fetch_error/u,
  );
  assert.match(
    facebookActions,
    /encodeFacebookCommentContinuation\(lastProcessedCursor\)/u,
  );
  assert.match(
    facebookActions,
    /completedHighWaterAt = normalizeFacebookCommentHighWater\([\s\S]*connection\.last_comment_fetch_at/u,
  );
  assert.match(
    facebookActions,
    /isFacebookCommentAtOrAfterHighWater\(comment, completedHighWaterAt\)/u,
  );
  assert.match(
    facebookActions,
    /highWaterAt: latestValidHighWaterAt/u,
  );
  assert.match(
    server,
    /if \(input\.highWaterAt !== undefined\)[\s\S]*last_comment_fetch_at = normalizeIsoTimestamp\(input\.highWaterAt\)/u,
  );
  assert.match(
    channels,
    /__fanmind_comment_cursor_v1__:[\s\S]*weitere Kommentare warten auf Fortsetzung/u,
  );
  // The customer dialog shows one last fetch and the comment approval, not the comment high-water mark.
  assert.doesNotMatch(channels, /Kommentare verarbeitet bis:/u);
  assert.match(
    facebookActions,
    /left\.createdTime \? Date\.parse\(left\.createdTime\)[\s\S]*right\.createdTime \? Date\.parse\(right\.createdTime\)/u,
  );
  assert.match(runtimePolicy, /url\.origin !== appOrigin/u);
  assert.match(channels, /!isMetaPilotChannel\(activeChannel\.key\) \? \(/u);
});

test("Meta connections use the supported stable Graph API and owner/admin control", () => {
  assert.equal(META_GRAPH_API_VERSION, "v25.0");
  assert.equal(canManageMetaConnections("owner"), true);
  assert.equal(canManageMetaConnections("admin"), true);
  assert.equal(canManageMetaConnections("member"), false);
  assert.equal(canManageMetaConnections(null), false);
});

test("Facebook and Instagram capabilities request only bounded scopes", () => {
  assert.deepEqual([...META_CONNECTION_CAPABILITIES.facebook.comments], [
    "pages_show_list",
    "pages_read_engagement",
    "pages_manage_metadata",
    "pages_read_user_content",
  ]);
  assert.deepEqual([...META_CONNECTION_CAPABILITIES.facebook.insights], [
    "pages_show_list",
    "pages_read_engagement",
    "read_insights",
  ]);
  assert.deepEqual([...META_CONNECTION_CAPABILITIES.instagram.messages], [
    "instagram_business_basic",
    "instagram_business_manage_messages",
  ]);
  assert.deepEqual([...META_CONNECTION_CAPABILITIES.instagram.insights], [
    "instagram_business_basic",
    "instagram_business_manage_insights",
  ]);
});

test("one external account cannot silently bind to another workspace", () => {
  assert.deepEqual(
    evaluateExternalAccountBinding({
      platform: "facebook",
      externalAccountId: "page-123",
      workspaceId: "workspace-a",
      userId: "user-a",
      role: "owner",
      existingActiveWorkspaceId: "workspace-b",
    }),
    {
      allowed: false,
      reason: "resource_already_bound",
      resourceKey: "facebook:page-123",
    },
  );
  assert.equal(
    evaluateExternalAccountBinding({
      platform: "instagram",
      externalAccountId: "ig-123",
      workspaceId: "workspace-a",
      userId: "user-a",
      role: "admin",
      existingActiveWorkspaceId: "workspace-a",
    }).allowed,
    true,
  );
});

test("analysis activation fails closed until all legal controls are confirmed", () => {
  assert.deepEqual(
    evaluateAnalysisActivation({
      role: "owner",
      legalBasisStatus: "confirmed",
      transparencyStatus: "unconfirmed",
      dataProcessingAgreementStatus: "confirmed",
      retentionStatus: "confirmed",
      dataSubjectRightsStatus: "confirmed",
    }),
    { allowed: false, blockers: ["transparency_unconfirmed"] },
  );
  assert.equal(
    evaluateAnalysisActivation({
      role: "admin",
      legalBasisStatus: "confirmed",
      transparencyStatus: "confirmed",
      dataProcessingAgreementStatus: "confirmed",
      retentionStatus: "confirmed",
      dataSubjectRightsStatus: "confirmed",
    }).allowed,
    true,
  );
});

test("sensitive fan traits remain prohibited analysis targets", () => {
  assert.ok(PROHIBITED_SENSITIVE_INFERENCES.includes("health_data"));
  assert.ok(PROHIBITED_SENSITIVE_INFERENCES.includes("political_opinions"));
  assert.ok(PROHIBITED_SENSITIVE_INFERENCES.includes("sexual_orientation"));
  assert.ok(PROHIBITED_SENSITIVE_INFERENCES.includes("psychological_diagnosis"));
});

test("Meta provider failures retain bounded diagnostics without message content", async () => {
  assert.deepEqual(
    sanitizeMetaProviderError({
      code: 190,
      type: "OAuthException",
      message: "token and account details must never cross the boundary",
    }),
    { code: 190, type: "OAuthException" },
  );
  assert.deepEqual(
    sanitizeMetaProviderError({
      code: -1,
      type: "invalid type with spaces",
      message: "private provider response",
    }),
    { code: null, type: null },
  );

  const [facebook, instagram, facebookActions, instagramActions] =
    await Promise.all([
      source("src/lib/facebookIntegration.ts"),
      source("src/lib/instagramIntegration.ts"),
      source("src/app/channels/facebookWebhookActions.ts"),
      source("src/app/channels/instagramWebhookActions.ts"),
    ]);
  assert.doesNotMatch(facebook, /errorMessage:/u);
  assert.doesNotMatch(
    facebook,
    /metaError\?:\s*\{[^}]*message|message:\s*error\?\.message/u,
  );
  assert.doesNotMatch(
    instagram,
    /message:\s*payload\?\.(?:error\?\.message|error_message)/u,
  );
  assert.doesNotMatch(
    facebookActions,
    /(?:fetchError|syncErrorValue) instanceof Error[\s\S]{0,80}\.message/u,
  );
  assert.doesNotMatch(
    instagramActions,
    /error instanceof Error[\s\S]{0,80}error\.message/u,
  );
});

test("OAuth flow requires an explicit server-validated Facebook page selection", async () => {
  const [callback, flow, selectionRoute, selectionPage] = await Promise.all([
    source("src/app/api/integrations/facebook/callback/route.ts"),
    source("src/lib/facebookConnectionFlow.ts"),
    source("src/app/api/integrations/facebook/select/route.ts"),
    source("src/app/channels/facebook/select/page.tsx"),
  ]);

  assert.match(callback, /createPendingFacebookPageSelection/u);
  assert.match(callback, /httpOnly:\s*true/u);
  assert.match(callback, /sameSite:\s*"lax"/u);
  assert.match(callback, /FACEBOOK_PAGE_SELECTION_MAX_AGE_SECONDS/u);
  assert.match(callback, /areDemoConnectionsDisabled/u);
  assert.match(
    flow,
    /if \(!input\.selectedPageId\)[\s\S]*page_selection_required/u,
  );
  assert.match(
    flow,
    /pages\.find\(\(candidate\) => candidate\.id === input\.selectedPageId\)/u,
  );
  assert.match(selectionRoute, /isTrustedFanMindMutationRequest/u);
  assert.match(
    selectionRoute,
    /pending\.userId !== data\.user\.id[\s\S]*pending\.workspaceId !== workspace\.id/u,
  );
  assert.match(selectionRoute, /selectedPageId/u);
  assert.match(selectionPage, /name="page_id"/u);
  assert.match(selectionPage, /requireActiveAuthorizedWorkspace\(\)/u);
  assert.ok(
    selectionPage.indexOf("requireActiveAuthorizedWorkspace()") <
      selectionPage.indexOf("fetchFacebookPages(pending.userAccessToken)"),
  );
  assert.doesNotMatch(
    selectionPage,
    /name="userAccessToken"|value=\{pending\.userAccessToken\}/u,
  );
});

test("pending Facebook page selection expires and accepts only bounded identifiers", () => {
  const now = 2_000_000_000;
  const valid = {
    version: 1,
    workspaceId: "workspace_123",
    userId: "user_123456",
    userAccessToken: "token_12345678901234567890",
    connectionType: "facebook_messages",
    issuedAt: now - 30,
  };
  assert.deepEqual(normalizeFacebookPageSelectionPayload(valid, now), valid);
  assert.equal(
    normalizeFacebookPageSelectionPayload(
      {
        ...valid,
        issuedAt: now - FACEBOOK_PAGE_SELECTION_MAX_AGE_SECONDS - 1,
      },
      now,
    ),
    null,
  );
  assert.equal(
    normalizeFacebookPageSelectionPayload(
      { ...valid, connectionType: "facebook_everything" },
      now,
    ),
    null,
  );
  assert.equal(normalizeFacebookPageSelectionId(" page:123 "), "page:123");
  assert.equal(normalizeFacebookPageSelectionId("../page"), null);
});

test("Instagram Business Login is workspace-bound and subscribes only authorized incremental channels", async () => {
  const [integration, pagingPolicy, start, callback, disconnect, channels, webhook] =
    await Promise.all([
      source("src/lib/instagramIntegration.ts"),
      source("src/lib/instagramGraphPagingPolicy.mjs"),
      source("src/app/api/integrations/instagram/start/route.ts"),
      source("src/app/api/integrations/instagram/callback/route.ts"),
      source("src/app/api/integrations/instagram/disconnect/route.ts"),
      source("src/app/channels/ChannelsGrid.tsx"),
      source("src/app/api/webhooks/meta/route.ts"),
    ]);

  const authorizeUrl = integration.match(/new URL\("([^"]+\/oauth\/authorize)"\)/u);
  assert.equal(authorizeUrl?.[1], "https://www.instagram.com/oauth/authorize");
  assert.match(integration, /enable_fb_login", "0"/u);
  assert.match(integration, /force_authentication", "1"/u);
  assert.match(integration, /https:\/\/api\.instagram\.com\/oauth\/access_token/u);
  assert.match(integration, /grant_type", "ig_exchange_token"/u);
  assert.match(integration, /unified \? encodeURIComponent\(token.userId\) : "me"/u);
  assert.match(
    integration,
    /\$\{instagramGraphVersion\(\)\}\/\$\{encodeURIComponent\(profileId\)\}\/conversations/u,
  );
  assert.match(integration, /platform", "instagram"/u);
  assert.match(
    integration,
    /messages\.limit\(\$\{pageLimit\}\)\{id,created_time,from,to,message\}/u,
  );
  assert.match(integration, /Authorization: `Bearer \$\{accessToken\}`/u);
  assert.match(pagingPolicy, /url\.host !== "graph\.instagram\.com"/u);
  assert.match(pagingPolicy, /url\.host !== "graph\.facebook\.com"/u);
  assert.match(start, /requireActiveAuthorizedWorkspace\(\)/u);
  assert.match(start, /workspaceId: workspace\.id/u);
  assert.match(start, /userId: data\.user\.id/u);
  assert.match(start, /canManageMetaConnections/u);
  assert.match(callback, /state\.userId !== data\.user\.id/u);
  assert.match(callback, /requireActiveAuthorizedWorkspace\(\)/u);
  assert.match(callback, /workspace\.id !== state\.workspaceId/u);
  assert.match(callback, /areDemoConnectionsDisabled/u);
  assert.match(callback, /encryptToken\(instagramStoredToken\(token\)\)/u);
  assert.match(callback, /webhookSubscribed:\s*false/u);
  assert.match(callback, /subscribeInstagramAccount/u);
  assert.match(callback, /updateInstagramWebhookSubscribed/u);
  assert.match(disconnect, /isTrustedFanMindMutationRequest/u);
  assert.doesNotMatch(channels, /Inkrementeller Webhook/u);
  assert.match(channels, /Instagram-DMs jetzt synchronisieren/u);
  assert.doesNotMatch(channels, /KI-Kontext je Stufe/u);
  assert.match(channels, /Persönliche fremde Posts/u);
  assert.match(webhook, /process\.env\.INSTAGRAM_APP_SECRET/u);
});

test("tokens are server-only and active account bindings are globally unique", async () => {
  const [server, migration] = await Promise.all([
    source("src/lib/supabase/server.ts"),
    source(
      "supabase/migrations/20260803120000_meta_content_intelligence_foundation.sql",
    ),
  ]);
  const publicColumns = server.match(
    /const SOCIAL_CONNECTION_PUBLIC_COLUMNS =\n\s*"([^"]+)";/u,
  );
  assert.ok(publicColumns);
  assert.doesNotMatch(publicColumns[1], /page_access_token_encrypted/u);
  assert.match(
    server,
    /SOCIAL_CONNECTION_SECRET_COLUMNS[\s\S]*page_access_token_encrypted/u,
  );
  assert.match(
    server,
    /upsertFacebookSocialConnection[\s\S]*getServiceAccessToken\(\)/u,
  );
  assert.match(
    server,
    /upsertFacebookSocialConnection[\s\S]*activeWorkspaceConnections[\s\S]*connection\.page_id !== input\.pageId/u,
  );
  assert.match(
    server,
    /activeExternalBindings[\s\S]*connection\.workspace_id !== input\.workspaceId/u,
  );
  assert.match(
    migration,
    /social_connections_active_external_account_unique_idx[\s\S]*platform, external_account_id[\s\S]*status = 'connected'/u,
  );
  assert.match(
    migration,
    /drop policy if exists social_connections_insert_workspace_member/u,
  );
  assert.match(
    migration,
    /revoke all on table public\.social_connections from anon, authenticated/u,
  );
  const socialGrant = migration.match(
    /grant select \(([\s\S]*?)\) on public\.social_connections to authenticated;/u,
  );
  assert.ok(socialGrant);
  assert.doesNotMatch(socialGrant[1], /page_access_token_encrypted/u);
});

test("database settings cache owned content while AI context is capped separately", async () => {
  const [migration, incrementalMigration] = await Promise.all([
    source(
      "supabase/migrations/20260803120000_meta_content_intelligence_foundation.sql",
    ),
    source(
      "supabase/migrations/20260803210000_preserve_incremental_conversation_history.sql",
    ),
  ]);
  assert.match(
    migration,
    /fan_analysis_enabled boolean not null default false/u,
  );
  assert.match(
    migration,
    /content_insights_enabled boolean not null default false/u,
  );
  assert.match(
    incrementalMigration,
    /meta_sync_mode text not null default 'incremental_cache'[\s\S]*meta_sync_mode = 'incremental_cache'/u,
  );
  assert.doesNotMatch(migration, /message_history_limit_per_thread/u);
  assert.match(
    migration,
    /legal_basis_status = 'confirmed'[\s\S]*transparency_status = 'confirmed'[\s\S]*data_processing_agreement_status = 'confirmed'[\s\S]*retention_status = 'confirmed'[\s\S]*data_subject_rights_status = 'confirmed'/u,
  );
  assert.match(
    incrementalMigration,
    /personal_content_retention_days integer not null default 0[\s\S]*personal_content_retention_days = 0/u,
  );
  assert.match(migration, /create table if not exists public\.content_metric_snapshots/u);
  assert.match(migration, /create table if not exists public\.communication_analysis_reports/u);
  assert.match(
    incrementalMigration,
    /communication_analysis_reports_source_message_count_check[\s\S]*source_message_count between 0 and 150/u,
  );
  assert.match(
    migration,
    /source_scope text not null default 'confirmed_manual_outbound'/u,
  );
  assert.match(
    migration,
    /workspace_voice_profiles_confirmed_manual_source_check/u,
  );
  assert.match(
    migration,
    /insert into public\.workspace_analysis_settings \(workspace_id\)[\s\S]*select id from public\.workspaces/u,
  );
  assert.match(migration, /workspaces_create_analysis_settings/u);
  assert.match(
    migration,
    /revoke all on table public\.fan_analysis_reports from anon, authenticated/u,
  );
  assert.match(
    migration,
    /revoke all on table public\.contact_ai_profiles from anon, authenticated/u,
  );
  assert.match(
    migration,
    /revoke all on table public\.workspace_voice_profiles from anon, authenticated/u,
  );
});

test("owned content and authorized chats are cached while personal profiles remain transient", () => {
  assert.equal(META_SYNC_MODE, "incremental_cache");
  assert.equal(META_INITIAL_CHAT_BACKFILL_LIMIT, 150);
  assert.equal(META_INCREMENTAL_CHAT_FETCH_LIMIT, 50);
  assert.equal(META_PERSONAL_CONTENT_RETENTION_DAYS, 0);
  assert.deepEqual(
    evaluateMetaDataUse({
      dataClass: "authorized_chat_message",
      persist: true,
      workspaceBound: false,
      authorizedConnection: true,
    }),
    { allowed: false, reason: "authorized_workspace_connection_required" },
  );
  assert.deepEqual(
    evaluateMetaDataUse({
      dataClass: "owned_account_post_metrics",
      persist: true,
      workspaceBound: true,
      authorizedConnection: true,
    }),
    { allowed: true, reason: "incremental_cache_allowed" },
  );
  assert.deepEqual(
    evaluateMetaDataUse({
      dataClass: "third_party_personal_post",
      userRequested: true,
      persist: false,
    }),
    { allowed: true, reason: "transient_use_only" },
  );
  assert.deepEqual(
    evaluateMetaDataUse({
      dataClass: "third_party_profile_data",
      userRequested: true,
      persist: true,
    }),
    { allowed: false, reason: "personal_meta_persistence_forbidden" },
  );
  assert.equal(
    evaluateMetaDataUse({
      dataClass: "minimal_fan_profile",
      persist: true,
    }).allowed,
    true,
  );
});

test("minimal fan profiles retain no raw source content", () => {
  const profile = buildMinimalFanProfile({
    language: "de",
    communicationTone: "freundlich",
    explicitTopics: ["Training", "Training"],
    sourceMessageCount: 9,
    confidenceScore: 68,
    rawMessages: ["should never survive"],
    sourceFromAt: "2026-08-01T00:00:00.000Z",
    sourceToAt: "2026-08-03T00:00:00.000Z",
  });
  assert.equal(profile.language, "de");
  assert.deepEqual(profile.explicit_topics, ["Training"]);
  assert.equal(profile.source_message_count, 9);
  assert.equal(profile.raw_source_retained, false);
  assert.equal("rawMessages" in profile, false);
});

test("profiles are server-owned while authorized webhooks preserve chats without auto-analysis", async () => {
  const [server, analysisAction, webhook, syncAction, instagramSyncAction, oldRetention, newRetention] = await Promise.all([
    source("src/lib/supabase/server.ts"),
    source("src/app/fans/[id]/analysisActions.ts"),
    source("src/lib/metaWebhook.ts"),
    source("src/app/channels/facebookWebhookActions.ts"),
    source("src/app/channels/instagramWebhookActions.ts"),
    source("supabase/migrations/20260614120000_conversation_message_retention.sql"),
    source("supabase/migrations/20260803210000_preserve_incremental_conversation_history.sql"),
  ]);
  assert.doesNotMatch(server, /updateContactProfileFromInboundMessage/u);
  assert.match(webhook, /"authorized_chat_message"/u);
  assert.match(
    webhook,
    /evaluateMetaDataUse\(\{[\s\S]*persist:\s*true[\s\S]*workspaceBound:\s*true[\s\S]*authorizedConnection:\s*true/u,
  );
  assert.match(webhook, /createMetaWebhookConversationMessage/u);
  assert.doesNotMatch(webhook, /ignored_on_demand_mode/u);
  assert.match(syncAction, /connection\.last_messenger_sync_at/u);
  assert.match(syncAction, /META_INITIAL_CHAT_BACKFILL_LIMIT/u);
  assert.match(syncAction, /META_INCREMENTAL_CHAT_FETCH_LIMIT/u);
  assert.match(instagramSyncAction, /fetchInstagramConversationPage/u);
  assert.match(instagramSyncAction, /fetchInstagramConversationMessages/u);
  assert.match(instagramSyncAction, /META_INITIAL_CHAT_BACKFILL_LIMIT/u);
  assert.match(instagramSyncAction, /META_INCREMENTAL_CHAT_FETCH_LIMIT/u);
  assert.match(instagramSyncAction, /sourcePlatform:\s*"instagram"/u);
  assert.match(instagramSyncAction, /sourceType:\s*"instagram_messages"/u);
  assert.match(instagramSyncAction, /updateInstagramMessengerSyncStatus/u);
  assert.match(webhook, /enqueueMetaConversationCatchup/u);
  assert.doesNotMatch(webhook, /syncInstagramMessengerConversationForContact/u);
  assert.doesNotMatch(webhook, /syncFacebookMessengerConversationForContact/u);
  assert.match(oldRetention, /ranked\.rn > 50/u);
  assert.match(newRetention, /drop trigger if exists conversation_messages_trim_to_latest_50/u);
  assert.match(newRetention, /drop function if exists public\.trim_conversation_messages_to_latest_50/u);
  assert.match(
    server,
    /updateWorkspaceVoiceProfileFromManualOutbound[\s\S]*getWorkspaceAnalysisCapabilityStatus[\s\S]*"user_voice_analysis"/u,
  );
  assert.match(
    analysisAction,
    /getWorkspaceAnalysisCapabilityStatus\([\s\S]*"fan_analysis"[\s\S]*if \(!analysisCapability\.enabled\)/u,
  );
  assert.match(
    analysisAction,
    /channel:\s*message\.source_platform\s*\?\?\s*"manual"/u,
  );
  assert.doesNotMatch(
    analysisAction,
    /message\.source_platform\s*===\s*"facebook"/u,
  );
  assert.match(
    server,
    /upsertFanAnalysisReport[\s\S]*getServiceAccessToken\(\)/u,
  );
  assert.match(
    server,
    /upsertContactAiProfile[\s\S]*getServiceAccessToken\(\)/u,
  );
  assert.match(
    server,
    /upsertWorkspaceVoiceProfile[\s\S]*getServiceAccessToken\(\)/u,
  );
});


test("Meta reader docs distinguish base migration state from observed continuation and queue objects", async () => {
  const [readme, sourceOfTruth, currentSchema, metaContent, socialIntake] = await Promise.all([
    source("README.md"),
    source("docs/SOURCE_OF_TRUTH.md"),
    source("docs/database/fanmind_current_schema.md"),
    source("docs/integrations/META_CONTENT_INTELLIGENCE.md"),
    source("docs/social-intake-standard.md"),
  ]);

  assert.match(
    sourceOfTruth,
    /Meta-Content-Staging:[\s\S]{0,600}auf dem getrennten Supabase-Staging\s+angewendet/u,
  );
  assert.match(
    metaContent,
    /beide Meta-Content-Migrationen im getrennten Supabase-Staging angewendet und read-only nachgeprüft/u,
  );
  assert.doesNotMatch(
    metaContent,
    /Migration noch nicht angewendet|noch nicht ausgeführt/u,
  );
  assert.match(readme, /Ledger-Zeitstempel der ledger-geführten Fortsetzung/u);
  assert.match(readme, /kontrollierte Queue absichtlich ledgerfrei/u);
  assert.match(sourceOfTruth, /Migration-Ledger-Zeitstempel[\s\S]{0,100}nicht separat nachgewiesen/u);
  assert.match(sourceOfTruth, /Queue[\s\S]{0,500}absichtlich[\s\S]{0,80}nicht im Supabase-Migrationsledger/u);
  assert.match(currentSchema, /kontrollierter Schritt[\s\S]{0,100}absichtlich keinen Eintrag im[\s\S]{0,40}Supabase-Migrationsledger/u);
  assert.match(metaContent, /Fortsetzungsobjekte[\s\S]{0,180}Migration-Ledger-Zeitstempel nicht separat bewiesen/u);
  assert.match(metaContent, /Catch-up-Queue[\s\S]{0,220}absichtlich ohne Supabase-Migrationsledger-Eintrag/u);
  assert.doesNotMatch(
    metaContent,
    /Fortsetzungsschema im isolierten Staging angewendet|Queue-Schema\/Indizes\/server-only Funktionen im isolierten Staging angewendet/u,
  );
  assert.match(
    socialIntake,
    /`facebook_messages`: implementiert\/Beta/u,
  );
  assert.match(
    socialIntake,
    /Kein Social-Kanal ist allgemein live/u,
  );
  assert.doesNotMatch(
    socialIntake,
    /`facebook_messages`: live/u,
  );
});

// Protected Staging runtime setup: no provider secret or database mutation in these tests.
const metaRuntime = await import('../scripts/operations/staging-meta-runtime.mjs');
const syntheticMetaInput = { appId: '123456789012345', appSecret: 'a'.repeat(32), webhookToken: 'b'.repeat(64) };
const syntheticMetaKey = 'c'.repeat(64);
test('Meta rebind requires its dedicated protected secret without falling back to the original app', () => {
  const control = { META_SETUP_APP_SECRET: 'a'.repeat(32), META_REBIND_APP_SECRET: 'd'.repeat(32) };
  assert.equal(metaRuntime.metaSetupInput('configure', control).appSecret, control.META_SETUP_APP_SECRET);
  assert.equal(metaRuntime.metaSetupInput('rebind', control).appSecret, control.META_REBIND_APP_SECRET);
  assert.equal(metaRuntime.metaSetupInput('rebind', { META_SETUP_APP_SECRET: control.META_SETUP_APP_SECRET }).appSecret, undefined);
  assert.equal(metaRuntime.metaSetupInput('configure', { ...control, META_SETUP_APP_ID: '1547928503809961' }).appSecret, control.META_REBIND_APP_SECRET);
  assert.equal(metaRuntime.metaSetupInput('configure', { META_SETUP_APP_ID: '1547928503809961', META_SETUP_APP_SECRET: control.META_SETUP_APP_SECRET }).appSecret, undefined);
});
test('isolated app subscription verifies a fixed Staging callback and exactly messages/feed without exporting credentials', async () => {
  const values = { FACEBOOK_APP_ID: '1547928503809961', FACEBOOK_APP_SECRET: 'a'.repeat(32), FACEBOOK_WEBHOOK_VERIFY_TOKEN: 'b'.repeat(64) };
  const page = { object: 'page', callback_url: 'https://staging.fanmind.ch/api/webhooks/meta', active: true, fields: [{name:'messages'},{name:'feed'}] };
  const calls = [];
  const response = value => new Response(JSON.stringify(value), {headers:{'Content-Type':'application/json'}});
  const request = async (url, options) => {
    calls.push({url, options});
    return response(calls.length === 1 ? {data:[]} : options.method === 'POST' ? {success:true} : {data:[page]});
  };
  await metaRuntime.subscribeStagingMetaWebhook(values, values.FACEBOOK_APP_ID, request);
  assert.equal(calls.length, 3);
  for (const call of calls) {
    assert.equal(call.url, 'https://graph.facebook.com/v25.0/1547928503809961/subscriptions');
    assert.equal(call.options.redirect, 'error');
    assert.equal(new URL(call.url).search, '');
    assert.equal(call.options.headers.Authorization, `Bearer ${values.FACEBOOK_APP_ID}|${values.FACEBOOK_APP_SECRET}`);
  }
  assert.deepEqual(Object.fromEntries(calls[1].options.body), {object:'page',callback_url:page.callback_url,verify_token:values.FACEBOOK_WEBHOOK_VERIFY_TOKEN,fields:'messages,feed'});
  let reads = 0;
  await metaRuntime.subscribeStagingMetaWebhook(values, values.FACEBOOK_APP_ID, async () => { reads++; return response({data:[page]}); });
  assert.equal(reads, 1);
  for (const id of ['2214477125984114','1637976007865045','99999']) {
    await assert.rejects(metaRuntime.subscribeStagingMetaWebhook({...values,FACEBOOK_APP_ID:id}, id, async () => {throw Error('must not call provider');}), /subscription_identity_invalid/);
  }
  for (const row of [{...page,callback_url:'https://fanmind.ch/api/webhooks/meta'}, {...page,object:'instagram'}, {...page,fields:[{name:'feed'},{name:'likes'}]}]) {
    let attempts = 0;
    await assert.rejects(metaRuntime.subscribeStagingMetaWebhook(values, values.FACEBOOK_APP_ID, async () => {attempts++; return response({data:[row]});}), /subscription_conflict/);
    assert.equal(attempts, 1);
  }
  for (const data of [{}, {data:[page,page]}, {data:[],paging:{next:'https://example.invalid'}}])
    await assert.rejects(metaRuntime.subscribeStagingMetaWebhook(values, values.FACEBOOK_APP_ID, async () => response(data)), /subscription_inventory_invalid/);
  for (const failure of ['denied','unconfirmed','readback','oversize']) {
    let attempt = 0;
    await assert.rejects(metaRuntime.subscribeStagingMetaWebhook(values, values.FACEBOOK_APP_ID, async () => {
      attempt++;
      if (attempt === 1) return response({data:[]});
      if (failure === 'denied') return new Response('{}', {status:403});
      if (failure === 'oversize') return new Response('x'.repeat(65537));
      return response(attempt === 2 ? {success:failure !== 'unconfirmed'} : {data:[]});
    }), /target_read_failed|subscription_write_unconfirmed|subscription_readback_failed/);
  }
});
test('Meta runtime preserves existing encryption and changes only its explicit configuration fields', () => {
  const before = `UNCHANGED_SECRET="synthetic-preserved"\nFANMIND_SUPPORT_CENTRE_ENABLED=true\nFANMIND_TOKEN_ENCRYPTION_KEY="${syntheticMetaKey}"\n`;
  const after = metaRuntime.renderMetaConfiguration(before, [], syntheticMetaInput, {
    tokensPresent: true, generateKey() { throw Error('must not rotate'); },
  });
  assert.ok(after.includes('UNCHANGED_SECRET="synthetic-preserved"'));
  assert.ok(after.includes('FANMIND_SUPPORT_CENTRE_ENABLED=true'));
  assert.ok(after.includes(`FANMIND_TOKEN_ENCRYPTION_KEY="${syntheticMetaKey}"`));
  assert.deepEqual(metaRuntime.metaReadiness(Object.fromEntries(after.trim().split('\n').map(line => {
    const split = line.indexOf('='); const raw = line.slice(split + 1);
    return [line.slice(0, split), raw.startsWith('"') ? JSON.parse(raw) : raw];
  }))), { appId: true, appSecret: true, callback: true, encryption: true, webhook: true });
});
test('Meta key creation requires proven absence of encrypted tokens; missing evidence fails closed', () => {
  for (const tokensPresent of [true, undefined]) {
    assert.throws(() => metaRuntime.renderMetaConfiguration('SAFE=true\n', [], syntheticMetaInput, { tokensPresent }), /existing_tokens_require_key_recovery/u);
  }
  const after = metaRuntime.renderMetaConfiguration('SAFE=true\n', [], syntheticMetaInput, { tokensPresent: false, generateKey: () => syntheticMetaKey });
  assert.ok(after.includes(syntheticMetaKey));
  assert.throws(() => metaRuntime.renderMetaConfiguration('SAFE=true\n', [], syntheticMetaInput, { tokensPresent: false, generateKey: () => 'bad' }), /generated_key_invalid/u);
});
test('Meta runtime rejects foreign target, stale source and mismatched confirmation', () => {
  const sha = 'e'.repeat(40);
  const values = { FANMIND_RUNTIME_ENVIRONMENT: 'staging', NEXT_PUBLIC_APP_URL: 'https://staging.fanmind.ch',
    NEXT_PUBLIC_SUPABASE_URL: 'https://vshyhvgcmrlagvfnvomc.supabase.co', FANMIND_TARGET_SUPABASE_PROJECT_REF: 'vshyhvgcmrlagvfnvomc',
    FANMIND_PRODUCTION_SUPABASE_PROJECT_REF: 'drqkpdvtbbrrdwmtrodz', FANMIND_RELEASE_COMMIT: sha };
  const control = { GITHUB_REPOSITORY: 'FanMind/FanMind', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main', GITHUB_SHA: sha, REVIEWED_COMMIT: sha, CONFIRMATION: 'staging-meta-configure',
    GITHUB_RUN_ID: '123', TARGET_PROJECT: 'vshyhvgcmrlagvfnvomc', PRODUCTION_PROJECT: 'drqkpdvtbbrrdwmtrodz' };
  metaRuntime.assertMetaTarget(values, control, 'configure');
  for (const change of [{ FANMIND_RUNTIME_ENVIRONMENT: 'production' }, { NEXT_PUBLIC_APP_URL: 'https://fanmind.ch' },
    { NEXT_PUBLIC_SUPABASE_URL: 'https://drqkpdvtbbrrdwmtrodz.supabase.co' }, { FANMIND_RELEASE_COMMIT: 'f'.repeat(40) }])
    assert.throws(() => metaRuntime.assertMetaTarget({ ...values, ...change }, control, 'configure'), /target_binding/u);
  for (const change of [{ GITHUB_REPOSITORY: 'other/repo' }, { GITHUB_EVENT_NAME: 'push' }, { REVIEWED_COMMIT: 'f'.repeat(40) }, { GITHUB_REF: 'refs/heads/feature' }, { CONFIRMATION: '' }])
    assert.throws(() => metaRuntime.assertMetaTarget(values, { ...control, ...change }, 'configure'), /control_binding/u);
});
test('Meta setup denies ambiguous files, secret injection and overriding later protected files', () => {
  const existing = `FANMIND_TOKEN_ENCRYPTION_KEY="${syntheticMetaKey}"\n`;
  assert.throws(() => metaRuntime.renderMetaConfiguration(existing + `FACEBOOK_APP_ID=${syntheticMetaInput.appId}\nFACEBOOK_APP_ID=${syntheticMetaInput.appId}\n`, [], syntheticMetaInput), /ambiguous_configuration/u);
  assert.throws(() => metaRuntime.renderMetaConfiguration(existing, ['FACEBOOK_APP_ID=99999\n'], syntheticMetaInput), /existing_app_conflict/u);
  for (const appSecret of ['', 'replace_with_app_secret', 'a'.repeat(32) + '\nUNRELATED=true'])
    assert.throws(() => metaRuntime.renderMetaConfiguration(existing, [], { ...syntheticMetaInput, appSecret }), /input_invalid/u);
});
test('Meta configure blocks pending runtime drift before any restart or write', () => {
  const config = { FANMIND_TOKEN_ENCRYPTION_KEY: syntheticMetaKey, FANMIND_SUPPORT_CENTRE_ENABLED: 'true', FACEBOOK_APP_ID: syntheticMetaInput.appId };
  metaRuntime.assertMetaRuntimeConsistency(config, { ...config }, syntheticMetaInput.appId);
  for (const FANMIND_TOKEN_ENCRYPTION_KEY of ['d'.repeat(64), undefined]) {
    assert.throws(() => metaRuntime.assertMetaRuntimeConsistency(config, { ...config, FANMIND_TOKEN_ENCRYPTION_KEY }, syntheticMetaInput.appId), /encryption_key_drift/u);
  }
  assert.throws(() => metaRuntime.assertMetaRuntimeConsistency(config, { ...config, FANMIND_SUPPORT_CENTRE_ENABLED: 'false' }, syntheticMetaInput.appId), /unrelated_runtime_drift/u);
  assert.throws(() => metaRuntime.assertMetaRuntimeConsistency(config, { ...config, FACEBOOK_APP_ID: '99999' }, syntheticMetaInput.appId), /managed_configuration_drift/u);
  for (const name of ['FACEBOOK_APP_SECRET', 'FACEBOOK_REDIRECT_URI', 'FACEBOOK_WEBHOOK_VERIFY_TOKEN'])
    assert.throws(() => metaRuntime.assertMetaRuntimeConsistency(config, { ...config, [name]: 'synthetic-pending-value' }, syntheticMetaInput.appId), /managed_configuration_drift/u);
  assert.throws(() => metaRuntime.assertMetaRuntimeConsistency({ ...config, FACEBOOK_APP_ID: '99999' }, { ...config, FACEBOOK_APP_ID: '99999' }, syntheticMetaInput.appId), /existing_app_conflict/u);
  assert.throws(() => metaRuntime.renderMetaConfiguration(`FACEBOOK_APP_ID=99999\nFANMIND_TOKEN_ENCRYPTION_KEY=${syntheticMetaKey}\n`, [], syntheticMetaInput), /existing_app_conflict/u);
});

// Executable provider-response and reviewed Staging source regressions.
import "./facebook-page-discovery.cases.mjs";


test('explicit Staging Meta rebind preserves encryption, webhook verification and unrelated state', () => {
  const before = `FACEBOOK_APP_ID=2214477125984114\nFACEBOOK_APP_SECRET=${'d'.repeat(32)}\nFACEBOOK_WEBHOOK_VERIFY_TOKEN=${'e'.repeat(64)}\nFANMIND_TOKEN_ENCRYPTION_KEY=${syntheticMetaKey}\nFANMIND_STAGING_OPERATOR_SESSION_ENABLED=true\nFANMIND_ENABLE_BILLING_WRITES=false\n`;
  const options = { expectedPreviousAppId: '2214477125984114', generateKey() { throw Error('must never rotate'); } };
  const after = metaRuntime.renderMetaConfiguration(before, [], syntheticMetaInput, options);
  assert.match(after, /FACEBOOK_APP_ID="123456789012345"/);
  assert.match(after, new RegExp('FANMIND_TOKEN_ENCRYPTION_KEY="'+syntheticMetaKey+'"'));
  assert.match(after, new RegExp('FACEBOOK_WEBHOOK_VERIFY_TOKEN="'+'e'.repeat(64)+'"'));
  assert.ok(after.includes('FANMIND_STAGING_OPERATOR_SESSION_ENABLED=true'));
  assert.ok(after.includes('FANMIND_ENABLE_BILLING_WRITES=false'));
  assert.throws(() => metaRuntime.renderMetaConfiguration(before, [], syntheticMetaInput), /existing_app_conflict/);
  assert.throws(() => metaRuntime.renderMetaConfiguration(before, [`FACEBOOK_APP_ID=2214477125984114\n`], syntheticMetaInput, options), /override_conflict/);
});
test('Meta rebind rejects unapproved identities, child test app, stale old ID, aliases and missing preservation', () => {
  const values = { FACEBOOK_APP_ID: '2214477125984114', FACEBOOK_APP_SECRET: 'd'.repeat(32), FACEBOOK_WEBHOOK_VERIFY_TOKEN: 'e'.repeat(64), FANMIND_TOKEN_ENCRYPTION_KEY: syntheticMetaKey };
  metaRuntime.assertMetaRebind(values, syntheticMetaInput, '2214477125984114');
  for (const old of ['', undefined, '99999']) assert.throws(() => metaRuntime.assertMetaRebind(values, syntheticMetaInput, old), /rebind_identity_invalid/);
  for (const appId of ['1637976007865045','2214477125984114','invalid']) assert.throws(() => metaRuntime.assertMetaRebind(values, {...syntheticMetaInput, appId}, '2214477125984114'), /rebind_identity_invalid/);
  assert.throws(() => metaRuntime.assertMetaRebind(values, {...syntheticMetaInput, appSecret:values.FACEBOOK_APP_SECRET}, '2214477125984114'), /rebind_identity_invalid/);
  assert.throws(() => metaRuntime.assertMetaRebind({...values,FACEBOOK_APP_ID:'99999'}, syntheticMetaInput, '2214477125984114'), /rebind_identity_invalid/);
  for (const key of ['META_APP_ID','META_APP_SECRET','META_WEBHOOK_APP_SECRET']) assert.throws(() => metaRuntime.assertMetaRebind({...values,[key]:'active-alias'}, syntheticMetaInput,'2214477125984114'), /rebind_alias_conflict/);
  assert.throws(() => metaRuntime.assertMetaRebind({...values,META_APP_SECRET:'replace_with_secret'}, syntheticMetaInput,'2214477125984114'), /rebind_alias_conflict/);
  for (const key of ['FANMIND_TOKEN_ENCRYPTION_KEY','FACEBOOK_WEBHOOK_VERIFY_TOKEN']) assert.throws(() => metaRuntime.assertMetaRebind({...values,[key]:undefined}, syntheticMetaInput,'2214477125984114'), /rebind_preservation_missing/);
  const rebind = {expectedPreviousAppId:'2214477125984114', appSecret:syntheticMetaInput.appSecret};
  metaRuntime.assertMetaRuntimeConsistency(values, {...values}, syntheticMetaInput.appId, rebind);
  assert.throws(() => metaRuntime.assertMetaRuntimeConsistency(values, {...values,META_APP_SECRET:'unexpected-runtime-alias'}, syntheticMetaInput.appId,rebind), /rebind_alias_conflict/);
  assert.throws(() => metaRuntime.assertMetaRuntimeConsistency(values, {...values,FANMIND_TOKEN_ENCRYPTION_KEY:'f'.repeat(64)}, syntheticMetaInput.appId,rebind), /encryption_key_drift/);
});

// Production controller cases reuse the mandatory existing Meta suite.
await import("./production-meta-runtime.cases.mjs");

// WhatsApp app subscription of the Staging test app. Synthetic values only.
const waApp = '1547928503809961';
const waSecret = 'a'.repeat(32), waToken = 'w'.repeat(48);
const waValues = { FACEBOOK_APP_ID: waApp, FACEBOOK_APP_SECRET: waSecret, FACEBOOK_WEBHOOK_VERIFY_TOKEN: 'f'.repeat(48),
  FANMIND_WHATSAPP_ENABLED: 'true', FANMIND_WHATSAPP_WORKSPACE_ID: '00000000-0000-4000-8000-000000000000',
  WHATSAPP_CLOUD_APP_SECRET: waSecret, WHATSAPP_CLOUD_WEBHOOK_VERIFY_TOKEN: waToken };
const waNginx = 'server { listen 443 ssl; server_name staging.fanmind.ch; location = /api/webhooks/whatsapp { access_log off; error_log /dev/null crit; } }';
const waSubscription = (object, names, path = 'meta') => ({ object, callback_url: `https://staging.fanmind.ch/api/webhooks/${path}`, active: true, fields: names.map(name => ({ name, version: 'v25.0' })) });
const waPage = waSubscription('page', ['messages', 'feed']);
const waInstagram = waSubscription('instagram', ['messages', 'comments']);
const waItem = waSubscription('whatsapp_business_account', ['messages'], 'whatsapp');
// Answers with the given inventories in order; a write is confirmed.
const waProvider = (...inventories) => {
  const calls = [];
  const request = async (url, options) => {
    calls.push({ url, options });
    return Response.json(options.method === 'POST' ? { success: true } : { data: inventories.shift() });
  };
  return { calls, request, writes: () => calls.filter(call => call.options.method === 'POST') };
};

test('WhatsApp subscription writes only messages to the Staging callback and keeps page and Instagram', async () => {
  const reordered = [waItem, { ...waInstagram, fields: [...waInstagram.fields].reverse() }, waPage];
  const provider = waProvider([waPage, waInstagram], reordered);
  await metaRuntime.subscribeStagingWhatsAppWebhook(waValues, waApp, waNginx, provider.request);
  assert.equal(provider.calls.length, 3);
  for (const call of provider.calls) {
    assert.equal(call.url, `https://graph.facebook.com/v25.0/${waApp}/subscriptions`);
    assert.equal(call.options.redirect, 'error');
    assert.equal(call.options.headers.Authorization, `Bearer ${waApp}|${waSecret}`);
  }
  assert.deepEqual(Object.fromEntries(provider.writes()[0].options.body),
    { object: 'whatsapp_business_account', callback_url: waItem.callback_url, verify_token: waToken, fields: 'messages' });
});

test('WhatsApp subscription that is already correct causes no write; an inactive one is set again', async () => {
  const correct = waProvider([waPage, waItem]);
  await metaRuntime.subscribeStagingWhatsAppWebhook(waValues, waApp, waNginx, correct.request);
  assert.equal(correct.calls.length, 1);
  const inactive = waProvider([{ ...waItem, active: false }], [waItem]);
  await metaRuntime.subscribeStagingWhatsAppWebhook(waValues, waApp, waNginx, inactive.request);
  assert.equal(inactive.writes().length, 1);
});

test('WhatsApp subscription stops before any provider call unless app, settings, secrets and log boundary match', async () => {
  const request = async () => { throw Error('must not call provider'); };
  for (const [patch, app, nginx, code] of [
    [{}, '2214477125984114', waNginx, /subscription_identity_invalid/],
    [{ FACEBOOK_APP_ID: '2214477125984114' }, waApp, waNginx, /subscription_identity_invalid/],
    [{ FACEBOOK_APP_SECRET: '' }, waApp, waNginx, /subscription_identity_invalid/],
    [{ FANMIND_WHATSAPP_ENABLED: 'false' }, waApp, waNginx, /whatsapp_readiness_incomplete/],
    [{ FANMIND_WHATSAPP_WORKSPACE_ID: '' }, waApp, waNginx, /whatsapp_readiness_incomplete/],
    [{ WHATSAPP_CLOUD_APP_SECRET: '' }, waApp, waNginx, /whatsapp_readiness_incomplete/],
    [{ WHATSAPP_CLOUD_WEBHOOK_VERIFY_TOKEN: 'short' }, waApp, waNginx, /whatsapp_readiness_incomplete/],
    [{ WHATSAPP_CLOUD_APP_SECRET: 'b'.repeat(32) }, waApp, waNginx, /whatsapp_identity_invalid/],
    [{}, waApp, waNginx.replace('access_log off;', ''), /nginx_log_boundary_missing/],
    [{}, waApp, '', /nginx_log_boundary_missing/],
  ]) await assert.rejects(metaRuntime.subscribeStagingWhatsAppWebhook({ ...waValues, ...patch }, app, nginx, request), code);
});

test('WhatsApp subscription refuses foreign or deviating inventories without writing', async () => {
  for (const [inventory, code] of [
    [[waSubscription('user', ['messages'])], /subscription_conflict/],
    [[waSubscription('constructor', ['messages'])], /subscription_conflict/],
    [[{ ...waItem, callback_url: 'https://fanmind.ch/api/webhooks/whatsapp' }], /subscription_conflict/],
    [[{ ...waItem, callback_url: waPage.callback_url }], /subscription_conflict/],
    [[waSubscription('whatsapp_business_account', ['messages', 'account_update'], 'whatsapp')], /subscription_conflict/],
    [[{ ...waPage, callback_url: waItem.callback_url }], /subscription_conflict/],
    [[waSubscription('instagram', ['mentions'])], /subscription_conflict/],
    [[waPage, waPage], /subscription_inventory_invalid/],
  ]) {
    const provider = waProvider(inventory);
    await assert.rejects(metaRuntime.subscribeStagingWhatsAppWebhook(waValues, waApp, waNginx, provider.request), code);
    assert.equal(provider.writes().length, 0);
  }
});

test('WhatsApp subscription failures report fixed codes without secrets', async () => {
  const fixed = code => error => {
    assert.equal(error.message, code);
    return true;
  };
  for (const after of [[waPage], [waItem], [waPage, { ...waItem, active: false }], [{ ...waPage, active: false }, waItem]]) {
    await assert.rejects(metaRuntime.subscribeStagingWhatsAppWebhook(waValues, waApp, waNginx, waProvider([waPage], after).request), fixed('subscription_readback_failed'));
  }
  for (const [answer, code] of [
    [() => Response.json({ error: { message: `${waSecret} ${waToken}` } }, { status: 400 }), 'target_read_failed'],
    [() => Response.json({ success: false, detail: waToken }), 'subscription_write_unconfirmed'],
  ]) {
    let writes = 0;
    await assert.rejects(metaRuntime.subscribeStagingWhatsAppWebhook(waValues, waApp, waNginx, async (_url, options) => {
      if (options.method !== 'POST') return Response.json({ data: [] });
      writes++; return answer();
    }), fixed(code));
    assert.equal(writes, 1);
  }
});

test('page and Instagram actions keep working beside an existing WhatsApp subscription', async () => {
  const values = { ...waValues, INSTAGRAM_LOGIN_MODE: 'unified', INSTAGRAM_APP_ID: waApp, INSTAGRAM_APP_SECRET: waSecret };
  for (const [object, wanted, other] of [['page', waPage, waInstagram], ['instagram', waInstagram, waPage]]) {
    const present = waProvider([waItem, waPage, waInstagram]);
    await metaRuntime.subscribeStagingMetaWebhook(values, waApp, present.request, object);
    assert.equal(present.calls.length, 1);
    const missing = waProvider([waItem, other], [wanted, waItem, other]);
    await metaRuntime.subscribeStagingMetaWebhook(values, waApp, missing.request, object);
    assert.equal(missing.writes()[0].options.body.get('object'), object);
    await assert.rejects(metaRuntime.subscribeStagingMetaWebhook(values, waApp, waProvider([waItem, other], [wanted, other]).request, object), /subscription_readback_failed/);
  }
  await assert.rejects(metaRuntime.subscribeStagingMetaWebhook(values, waApp, waProvider([]).request, 'whatsapp_business_account'), /subscription_identity_invalid/);
});

test('WhatsApp subscription action is bound to the Staging workflow and its own confirmation', () => {
  const sha = 'e'.repeat(40);
  const values = { FANMIND_RUNTIME_ENVIRONMENT: 'staging', NEXT_PUBLIC_APP_URL: 'https://staging.fanmind.ch',
    NEXT_PUBLIC_SUPABASE_URL: 'https://vshyhvgcmrlagvfnvomc.supabase.co', FANMIND_TARGET_SUPABASE_PROJECT_REF: 'vshyhvgcmrlagvfnvomc',
    FANMIND_PRODUCTION_SUPABASE_PROJECT_REF: 'drqkpdvtbbrrdwmtrodz', FANMIND_RELEASE_COMMIT: sha };
  const control = { GITHUB_REPOSITORY: 'FanMind/FanMind', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main', GITHUB_SHA: sha, REVIEWED_COMMIT: sha,
    CONFIRMATION: 'staging-meta-subscribe-whatsapp-webhook', GITHUB_RUN_ID: '1', TARGET_PROJECT: 'vshyhvgcmrlagvfnvomc', PRODUCTION_PROJECT: 'drqkpdvtbbrrdwmtrodz' };
  metaRuntime.assertMetaTarget(values, control, 'subscribe-whatsapp-webhook');
  assert.throws(() => metaRuntime.assertMetaTarget({ ...values, NEXT_PUBLIC_APP_URL: 'https://fanmind.ch' }, control, 'subscribe-whatsapp-webhook'), /target_binding/);
  assert.match(readFileSync('.github/workflows/staging-meta-runtime.yml', 'utf8'), /options: \[[^\]]*\bsubscribe-whatsapp-webhook\b/u);
  // Production has its own action with its own controller; it never accepts the Staging confirmation.
  assert.doesNotMatch(readFileSync('.github/workflows/production-meta-runtime.yml', 'utf8'), /staging-meta-subscribe/u);
});

test("stored Meta sync failure detail uses fixed words and bounded numbers only", () => {
  const token = "EAAGsecretToken123";
  assert.equal(describeMetaSyncFailure(new Error(token)), "(FanMind)");
  assert.equal(describeMetaSyncFailure(null), "(FanMind)");
  assert.equal(
    describeMetaSyncFailure({ metaFetchFailure: { step: token, status: token, code: token, reason: token } }),
    "(FanMind)",
  );
  let budget;
  try {
    assertMetaConversationSyncBudget(1, 2);
  } catch (error) {
    budget = error;
  }
  assert.equal(describeMetaSyncFailure(budget), "(FanMind, Zeitüberschreitung)");

  for (const [stored, de, en] of [
    ["x (Gesprächsliste, Meta-Fehler 190, HTTP 401)", "Gesprächsliste, Meta-Fehler 190, HTTP 401", "Conversation list, Meta error 190, HTTP 401"],
    ["x (Nachrichten, Zeitüberschreitung)", "Nachrichten, Zeitüberschreitung", "Messages, timeout"],
    ["x (Nachrichten, Verbindungsfehler)", "Nachrichten, Verbindungsfehler", "Messages, connection error"],
    ["x (FanMind)", "FanMind", "FanMind"],
  ]) {
    assert.equal(readMetaSyncFailureDetail(stored, "de"), de);
    assert.equal(readMetaSyncFailureDetail(stored, "en"), en);
  }
  for (const stored of [
    null,
    "Instagram-Verlauf konnte nicht abgerufen werden. Prüfe DM-Berechtigung und Professional-Konto.",
    `x (${token})`,
    `x (Nachrichten, ${token})`,
    "x (Nachrichten, Meta-Fehler 1234567, HTTP 403)",
  ]) {
    assert.equal(readMetaSyncFailureDetail(stored, "de"), null);
  }
});
