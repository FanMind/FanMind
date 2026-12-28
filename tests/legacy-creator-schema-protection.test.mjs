import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./chat-admin-current-facts-profile.cases.mjs";

import {
  CHAT_ADMIN_ACCEPTANCE_CONFIRMATION,
  CHAT_ADMIN_MIGRATION_CONFIRMATION,
  CHAT_ADMIN_SCHEMA_CONFIRMATION,
  evaluateChatAdminStagingControlEnvironment,
} from "../src/lib/chatAdminStagingControlPolicy.mjs";
import {
  CHAT_ADMIN_POSTFLIGHT_SQL,
  SQL_SHA256,
} from "../scripts/operations/chat-admin-staging-runner.mjs";
import { CHAT_ADMIN_ACCEPTANCE_SQL } from "../scripts/operations/chat-admin-staging-acceptance.mjs";


const SHA = "a".repeat(40);
const STAGING_REF = "stagingref0123456789";
const PRODUCTION_REF = "prodref0123456789012";
const POOLER_HOST = "aws-0-eu-central-1.pooler.supabase.com";
const baseStagingEnvironment = {
  GITHUB_REF: "refs/heads/main",
  GITHUB_SHA: SHA,
  FANMIND_CHAT_ADMIN_REVIEWED_COMMIT: SHA,
  FANMIND_RUNTIME_ENVIRONMENT: "staging",
  NEXT_PUBLIC_APP_URL: "https://staging.fanmind.invalid",
  FANMIND_TARGET_API_ORIGIN: "https://staging.fanmind.invalid",
  FANMIND_PRODUCTION_API_ORIGIN: "https://fanmind.ch",
  NEXT_PUBLIC_SUPABASE_URL: `https://${STAGING_REF}.supabase.co`,
  FANMIND_TARGET_SUPABASE_PROJECT_REF: STAGING_REF,
  FANMIND_PRODUCTION_SUPABASE_PROJECT_REF: PRODUCTION_REF,
  FANMIND_ENABLE_NON_PRODUCTION_WRITES: "false",
  FANMIND_NON_PRODUCTION_WRITE_ACK: "",
  FANMIND_CHAT_ADMIN_SCHEMA_CONFIRM: CHAT_ADMIN_SCHEMA_CONFIRMATION,
  PGHOST: POOLER_HOST,
  FANMIND_TARGET_DB_HOST: POOLER_HOST,
  FANMIND_PRODUCTION_DB_HOST: `db.${PRODUCTION_REF}.supabase.co`,
  PGPORT: "5432",
  PGDATABASE: "postgres",
  PGUSER: `postgres.${STAGING_REF}`,
  PGSSLMODE: "verify-full",
  PGSSLROOTCERT:
    "/workspace/config/certificates/supabase-root-2021-ca.crt",
};

test("controlled schema enforces one workspace, tenant composite keys, adult check, RLS and cascade deletion", async () => {
  const sql = await readFile(
    "supabase/controlled/20260920230000_chat_admin_multi_character.sql",
    "utf8",
  );
  for (const pattern of [
    /one_chat_admin_workspace_global/u,
    /public_age between 18 and 99/u,
    /foreign key\(workspace_id,character_id,conversation_id\)/u,
    /on delete cascade/u,
    /enable row level security/u,
    /granted_to_user_id=auth\.uid\(\)/u,
    /owner_user_id=auth\.uid\(\)/u,
  ]) {
    assert.match(sql, pattern);
  }
  assert.doesNotMatch(sql, /isPlatformAdmin|platform_admin|admin_allowlist/iu);
});

test("account deletion and disclosure enumerate all character datasets", async () => {
  const deletion = await readFile(
    "scripts/operations/process-account-deletion.mjs",
    "utf8",
  );
  const disclosure = await readFile(
    "src/lib/dataDisclosureMetaExport.ts",
    "utf8",
  );
  for (const table of [
    "workspace_chat_admin_capabilities",
    "chat_characters",
    "chat_character_conversations",
    "chat_character_messages",
  ]) {
    assert.match(deletion, new RegExp(table, "u"));
    assert.match(disclosure, new RegExp(table, "u"));
  }
});

test("VERIFY is exact-main, project-bound, TLS-pinned and read-only", () => {
  assert.equal(
    evaluateChatAdminStagingControlEnvironment(baseStagingEnvironment, {
      mode: "schema",
    }).ok,
    true,
  );
  const invalidPatches = [
    { GITHUB_REF: "refs/heads/x" },
    { GITHUB_SHA: "b".repeat(40) },
    {
      NEXT_PUBLIC_APP_URL: "https://fanmind.ch",
      FANMIND_TARGET_API_ORIGIN: "https://fanmind.ch",
    },
    {
      FANMIND_TARGET_SUPABASE_PROJECT_REF: PRODUCTION_REF,
      NEXT_PUBLIC_SUPABASE_URL: `https://${PRODUCTION_REF}.supabase.co`,
    },
    { PGUSER: "postgres.wrongprojectref" },
    { PGHOST: `db.${PRODUCTION_REF}.supabase.co`, FANMIND_TARGET_DB_HOST: `db.${PRODUCTION_REF}.supabase.co` },
    { PGHOSTADDR: "127.0.0.1" },
    { PGSSLMODE: "require" },
    { PGSSLROOTCERT: "/tmp/untrusted.crt" },
  ];
  for (const patch of invalidPatches) {
    assert.equal(
      evaluateChatAdminStagingControlEnvironment(
        { ...baseStagingEnvironment, ...patch },
        { mode: "schema" },
      ).ok,
      false,
      JSON.stringify(patch),
    );
  }
});

