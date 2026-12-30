import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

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
