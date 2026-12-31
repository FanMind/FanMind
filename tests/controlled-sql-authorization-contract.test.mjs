// The database backup (backup-worker.mjs before pg_dump) and the restore drill
// accept only an exact set of SECURITY DEFINER functions in public. SQL that adds
// one, or changes the body of a reviewed one, stops both once it is applied.
// This reads every SQL file of the repository and reports that before any apply.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

import { REVIEWED_SECURITY_DEFINER_PROFILE } from "../scripts/operations/database-authorization-contract.mjs";

// Existing files whose functions the reviewed profile does not list by name.
// Do not add to this list: write new SQL without SECURITY DEFINER in public, or
// extend the contract (and install the backup worker) before the SQL is applied.
const NOT_IN_PROFILE = {
  "supabase/controlled/20260808230102_internal_daily_test_workspace_provisioning.sql": ["ensure_internal_daily_test_workspace", "internal_daily_test_workspace_provisioning_ready"],
  "supabase/controlled/20260811230000_meta_conversation_catchup_queue.sql": ["claim_meta_conversation_catchup_job", "enqueue_meta_conversation_catchup", "finish_meta_conversation_catchup_job"],
  "supabase/controlled/20260816120000_workspace_member_data_boundary.sql": ["get_current_workspace_member_safe_dashboard"],
  "supabase/controlled/20260816190000_workspace_ai_tier_stripe_event_ledger.sql": ["apply_workspace_ai_tier_stripe_event", "reconcile_workspace_ai_tier_stripe_subscription"],
  "supabase/controlled/20260816210000_workspace_stripe_billing_event_ledger.sql": ["apply_workspace_stripe_billing_event", "apply_workspace_stripe_billing_projection", "mark_workspace_stripe_billing_reconciliation", "reconcile_workspace_stripe_billing_projection"],
  "supabase/controlled/20260817230000_whatsapp_cloud_inbound_foundation.sql": ["claim_whatsapp_cloud_inbound_message", "disconnect_whatsapp_cloud_inbound_connection", "protect_whatsapp_cloud_message_identity", "store_whatsapp_cloud_inbound_message", "whatsapp_cloud_inbound_schema_state"],
  "supabase/controlled/20260904120000_website_chat_handoff.sql": ["website_chat_processing_allowed"],
  "supabase/controlled/20260920200000_contact_delete_with_meta_queue.sql": ["delete_contact_with_meta_catchup"],
  "supabase/controlled/20260922213000_account_deletion_workspace_inventory.sql": ["begin_account_deletion_processing", "guard_processing_account_deletion_workspace_billing", "guard_processing_account_deletion_workspace_members", "guard_processing_account_deletion_workspace_ownership"],
  "supabase/controlled/20260923023000_creator_confirmed_chat_learning.sql": ["confirm_creator_confirmed_chat_outbound", "link_creator_confirmed_chat_outcomes", "record_creator_confirmed_chat_proposals"],
  "supabase/controlled/ai_capacity_billing_v2.sql": ["admin_get_ai_capacity_policy", "admin_update_ai_capacity_policy"],
  "supabase/controlled/ai_capacity_checkout_contracts.sql": ["read_ai_capacity_checkout_contract"],
  "supabase/controlled/ai_capacity_entitlement_writer.sql": ["sync_ai_capacity_entitlement"],
  "supabase/controlled/ai_capacity_reserve_settle.sql": ["ai_capacity_balance_snapshot", "ai_capacity_grant_credit", "ai_capacity_mark_indeterminate", "ai_capacity_release", "ai_capacity_reserve", "ai_capacity_reverse_purchase", "ai_capacity_settle"],
  "supabase/controlled/ai_capacity_sandbox_customer_chain.sql": ["capacity_checkout_session", "capacity_sandbox_package_change", "finish_capacity_sandbox_billing", "prepare_capacity_sandbox_workspace", "read_capacity_sandbox_billing_context"],
  "supabase/controlled/creator_intelligence_foundation.sql": ["creator_workspace_access_allowed", "record_creator_fan_review", "save_creator_bundle"],
  "supabase/controlled/creator_revision_conflict_fix.sql": ["creator_workspace_access_allowed", "record_creator_fan_review", "save_creator_bundle"],
  "supabase/controlled/support_ai_consent.sql": ["support_ai_consent_decide", "support_ai_consent_state"],
  "supabase/controlled/support_centre.sql": ["support_centre_purge"],
  "supabase/migrations/20260713170000_referral_billing_automation.sql": ["refresh_referral_program_state", "sync_referral_for_workspace"],
  "supabase/migrations/20260726120000_workspace_provisioning_rpc.sql": ["ensure_current_user_workspace"],
  "supabase/migrations/20260803120000_meta_content_intelligence_foundation.sql": ["create_default_workspace_analysis_settings"],
  "supabase/migrations/20260813210000_fix_workspace_provisioning_conflict_ambiguity.sql": ["ensure_current_user_workspace"],
  "supabase/migrations/20261228220000_account_workspace_provisioning.sql": ["ensure_current_user_account_workspace", "prepare_account_workspace_for_admin_crm"],
};
// Earlier bodies of reviewed functions that a later file replaces.
const SUPERSEDED_BODIES = {
  "supabase/controlled/20260927200000_chat_admin_character_fans.sql": ["create_chat_admin_fan"],
  "supabase/migrations/20260711143000_phase_5_backup_worker.sql": ["claim_admin_backup_job"],
  "supabase/migrations/20260711161500_disable_verify_backup_until_safe_validation.sql": ["claim_admin_backup_job"],
  "supabase/migrations/20260726120000_workspace_provisioning_rpc.sql": ["claim_expired_demo_cleanup", "fail_public_demo_start"],
};