test("APPLY and ACCEPT require separate explicit write gates", () => {
  for (const [mode, key, value] of [
    [
      "migration",
      "FANMIND_CHAT_ADMIN_MIGRATION_CONFIRM",
      CHAT_ADMIN_MIGRATION_CONFIRMATION,
    ],
    [
      "acceptance",
      "FANMIND_CHAT_ADMIN_ACCEPTANCE_CONFIRM",
      CHAT_ADMIN_ACCEPTANCE_CONFIRMATION,
    ],
  ]) {
    const environment = {
      ...baseStagingEnvironment,
      FANMIND_ENABLE_NON_PRODUCTION_WRITES: "true",
      FANMIND_NON_PRODUCTION_WRITE_ACK: "I_UNDERSTAND_NON_PRODUCTION_ONLY",
      [key]: value,
    };
    assert.equal(
      evaluateChatAdminStagingControlEnvironment(environment, { mode }).ok,
      true,
    );
    assert.equal(
      evaluateChatAdminStagingControlEnvironment(
        { ...environment, [key]: "wrong" },
        { mode },
      ).ok,
      false,
    );
  }
});

test("schema verifier checks definitions, composite tenant constraints and global uniqueness rather than counts", () => {
  assert.equal(
    SQL_SHA256,
    "9dd3674a3848303cd707aa89ad4b808c5bd9a12bfe3ff4b367e2c99121ad1e7b",
  );
  for (const token of [
    "set transaction read only",
    "ABSENT",
    "PARTIAL",
    "VERIFIED",
    "chat_admin_capability_owner_read",
    "chat_admin_characters_owner_all",
    "chat_admin_conversations_owner_all",
    "chat_admin_messages_owner_all",
    "roles = '{authenticated}'::name[]",
    "pg_get_constraintdef",
    "foreignkeyworkspace_id,character_idreferenceschat_charactersworkspace_id,idondeletecascade",
    "foreignkeyworkspace_id,character_id,conversation_idreferenceschat_character_conversationsworkspace_id,character_id,idondeletecascade",
    "one_chat_admin_workspace_global",
    "information_schema.table_privileges",
    "schema_mismatch",
    "format_type",
    "has_function_privilege",
  ]) {
    assert.match(CHAT_ADMIN_POSTFLIGHT_SQL, new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u"));
  }
  assert.doesNotMatch(
    CHAT_ADMIN_POSTFLIGHT_SQL,
    /pg_constraint[\s\S]*count\(\*\)[\s\S]*<\s*14/iu,
  );
  assert.doesNotMatch(CHAT_ADMIN_POSTFLIGHT_SQL, /\bcommit\s*;/iu);
});

test("acceptance uses authenticated JWT subjects and keeps unexercised application flow OPEN", () => {
  for (const token of [
    "set local role authenticated",
    "request.jwt.claim.sub",
    "workspace_member_allowed",
    "owner_without_capability_allowed",
    "platform_admin_allowed",
    "one_chat_admin_workspace_global",
    "wrong_uniqueness_guard",
    "underage_allowed",
    "cross_character_allowed",
    "fan_reference_mixed",
    "rollback;",
    "CHAT_ADMIN_ACCEPTANCE_DATABASE_FLOW=PASS",
    "CHAT_ADMIN_ACCEPTANCE_MANUAL_FLOW=OPEN",
    "CHAT_ADMIN_ACCEPTANCE_CLEANUP=PASS",
  ]) {
    assert.match(
      CHAT_ADMIN_ACCEPTANCE_SQL,
      new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"),
    );
  }
  assert.doesNotMatch(
    CHAT_ADMIN_ACCEPTANCE_SQL,
    /CHAT_ADMIN_ACCEPTANCE_MANUAL_FLOW=PASS/iu,
  );
  assert.doesNotMatch(CHAT_ADMIN_ACCEPTANCE_SQL, /\bcommit\s*;/iu);
});

test("storage contract safely rejects malformed paths and binds both old and updated names to an existing character", async () => {
  const sql = await readFile(
    "supabase/controlled/20260920231000_chat_admin_profile_image_storage.sql",
    "utf8",
  );
  assert.match(sql, /public\s*=\s*false/u);
  assert.match(sql, /chat_characters/u);
  assert.match(sql, /is_current_chat_admin_workspace/u);
  assert.match(sql, /\[0-9a-f\]\{8\}/u);
  assert.match(sql, /case[\s\S]*then \(storage\.foldername\(name\)\)\[1\]::uuid/iu);
  assert.match(sql, /for update[\s\S]*with check[\s\S]*exists \([\s\S]*from public\.chat_characters/iu);
  assert.doesNotMatch(
    sql,
    /is_current_chat_admin_workspace\(\(storage\.foldername\(name\)\)\[1\]::uuid\)/u,
  );
  assert.doesNotMatch(sql, /insert into storage\.buckets/iu);
});

test("additive fan schema binds fan, conversation and messages by composite tenant keys", async () => {
  const sql=await readFile(new URL("../supabase/controlled/20260927200000_chat_admin_character_fans.sql",import.meta.url),"utf8");
  for(const contract of ["create table public.chat_character_fans","unique (workspace_id, character_id, id)","unique (workspace_id, character_id, creation_id)","create_chat_admin_fan","chat_character_conversations_one_per_fan","chat_character_conversations_fan_fk","chat_character_messages_fan_conversation_fk","require_chat_admin_fan_binding","fan_id is not null","generation_id uuid","chat_character_messages_generation_once","chat_character_messages_confirmation_once","target_generation_id is null","persist_chat_admin_generation","coalesce(cardinality(suggested_contents),0) <> 3","return persisted","persist_chat_admin_confirmed_reply","target_confirmation_id","revoke insert,update,delete","enable row level security"]) assert.ok(sql.includes(contract),`missing fan contract: ${contract}`);
  assert.match(sql,/grant execute on function public\.persist_chat_admin_generation\([^;]+to authenticated;/i);
});

test("FanMind Admin, Billing and Operations remain platform-admin bound", async () => {
  const paths = [
    "src/app/admin/billing/page.tsx",
    "src/app/admin/operations/page.tsx",
    "src/app/api/admin/billing/users/[userId]/crm-access/route.ts",
  ];
  for (const path of paths) {
    const source = await readFile(path, "utf8");
    assert.match(source, /isPlatformAdminEmail|requirePlatformAdmin/u, path);
    assert.doesNotMatch(
      source,
      /chat_admin_multi_character|requireChatAdminCapability/u,
      path,
    );
  }
  const root = await readFile("src/app/admin/page.tsx", "utf8");
  assert.match(root, /redirect\("\/admin\/billing"\)/u);
});

test("legacy customer tier SQL retains independent status constraints", async () => {
  const sql = await readFile(
    "supabase/controlled/20261007102000_chat_admin_customer_tier.sql",
    "utf8",
  );
  assert.match(sql, /customer_tier text not null default 'red'/u);
  assert.match(sql, /customer_tier in \('red','blue','yellow','green'\)/u);
  assert.match(sql, /saved\.status <> coalesce\(fan_data->>'status','active'\)/u);
  assert.match(sql, /saved\.customer_tier <> coalesce\(fan_data->>'customer_tier','red'\)/u);
  assert.match(sql, /status,customer_tier,summary,notes/u);
});

test("controlled SQL snapshots price, binds tenant keys, enforces RLS and stays unapplied", async () => {
  const sql = await readFile("supabase/controlled/20261213000000_chat_admin_orders.sql", "utf8");
  for (const pattern of [
    /CONTROLLED \/ UNAPPLIED/u,
    /status in \('offen','bezahlt'\)/u,
    /price_minor bigint not null check \(price_minor > 0\)/u,
    /model_minor \+ agency_minor = gross_minor/u,
    /foreign key \(workspace_id, character_id\) references public\.chat_characters/u,
    /foreign key \(workspace_id, character_id, order_id\) references public\.chat_admin_orders/u,
    /enable row level security/u,
    /is_current_chat_admin_workspace\(workspace_id\)/u,
  ]) assert.match(sql, pattern);
  const settlementsBlock = sql.slice(sql.indexOf("chat_admin_settlements ("), sql.indexOf("chat_admin_deliveries ("));
  assert.doesNotMatch(settlementsBlock, /character_id/u);
  // Delete rule fail-closed: no DELETE grant, no ON DELETE CASCADE anywhere.
  assert.doesNotMatch(sql, /grant[^;]*delete/iu);
  assert.doesNotMatch(sql, /on delete cascade/iu);
  assert.match(sql, /model_minor = \(gross_minor \* 30\) \/ 100/u);
});

test("dedicated current-facts SQL remains checksum-bound, default-off and unapplied", async () => {
  const { spawnSync } = await import("node:child_process");
  const result = spawnSync(process.execPath, ["scripts/operations/chat-admin-current-facts-check.mjs"], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), "CHAT_ADMIN_CURRENT_FACTS_CHECK=verified_unapplied");
});