const profile = new Map(REVIEWED_SECURITY_DEFINER_PROFILE.map((entry) => [entry.name, entry]));

// Splits SQL into statements. Comments are dropped; literals are set aside so
// that their text never counts as SQL.
function statements(sql) {
  const result = [];
  let text = "";
  let literals = [];
  const push = () => {
    if (text.trim()) result.push({ text: text.trim(), literals });
    text = "";
    literals = [];
  };
  const token = /--[^\n]*|\/\*[\s\S]*?\*\/|(\$(?:[A-Za-z_]\w*)?\$)([\s\S]*?)\1|'((?:[^']|'')*)'|"(?:[^"]|"")*"|;|[A-Za-z_]\w*|[\s\S]/gu;
  for (const match of sql.matchAll(token)) {
    const [value, , dollarBody, quotedBody] = match;
    if (value.startsWith("--") || value.startsWith("/*")) text += " ";
    else if (value === ";") push();
    else if (dollarBody !== undefined || quotedBody !== undefined) {
      literals.push(dollarBody ?? quotedBody);
      text += " '' ";
    } else text += value;
  }
  push();
  return result;
}

// Functions of schema public that a file creates or turns into SECURITY DEFINER.
function publicFunctions(sql, insideDo = false) {
  const found = [];
  for (const { text, literals } of statements(sql)) {
    const match = /\b(create(?:\s+or\s+replace)?|alter)\s+function\s+(?:"?(\w+)"?\s*\.\s*)?"?(\w+)"?/iu.exec(text);
    if (!match) {
      // DO blocks and their EXECUTE strings can create functions as well.
      if (insideDo || /^do\b/iu.test(text)) {
        for (const body of literals) found.push(...publicFunctions(body, true));
      }
      continue;
    }
    const [, verb, schema = "public", name] = match;
    if (schema.toLowerCase() !== "public") continue;
    const definer = /\bsecurity\s+definer\b/iu.test(text);
    const alter = verb.toLowerCase() === "alter";
    if (alter && !definer) continue;
    found.push({ name: name.toLowerCase(), definer, body: alter ? null : literals.find((value) => value.includes("\n")) ?? literals.at(-1) });
  }
  return found;
}

async function scan() {
  const notInProfile = {};
  const unreviewedBodies = {};
  for (const directory of ["supabase/controlled", "supabase/migrations"]) {
    const files = (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort();
    assert.ok(files.length > 0, directory);
    for (const file of files) {
      const path = `${directory}/${file}`;
      for (const { name, definer, body } of publicFunctions(await readFile(path, "utf8"))) {
        const reviewed = profile.get(name);
        let target;
        if (!reviewed && definer) target = notInProfile;
        else if (reviewed && body !== null && !reviewed.body_sha256.includes(createHash("sha256").update(body).digest("hex"))) target = unreviewedBodies;
        if (target) target[path] = [...new Set([...(target[path] ?? []), name])].sort();
      }
    }
  }
  return { notInProfile, unreviewedBodies };
}

test("the scanner sees definers in plain, DO-block and ALTER statements only", () => {
  const found = publicFunctions(`
    -- create function public.commented() security definer
    create function public.plain() returns int language sql security definer as 'select 1';
    CREATE OR REPLACE FUNCTION unqualified() returns int language sql as $$select 1$$ SECURITY DEFINER;
    create function public.invoker() returns text language sql security invoker as $$select 'security definer'$$;
    create function private.hidden() returns int language sql security definer as 'select 1';
    do $block$ begin execute $sql$create function public.nested() returns int language sql security definer as 'select 1'$sql$; end $block$;
    alter function public.altered() security definer;
    alter function public.path_only() set search_path = '';
  `);
  assert.deepEqual(found.filter((entry) => entry.definer).map((entry) => entry.name), ["plain", "unqualified", "nested", "altered"]);
});

test("no SQL file adds a SECURITY DEFINER function the backup contract would reject", async () => {
  const { notInProfile, unreviewedBodies } = await scan();
  assert.deepEqual(notInProfile, NOT_IN_PROFILE,
    "Public SECURITY DEFINER functions outside the backup authorization contract: applying this SQL stops the database backup and restore drill.");
  assert.deepEqual(unreviewedBodies, SUPERSEDED_BODIES,
    "Changed body of a reviewed SECURITY DEFINER function: review it in database-authorization-contract.mjs before the SQL is applied.");
});
