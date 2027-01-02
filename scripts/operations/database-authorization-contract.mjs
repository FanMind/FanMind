#!/usr/bin/env node

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

// Exact reviewed Production generation: no live-catalog values are trusted as
// an allowlist. Each body digest is derived from the public SQL source below.
// Explicit LF/CRLF variants preserve historical Windows-applied definitions.
// The customer-tier INSERT permutation preserves its exact column/value map.
export const REVIEWED_SECURITY_DEFINER_PROFILE = Object.freeze(
[
  {
    "name": "activate_public_demo_start",
    "identity_arguments": "p_reservation_id uuid, p_auth_user_id uuid, p_workspace_id uuid, p_expires_at timestamp with time zone",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=public"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "3b3eec53064817e414e447a9363e83205c7fda3bd32df5b07e9ff971f390c8bd",
      "fb1d4742ddec1483197d47619eff5014b584a471f83e334a23fc979d53d3a40e"
    ],
    "source": "supabase/migrations/20260713180000_public_demo_abuse_protection.sql"
  },
  {
    "name": "admin_crm_read_allowed",
    "identity_arguments": "p_workspace_id uuid",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp",
      "row_security=off"
    ],
    "executors": [
      "authenticated",
      "postgres",
      "service_role"
    ],
    "language": "sql",
    "volatility": "s",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": true,
    "service_role_execute": true,
    "body_sha256": [
      "8698cbdd25aa4ee6efd913407787c9f853741ecd9a3c11bb8cdfe5c40e7c7eb9",
      "9a53f945849778d7ec7dd1e7fdf371038b14bde01f764f94807e4b36dd169c51"
    ],
    "source": "supabase/migrations/20260915221500_admin_crm_access.sql"
  },
  {
    "name": "admin_set_registered_user_crm_access",
    "identity_arguments": "p_target_user_id uuid, p_admin_user_id uuid, p_admin_email text, p_mode text, p_expires_at timestamp with time zone",
    "result": "TABLE(workspace_id uuid, created boolean)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 1,
    "defaults": "NULL::timestamp with time zone",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "a0940188c39982639c5065139b1614a41de38ce6bbfec138f2f2af8ee9cdf513",
      "e05aeb8958b80cdda346875ff36968fc3fd49f421047fa173d432d710d29ea31"
    ],
    "source": "supabase/migrations/20260915221500_admin_crm_access.sql"
  },
  {
    "name": "chat_admin_media_writes_allowed",
    "identity_arguments": "target_workspace uuid",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "authenticated",
      "postgres"
    ],
    "language": "sql",
    "volatility": "s",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": true,
    "service_role_execute": false,
    "body_sha256": [
      "13a1ad5d1031c747afd2a895b6219118f4c07452fc36ac0635b22f72665a63a2",
      "d380cb44b22747c30190cb39e5bd66fb9fdd75e437c2f2e11b3e758ac30bc085"
    ],
    "source": "supabase/controlled/chat_admin_media.sql"
  },
  {
    "name": "claim_admin_backup_job",
    "identity_arguments": "p_worker_id text, p_lease_seconds integer",
    "result": "public.admin_operation_jobs",
    "owner": "postgres",
    "config": [
      "search_path=public"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 1,
    "defaults": "900",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "0bb1412983af0bd26dbdc3c8454cee610dbaec307f4411c685b1f11613f4d9f6",
      "81d768ee9922c3338c86fcab3d59fa800917a51b3e2069eb4ec4be1d49aa9818"
    ],
    "source": "supabase/migrations/20260718173000_enable_safe_backup_verification.sql"
  },
  {
    "name": "claim_expired_demo_cleanup",
    "identity_arguments": "p_limit integer",
    "result": "TABLE(session_id uuid, auth_user_id uuid, workspace_id uuid)",
    "owner": "postgres",
    "config": [
      "search_path=public"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 1,
    "defaults": "25",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "23f8c08e5551fd9d92b1ed767d90f6627bca518107ddebbec6d56481cfd1f7a0",
      "2530abc5db2425f3f3121aa575200f5569c135bbbfb4a7bb9f29579acb66d574"
    ],
    "source": "supabase/migrations/20260713180000_public_demo_abuse_protection.sql"
  },
  {
    "name": "claim_public_demo_start",
    "identity_arguments": "p_ip_hash text, p_browser_hash text, p_duration_minutes integer, p_max_per_ip_10_min integer, p_max_per_ip_day integer, p_max_per_browser_day integer, p_max_active integer",
    "result": "TABLE(decision text, reservation_id uuid, retry_after_seconds integer, active_count integer)",
    "owner": "postgres",
    "config": [
      "search_path=public"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 5,
    "defaults": "60, 1, 5, 2, 50",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "a6e706e07d8f140dc7a913b4ffedd4200ec5ec9760b6db69173198eb11fd9506",
      "e5b2b42e81ea3c511f96d99633cb50651ec2717c91212be5786c4356807a6258"
    ],
    "source": "supabase/migrations/20260713180000_public_demo_abuse_protection.sql"
  },
  {
    "name": "cleanup_server_error_events",
    "identity_arguments": "p_retention_days integer",
    "result": "integer",
    "owner": "postgres",
    "config": [
      "search_path=public"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 1,
    "defaults": "30",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "a7f8d1f38bd37e5f1b0c2832f2232e7407475de52caf89eea34b6a883ba96434",
      "bf49b8a703fc96d2a44d56b5b62d78fda1f53fac43edc44868010de7e7b946cf"
    ],
    "source": "supabase/migrations/20260718203000_privacy_server_error_tracking.sql"
  },
  {
    "name": "cleanup_shared_rate_limit_buckets",
    "identity_arguments": "p_limit integer",
    "result": "integer",
    "owner": "postgres",
    "config": [
      "search_path=public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 1,
    "defaults": "1000",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "2bb708129b2d8692de064c4c2402f49475d93586acac3a97e8a079f670dfed5d",
      "39e36aa68a1ece2d1b45a2fdd5d6148851536b06631e6b1971e16fd9893795c4"
    ],
    "source": "supabase/migrations/20260723102000_shared_rate_limits.sql"
  },
  {
    "name": "complete_demo_cleanup",
    "identity_arguments": "p_session_id uuid, p_success boolean, p_error_code text",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=public"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 1,
    "defaults": "NULL::text",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "afa1b9e97027c869b236e050bf7ca32bfcecaa858187a15224a3c3b6e72a4590",
      "c4cda9de9c41896da300acd49dc67ccf6c47979726f7cd9fdf4c4eb5fd8ec001"
    ],
    "source": "supabase/migrations/20260713180000_public_demo_abuse_protection.sql"
  },
  {
    "name": "consume_shared_rate_limit",
    "identity_arguments": "p_scope text, p_subject_hash text, p_window_seconds integer, p_max_requests integer",
    "result": "TABLE(allowed boolean, remaining integer, reset_at timestamp with time zone, current_count integer)",
    "owner": "postgres",
    "config": [
      "search_path=public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "9aaf8cc81845295e15bea0a0185202dbf24b685b388d77f87d47f3bc38923f14",
      "fa8b462d2d6754293977350153b05210253260ff65945a00d7ee3e8bd20802a9"
    ],
    "source": "supabase/migrations/20260723102000_shared_rate_limits.sql"
  },
  {
    "name": "create_chat_admin_fan",
    "identity_arguments": "target_workspace_id uuid, target_character_id uuid, target_creation_id uuid, fan_data jsonb",
    "result": "SETOF public.chat_character_fans",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "authenticated",
      "postgres"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": true,
    "service_role_execute": false,
    "body_sha256": [
      "31d2e0579d607fe7ba8b13d971d8d5aad91cbb146f20924b04eec583d0c0e45a",
      "5417b9d658ce18bbc7f64d2e74c80cfec3bbcace78d768da0d88df9822c11b1c",
      "6b0962fad84b1b096ac9e4e26e7b17742c332d6dbdabc1febd935e3465233c71",
      "93e2b6a92da44b23e0bebf5dfd0deb27bceff25ad9eeffccc1383328d7612336"
    ],
    "source": "supabase/controlled/20261007102000_chat_admin_customer_tier.sql"
  },
  {
    "name": "create_chat_admin_fan_conversation",
    "identity_arguments": "",
    "result": "trigger",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": false,
    "body_sha256": [
      "9a7c95a9c8d832d94cb68c2dbb71992dcf5afe44a013a9a08046820fb2b95ee7",
      "a9501d8174feb1e9b52601490537856e31e093dca6b2a682320bc1d6e6a2e8bb"
    ],
    "source": "supabase/controlled/20260927200000_chat_admin_character_fans.sql"
  },
  {
    "name": "current_admin_crm_access_state",
    "identity_arguments": "",
    "result": "TABLE(access_state text, workspace_id uuid, workspace_name text, plan_id text, billing_status text, workspace_access_mode text, test_access_flags jsonb)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp",
      "row_security=off"
    ],
    "executors": [
      "authenticated",
      "postgres",
      "service_role"
    ],
    "language": "sql",
    "volatility": "s",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": true,
    "service_role_execute": true,
    "body_sha256": [
      "0a1a5847d4176c7161ffaba0b5e78461a9cca83706dcabfd38f1957e23f52e6b",
      "e9ddd14ccd72c1c7ccf9bd6efe0d6577f825bfc37be4c1e03056faeb1d6f9647"
    ],
    "source": "supabase/migrations/20260915221500_admin_crm_access.sql"
  },
  {
    "name": "fail_public_demo_start",
    "identity_arguments": "p_reservation_id uuid, p_error_code text",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=public"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "7e3fa16c9ad6dea205eaf684cfaec2fbfeadf5f6b47ca5eeddade318f021f38c",
      "9d2773c03ebfaa918fabcb5238b50712a354661a6cd223ae790c19de789b2595"
    ],
    "source": "supabase/migrations/20260713180000_public_demo_abuse_protection.sql"
  },
  {
    "name": "manage_meta_webhook_event_retention",
    "identity_arguments": "p_retention_days integer, p_limit integer, p_execute boolean",
    "result": "TABLE(candidate_count integer, deleted_count integer, has_more boolean, cutoff_at timestamp with time zone)",
    "owner": "postgres",
    "config": [
      "search_path=public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 3,
    "defaults": "30, 500, false",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "4e594b6a02d1eb845a2d13df699ad4a3d8bc2a89815c2aa16511ea1142ff5344",
      "fe6359123cc710d7e0b2af870b05f7f849e858f06fe235470667c2f1c32f4bde"
    ],
    "source": "supabase/migrations/20260723184500_webhook_diagnostic_retention.sql"
  },
  {
    "name": "manage_server_error_event_retention",
    "identity_arguments": "p_retention_days integer, p_limit integer, p_execute boolean",
    "result": "TABLE(table_present boolean, candidate_count integer, deleted_count integer, has_more boolean, cutoff_at timestamp with time zone)",
    "owner": "postgres",
    "config": [
      "search_path=public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 3,
    "defaults": "30, 500, false",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "efeacc120d9612f8c2b6b63c771c281f4b94119ffd6b69cf49a4ccdfce812bb8",
      "f101ffa84cf967b78faed9c95600f0c9342c11fa384343361cc90529c060154e"
    ],
    "source": "supabase/migrations/20260723184500_webhook_diagnostic_retention.sql"
  },
  {
    "name": "persist_chat_admin_confirmed_reply",
    "identity_arguments": "target_workspace_id uuid, target_character_id uuid, target_fan_id uuid, target_conversation_id uuid, target_character_revision integer, target_fan_revision integer, target_confirmation_id uuid, reply_content text",
    "result": "SETOF public.chat_character_messages",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "authenticated",
      "postgres"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": true,
    "service_role_execute": false,
    "body_sha256": [
      "2a515274d13580fa7afa353748f59eb08de4545834d9c7b53ed68da109d95c2d",
      "3bef98597cb9c06f911534b4d13671980bc0a3c8a05162ba971c92c3670eeb42"
    ],
    "source": "supabase/controlled/20260927200000_chat_admin_character_fans.sql"
  },
  {
    "name": "persist_chat_admin_generation",
    "identity_arguments": "target_workspace_id uuid, target_character_id uuid, target_fan_id uuid, target_conversation_id uuid, target_character_revision integer, target_fan_revision integer, target_generation_id uuid, expected_history_ids uuid[], inbound_content text, suggested_contents text[]",
    "result": "text[]",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "authenticated",
      "postgres"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": true,
    "service_role_execute": false,
    "body_sha256": [
      "9d7c2fa730c92cd0e6015dc76cad3e51bf76c742aa910af1cb15f1b6ddbae17c",
      "ab1fb943e5f303388ea776d65c5160b6be909962c7ead0e3215cd0de0640d134"
    ],
    "source": "supabase/controlled/20260927200000_chat_admin_character_fans.sql"
  },
  {
    "name": "record_server_error_event",
    "identity_arguments": "p_fingerprint text, p_digest text, p_route_path text, p_route_type text, p_router_kind text, p_http_method text, p_environment text, p_release_commit text, p_alert_threshold integer, p_cooldown_minutes integer",
    "result": "TABLE(fingerprint text, is_new boolean, recent_count integer, should_notify boolean, severity text)",
    "owner": "postgres",
    "config": [
      "search_path=public"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 2,
    "defaults": "5, 30",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "13bdc2efcfe9829ef1c3f1e547640711777cbc17c6a008f0c90b540b81725824",
      "f94bde4ebfbdd4d551072a3f5229d03340ff4b61682620e83db4a07e0f09b490"
    ],
    "source": "supabase/migrations/20260718203000_privacy_server_error_tracking.sql"
  },
  {
    "name": "support_centre_ack",
    "identity_arguments": "p_actor uuid, p_notification uuid",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "1009a0c445614233618bd062a7245f3e3413f201c6640c7b618b01af2f950d0a",
      "5c59c5b457638efe75b30598d88fde64269942098a978dc3c23f5abee0c31ab8"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_centre_case_notification",
    "identity_arguments": "",
    "result": "trigger",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": false,
    "body_sha256": [
      "49e7f45db25675fdb6912e6515e92605ccdec9e90e6070e7075b629808aac052",
      "8600025d71fc842cfb2b3648c677861d4218eec99bc2005c218f7edc629d43d8"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_centre_check",
    "identity_arguments": "p_actor uuid, p_workspace uuid, p_case uuid",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "439be1414a0117014580896782cd19414c195de0aafd1b272524ea3564f8a714",
      "4f1ce53405c5f6eba83e3c8073daf3c9db036a9c14ec0db6ef7c4d069b2e81fd"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_centre_decide",
    "identity_arguments": "p_actor uuid, p_workspace uuid, p_case uuid, p_decision text",
    "result": "jsonb",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "18b3faa473eab98627823b04389c2308e8e3fccc021834c3e40809138854110a",
      "e7a6ad383bc7a46343ca4b182efc2a4757b79efa401d92401bed0330b19bbee5"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_centre_finish",
    "identity_arguments": "p_actor uuid, p_workspace uuid, p_case uuid, p_success boolean",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "ca4f3cd4ab7ba73ca69307451f1cf0af5ff77428c16558c9b0ecdfeb1a2a57bb",
      "d7ba18365cf94f00d46a5cbe60a7a2aa25da17db9f67255601562a4bef7cfc65"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_centre_inbox",
    "identity_arguments": "p_actor uuid",
    "result": "jsonb",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "3329530dc1234dbc3c939a465fd513c9d6bc2c499b62bc457f7a055bf67e7f47",
      "7b1670f37da4b50d9d90bcc8f84523be33b73ad0dc4f9e47eefbff8d0790a459"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_centre_notify",
    "identity_arguments": "p_workspace uuid, p_code text, p_reference uuid",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "47619819229937611310385be78b83ec21c8990f52b403a5f12e3ffc8e5bc758",
      "50ebeef684625a59459d26cf4a766028131da21aa31bd6e1142f7317bacf1623"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_centre_recover",
    "identity_arguments": "p_actor uuid",
    "result": "integer",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "635de8ed937f9e0fa3b2b8c0787afa8a9f32c5f55c048eb8f5ab044b4f14b343",
      "984855be39d935124fa7b22a459dbe121940268ef3e75d349851b2e3a8ac47ce"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_centre_report",
    "identity_arguments": "p_workspace uuid, p_connection uuid, p_platform text, p_problem text",
    "result": "uuid",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "b2cdf7af49424a3c6efe9c3504ad61061746731a3c91b5d7d912da203e8839ce",
      "fa5dd3f18966c0df2b39d46718919013f76727cd89744023f9d88fde689ba18b"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_chat_delete_notification",
    "identity_arguments": "",
    "result": "trigger",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": false,
    "body_sha256": [
      "0102f20f8e3b8b8894d5091b8ece4d91d751ee70cf94c23711a16fb85e4c9faa",
      "2371d46fb76f3dd2d879acc2e24cb2bd294cf658f526660ea23751a602a453b9"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_chat_erase",
    "identity_arguments": "p_actor uuid, p_workspace uuid, p_thread uuid, p_sequence bigint",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "bba0909fb9f407cc86590050547c49fa4ed99a3298b448925db3f5b65c32cbc6",
      "ff6af06dedfbd8f6adcdc7dbadb73c3086ee442e78bc04060ece03ebbe7f3db6"
    ],
    "source": "supabase/controlled/support_centre_operations.sql"
  },
  {
    "name": "support_chat_handoff",
    "identity_arguments": "p_actor uuid, p_workspace uuid",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "1ad56c0a3a20c532e62be8dccd27f1b2bcf596b19aeb2f64e6cd7b110c7d9913",
      "44a6383ae0fba0bc797417ecfdc555fd0093b32c9b7f5ef2a6bc5fae798a2e56"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_chat_page",
    "identity_arguments": "p_actor uuid, p_workspace uuid, p_before uuid",
    "result": "jsonb",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "3f76c55d5433537ac8ad4b1a819c2dafbb337d5af1532114d4b77ae537afac46",
      "eafc91bb682bed943d5546fad8381a21033543d8373ca1aa830c4191a09eaff8"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_chat_privacy_state",
    "identity_arguments": "p_actor uuid, p_workspace uuid",
    "result": "jsonb",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "sql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "003a118e6467ed249f5eff73542a85008a34f0d3b4bfd9b5f508304889dd3707",
      "44cbf2cd82a79e24b9c8e252cb9f89d2a6fe21ca57c8331f86b788c3cd62191c"
    ],
    "source": "supabase/controlled/support_centre_operations.sql"
  },
  {
    "name": "support_chat_read",
    "identity_arguments": "p_actor uuid, p_workspace uuid",
    "result": "jsonb",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "911c50716eb277b9ab7f65138f48e858bf8740a2ee83077041027bad9ec4fc84",
      "a879bcb98b3cf3edf452914186d30b57ce3171f0753683424dbd019ae35279a8"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_chat_review",
    "identity_arguments": "p_workspace uuid, p_thread uuid, p_before uuid",
    "result": "jsonb",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 1,
    "defaults": "NULL::uuid",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "6af331762a36d6c2d3b2f9d8110da3b33a948abc45560ed0867d95ad8ecbe66d",
      "f2202e3df163da87d68a4f0f874d57f8819c36aa4ba3d70b5e504180b78da6e1"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_chat_send",
    "identity_arguments": "p_actor uuid, p_workspace uuid, p_request uuid, p_question text, p_answer text, p_context text, p_unanswered boolean",
    "result": "jsonb",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "4bebb7f83b7459b8aded447f5aaac83ea09904931695fd7f94921178fbd51222",
      "da46e3b41c908ce530ae4c80cf3997375319c3212055194658dce389ec9f5db1"
    ],
    "source": "supabase/controlled/support_centre.sql"
  },
  {
    "name": "support_retention_health",
    "identity_arguments": "p_actor uuid",
    "result": "jsonb",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "2d430353a71df3206125b067530acbaeb55402fa7fcde6006ba53bb2c785f90e",
      "4f1e6bdde960755b01761f12a63bf903bd98dd39ba423d47477f94dfdc435dc6"
    ],
    "source": "supabase/controlled/support_centre_operations.sql"
  },
  {
    "name": "trim_conversation_messages_to_latest_50",
    "identity_arguments": "",
    "result": "trigger",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "520de3e13a1c1007af5e4d8cf23da45505a47e4486aaafdd38b1d4032893270a",
      "613fbef5ece4d464736356b5047ae9bac3e0f6d90ef457361a842b38c38f3c1c"
    ],
    "source": "supabase/migrations/20260614120000_conversation_message_retention.sql"
  }
].map((entry) => Object.freeze({
  ...entry,
  config: Object.freeze(entry.config),
  executors: Object.freeze(entry.executors),
  body_sha256: Object.freeze(entry.body_sha256),
})));

// WhatsApp Cloud: five foundation functions, optionally the contact link
// function. Accepted only as a complete, exactly attested cohort; the
// foundation includes its one enabled identity trigger.
export const REVIEWED_WHATSAPP_DEFINER_PROFILE = Object.freeze(
[
  {
    "name": "claim_whatsapp_cloud_inbound_message",
    "identity_arguments": "p_workspace_id uuid, p_social_connection_id uuid, p_phone_number_id text, p_external_message_id text, p_payload_fingerprint text, p_lease_seconds integer",
    "result": "TABLE(receipt_id uuid, lease_token uuid, outcome text)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 1,
    "defaults": "120",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "c9bc201cc8c84ce6758547dba24bf37e40b659e32cc34efe8fe66715ee37dbf5",
      "db08eddd943ababa9ba87ad588c4b907603a593ba402606c4723236d91060e91"
    ],
    "cohort": "foundation",
    "source": "supabase/controlled/20260817230000_whatsapp_cloud_inbound_foundation.sql"
  },
  {
    "name": "disconnect_whatsapp_cloud_inbound_connection",
    "identity_arguments": "p_workspace_id uuid, p_social_connection_id uuid",
    "result": "TABLE(disconnected boolean)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "221ec34d6c2e1534c1427f9d575b5494020ab1f54ef20e7f930ed4b317db1ddf",
      "9e6262b51aeb4a8761e069d638b791f998e459f97b7a9ea81c3f768721b0a8a9"
    ],
    "cohort": "foundation",
    "source": "supabase/controlled/20260817230000_whatsapp_cloud_inbound_foundation.sql"
  },
  {
    "name": "link_whatsapp_cloud_contact_thread",
    "identity_arguments": "p_workspace_id uuid, p_social_connection_id uuid, p_phone_number_id text, p_sender_id text",
    "result": "TABLE(linked boolean)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "3d2278c3798323a785340f8ce02280eacad439f1aae54a048728a193906a10e4",
      "8c7d1f7d5004c1d78ca310f572511a4406c91ac9b9a473aa8d13d0309412b218"
    ],
    "cohort": "link",
    "source": "supabase/controlled/20261231170000_whatsapp_cloud_contact_phone.sql"
  },
  {
    "name": "protect_whatsapp_cloud_message_identity",
    "identity_arguments": "",
    "result": "trigger",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "6ed5a149b188a23cf9595aece4369933cebe9d0a5ddf74481df07d46cf1c3d9d",
      "099354aa7aff75fc05088c330327ec07b84c85e3ea7c275d47dd06583035a218"
    ],
    "cohort": "foundation",
    "trigger_name": "conversation_messages_whatsapp_identity_immutable",
    "trigger_table": "conversation_messages",
    "trigger_type": 19,
    "trigger_columns": [],
    "source": "supabase/controlled/20260817230000_whatsapp_cloud_inbound_foundation.sql"
  },
  {
    "name": "store_whatsapp_cloud_inbound_message",
    "identity_arguments": "p_workspace_id uuid, p_social_connection_id uuid, p_receipt_id uuid, p_lease_token uuid, p_phone_number_id text, p_sender_id text, p_external_message_id text, p_external_thread_id text, p_author_label text, p_content text, p_received_at timestamp with time zone, p_payload_fingerprint text",
    "result": "TABLE(conversation_message_id uuid, outcome text)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "4edd16f8442dbc8e15c26ac193c532e07603345fc69f78d01a396ed944014658",
      "76f3f62d7e4ab7edc01b05ff7ca027e600c1fa926a56cc539a6f9879382d9e9b"
    ],
    "cohort": "foundation",
    "source": "supabase/controlled/20260817230000_whatsapp_cloud_inbound_foundation.sql"
  },
  {
    "name": "whatsapp_cloud_inbound_schema_state",
    "identity_arguments": "",
    "result": "TABLE(ready boolean)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "sql",
    "volatility": "s",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "b8d482ca78d0a58c79876e9d30bc0d107946eeade1f698de9bc43e100707f115",
      "efa81aefed8ffd3a90e7869e63f9bcb31d46c575e5ca5abaefb9b92cc28889ba"
    ],
    "cohort": "foundation",
    "source": "supabase/controlled/20260817230000_whatsapp_cloud_inbound_foundation.sql"
  }
]
);

// Account deletion workspace inventory: one processing function and three
// guard triggers. Accepted only absent or complete and exactly attested.
export const REVIEWED_ACCOUNT_DELETION_DEFINER_PROFILE = Object.freeze(
[
  {
    "name": "begin_account_deletion_processing",
    "identity_arguments": "p_request_id uuid, p_user_id uuid",
    "result": "TABLE(request_id uuid, status text, processing_started_at timestamp with time zone, owned_workspace_ids uuid[], requires_ownership_transfer boolean, requires_subscription_resolution boolean)",
    "owner": "postgres",
    "config": [
      "search_path=public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "e18c9b42631cd127c212c2a458e6a3ccf04e05d06a4361b64f70b8c7daef2d50",
      "47c8564ceda9d9cdba245a3958ca3e00fb4c4e2dfc6deb2afd0d543cc18527fa"
    ],
    "trigger_table": null,
    "trigger_type": null,
    "trigger_columns": null,
    "source": "supabase/controlled/20260922213000_account_deletion_workspace_inventory.sql"
  },
  {
    "name": "guard_processing_account_deletion_workspace_billing",
    "identity_arguments": "",
    "result": "trigger",
    "owner": "postgres",
    "config": [
      "search_path=public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "9a37a49f50eb7ac0a42527a37d0373d2b8f62f4c4812c0b4bd261d308bfe4766",
      "91a15630fcaa3b771881328925649dde809dc6363e1c3d1222c4bf3a3e009262"
    ],
    "trigger_table": "workspaces",
    "trigger_type": 19,
    "trigger_columns": [
      "stripe_subscription_id",
      "subscription_effective_end_at",
      "billing_status"
    ],
    "source": "supabase/controlled/20260922213000_account_deletion_workspace_inventory.sql"
  },
  {
    "name": "guard_processing_account_deletion_workspace_members",
    "identity_arguments": "",
    "result": "trigger",
    "owner": "postgres",
    "config": [
      "search_path=public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "f92cd94b00591d165169f4b6a9918bf37a121f6a3fe4c5832fd4bf44f6a5604d",
      "b120d6b797676f7de3ef6bccebdce5cf774612eb0a43b2cc3a50fecdf9a6e615"
    ],
    "trigger_table": "workspace_members",
    "trigger_type": 31,
    "trigger_columns": [
      "workspace_id",
      "user_id"
    ],
    "source": "supabase/controlled/20260922213000_account_deletion_workspace_inventory.sql"
  },
  {
    "name": "guard_processing_account_deletion_workspace_ownership",
    "identity_arguments": "",
    "result": "trigger",
    "owner": "postgres",
    "config": [
      "search_path=public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "4bab5c5e1f2041c09631b0300f109644c365fe45f02e6d70fda5c2e1c1a83d1c",
      "8b6f94490c018074846e07d7a6a2aabbf447eadbf318e56e2f2456f62329aee0"
    ],
    "trigger_table": "workspaces",
    "trigger_type": 23,
    "trigger_columns": [
      "owner_user_id"
    ],
    "source": "supabase/controlled/20260922213000_account_deletion_workspace_inventory.sql"
  }
]
);

// Account workspace provisioning (20261228220000). Both functions are SECURITY
// DEFINER because the caller must not write workspaces or workspace_members
// itself. ensure_current_user_account_workspace takes the identity from the JWT
// only (executable by authenticated); prepare_account_workspace_for_admin_crm
// is executable by service_role only. Both pin an empty search_path and use
// schema-qualified names. Accepted only absent or complete and exactly attested.
export const REVIEWED_ACCOUNT_WORKSPACE_DEFINER_PROFILE = Object.freeze(
[
  {
    "name": "ensure_current_user_account_workspace",
    "identity_arguments": "p_workspace_name text",
    "result": "TABLE(workspace_id uuid, created boolean)",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "authenticated",
      "postgres"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": true,
    "service_role_execute": false,
    "body_sha256": [
      "27355648fecdf76d0695252b4e432091070d7e2a95d9fb7067245e8cf0f7822b",
      "e58b97079cceb08e9c2006797aaaf4577548cfeb2f4678418530516a254950c8"
    ],
    "source": "supabase/migrations/20261228220000_account_workspace_provisioning.sql"
  },
  {
    "name": "prepare_account_workspace_for_admin_crm",
    "identity_arguments": "p_target_user_id uuid",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "082dd300d41e3cba126a59fe8e574be3e37ac003e9ee968ba24272acb548af36",
      "c1fd8db7865ab2e080ed43f0df9af492cb7989fb4d7d09da6286c8812a3695c4"
    ],
    "source": "supabase/migrations/20261228220000_account_workspace_provisioning.sql"
  }
]
);

// Workspace member data boundary (20260816120000). The function gives a member
// five safe Workspace fields and takes the identity from the JWT only. It is
// executable by authenticated, so it does not raise the restricted count.
// Accepted only absent or exactly attested.
export const REVIEWED_WORKSPACE_MEMBER_DEFINER_PROFILE = Object.freeze(
[
  {
    "name": "get_current_workspace_member_safe_dashboard",
    "identity_arguments": "",
    "result": "TABLE(workspace_id uuid, workspace_name text, plan_id text, membership_role text, member_processing_allowed boolean)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp",
      "row_security=on"
    ],
    "executors": [
      "authenticated",
      "postgres"
    ],
    "language": "plpgsql",
    "volatility": "s",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": true,
    "service_role_execute": false,
    "body_sha256": [
      "0611c327b6a56685386c231c39fa495e5380d602e27523a47ad48802ab236b15",
      "a918884297266071d5f4f01cace7e1aaa3b6b250404ab7abafd8cbc2f31443f3"
    ],
    "source": "supabase/controlled/20260816120000_workspace_member_data_boundary.sql"
  }
]
);

// Stripe billing ledger, AI credit and package purchase. The SQL files build on
// each other, so only the states below exist: nothing, or every stage up to one
// point, each complete and exactly attested. All functions are closed to anon
// and authenticated; the two ledger helpers are closed to service_role as well.
export const REVIEWED_CAPACITY_DEFINER_PROFILE = Object.freeze(
[
  {
    "stage": "ledger",
    "name": "apply_workspace_stripe_billing_event",
    "identity_arguments": "p_signature_verified boolean, p_projection_enabled boolean, p_event_id text, p_event_created_at bigint, p_event_type text, p_event_stream text, p_binding_mode text, p_workspace_id_candidate uuid, p_workspace_candidate_conflict boolean, p_customer_id text, p_subscription_id text, p_checkout_session_id text, p_payment_intent_id text, p_invoice_id text, p_charge_id text, p_refund_id text, p_dispute_id text, p_tax_id text, p_payload_fingerprint text, p_projection jsonb",
    "result": "TABLE(result_status text, result_reason text, result_workspace_id uuid, result_revision bigint)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "168796844241855923387923ecbb3966d5b276de52f3ead449348cecc7ced1a4",
      "59d9389658f797f711fa77f283b635ffa6c7ceb16f91325522c437d14237330b"
    ],
    "source": "supabase/controlled/20260816210000_workspace_stripe_billing_event_ledger.sql"
  },
  {
    "stage": "ledger",
    "name": "apply_workspace_stripe_billing_projection",
    "identity_arguments": "p_workspace_id uuid, p_projection jsonb",
    "result": "void",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp"
    ],
    "executors": [
      "postgres"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": false,
    "body_sha256": [
      "74b3263bb60a169bcae58a47d40636516be4ad87bb653a91693bca1e8ff3a52b",
      "e8a552e775a53c44c49f71b02a09a7af97cc07e5de32819e0d46b397ea27dc23"
    ],
    "source": "supabase/controlled/20260816210000_workspace_stripe_billing_event_ledger.sql"
  },
  {
    "stage": "ledger",
    "name": "mark_workspace_stripe_billing_reconciliation",
    "identity_arguments": "p_workspace_id uuid",
    "result": "void",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp"
    ],
    "executors": [
      "postgres"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": false,
    "body_sha256": [
      "11a56b37595e03967263a658e8752611d3239022661b6bd2a0573cc7e9d00478",
      "64fc3ca949326bd9849dba5ebd41d14f5f1bacea8b8d84e12ea519fbe6fa43de"
    ],
    "source": "supabase/controlled/20260816210000_workspace_stripe_billing_event_ledger.sql"
  },
  {
    "stage": "ledger",
    "name": "reconcile_workspace_stripe_billing_projection",
    "identity_arguments": "p_workspace_id uuid, p_event_stream text, p_stripe_request_id text, p_snapshot_observed_at timestamp with time zone, p_snapshot_fingerprint text, p_expected_revision bigint, p_customer_id text, p_subscription_id text, p_projection jsonb, p_resolved_event_ids text[], p_object_bindings jsonb",
    "result": "TABLE(result_status text, result_revision bigint)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "0036f8ae72270020e37fccf12bdf79c2bd89dde30623caa4421781b9af6138df",
      "868a07f91840f1e91e40dc0ff2c3af581238e80ac84a312961982f1ce9829fa9"
    ],
    "source": "supabase/controlled/20260816210000_workspace_stripe_billing_event_ledger.sql"
  },
  {
    "stage": "credit",
    "name": "admin_get_ai_capacity_policy",
    "identity_arguments": "",
    "result": "TABLE(global_capacity_enabled boolean, emergency_spend_freeze boolean, top_up_sales_enabled boolean, package_99_sales_enabled boolean, package_199_sales_enabled boolean, package_312_sales_enabled boolean, fast_enabled boolean, balanced_enabled boolean, premium_enabled boolean, package_99_budget_eur_microcents bigint, package_199_budget_eur_microcents bigint, package_312_budget_eur_microcents bigint, revision bigint, updated_at timestamp with time zone)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp",
      "row_security=off"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "sql",
    "volatility": "s",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "5a51b48cb0ae1db2b7d004d69c3a61d51bf601e9aae70ca503337f0125ee5032",
      "bdcdd96ccce81fa3c533d28d1987d4c921bb1f275dd5ed8fed9968c61383482e"
    ],
    "source": "supabase/controlled/ai_capacity_billing_v2.sql"
  },
  {
    "stage": "credit",
    "name": "admin_update_ai_capacity_policy",
    "identity_arguments": "p_admin_user_id uuid, p_admin_email text, p_expected_revision bigint, p_global_capacity_enabled boolean, p_emergency_spend_freeze boolean, p_top_up_sales_enabled boolean, p_package_99_sales_enabled boolean, p_package_199_sales_enabled boolean, p_package_312_sales_enabled boolean, p_fast_enabled boolean, p_balanced_enabled boolean, p_premium_enabled boolean, p_package_99_budget_eur_microcents bigint, p_package_199_budget_eur_microcents bigint, p_package_312_budget_eur_microcents bigint",
    "result": "bigint",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp",
      "row_security=off"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "7f666ccf2aba5e14c7ec637bfc7c821c8ac4504b9a9c34a5b5db0b78d2cbc4bb",
      "d50c5341f736c60014c3e97816c8f4ef6656b9cb88385f867d278d9203ed1107"
    ],
    "source": "supabase/controlled/ai_capacity_billing_v2.sql"
  },
  {
    "stage": "credit",
    "name": "ai_capacity_balance_snapshot",
    "identity_arguments": "p_workspace_id uuid",
    "result": "TABLE(total_granted_eur_microcents bigint, consumed_eur_microcents bigint, held_eur_microcents bigint, available_eur_microcents bigint, remaining_percent integer, has_capacity_history boolean)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp",
      "row_security=off"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "sql",
    "volatility": "s",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "4dd90eb6d46db6e2532d93304de509f6ed0b7a4c5a8f4c0ae47be4372298a891",
      "c493ac97c3450ed7c42f83784083863e6486849de6c31f4518153e2cc6984e96"
    ],
    "source": "supabase/controlled/ai_capacity_reserve_settle.sql"
  },
  {
    "stage": "credit",
    "name": "ai_capacity_grant_credit",
    "identity_arguments": "p_workspace_id uuid, p_grant_kind text, p_grant_key text, p_package_id text, p_billing_period_key text, p_period_start timestamp with time zone, p_period_end timestamp with time zone, p_expires_at timestamp with time zone, p_granted_eur_microcents bigint, p_metadata jsonb",
    "result": "uuid",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp",
      "row_security=off"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 1,
    "defaults": "'{}'::jsonb",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "5196a117c7984eacd644e6a5dcd23cc16859bc62591dfa7aca4d504b92fcdc10",
      "68796c41f518a6ba504554dad703c9829b439aad2ac4f6a3b8598325ce2fba1c"
    ],
    "source": "supabase/controlled/ai_capacity_reserve_settle.sql"
  },
  {
    "stage": "credit",
    "name": "ai_capacity_mark_indeterminate",
    "identity_arguments": "p_reservation_id uuid, p_reason text",
    "result": "TABLE(reservation_id uuid, state text)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp",
      "row_security=off"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "0f636f38fb41bf174ab1890404961c955f47deddfd17d1e5c345edda04358fdc",
      "47d6068b45373140ad5d4bec65541d1ad9b13128de71d3c116645e94431bf3a6"
    ],
    "source": "supabase/controlled/ai_capacity_reserve_settle.sql"
  },
  {
    "stage": "credit",
    "name": "ai_capacity_release",
    "identity_arguments": "p_reservation_id uuid, p_reason text",
    "result": "TABLE(reservation_id uuid, state text, released_eur_microcents bigint)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp",
      "row_security=off"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "b149d01a7ec54b46f0ce39ead26a36323411e0a320350f19ad96d46125cc5a68",
      "bcc26e9cd8beaa107319e592f530b5e69e94ceea8b8814b9fe4f50503c049608"
    ],
    "source": "supabase/controlled/ai_capacity_reserve_settle.sql"
  },
  {
    "stage": "credit",
    "name": "ai_capacity_reserve",
    "identity_arguments": "p_workspace_id uuid, p_generation_key text, p_billing_period_key text, p_package_id text, p_quality_mode text, p_reserved_eur_microcents bigint, p_expected_policy_revision bigint, p_expected_entitlement_revision bigint, p_provider text, p_model text, p_pricing_version text, p_fx_version text, p_metadata jsonb",
    "result": "TABLE(reservation_id uuid, reserved_eur_microcents bigint, state text, created boolean)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp",
      "row_security=off"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 1,
    "defaults": "'{}'::jsonb",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "62fcc3dc6e1129cf24c81716400687901d153eefd0b1ddbe10333217867bee86",
      "c6dfa61f113beab00065dd111dbe182695856c320da15cad2a4b79ac34580f52"
    ],
    "source": "supabase/controlled/ai_capacity_reserve_settle.sql"
  },
  {
    "stage": "credit",
    "name": "ai_capacity_reverse_purchase",
    "identity_arguments": "p_workspace_id uuid, p_grant_key text, p_reversal_key text, p_reason text, p_metadata jsonb",
    "result": "bigint",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp",
      "row_security=off"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 1,
    "defaults": "'{}'::jsonb",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "de612e3ba356daaf36f238559cb63cdd48d3cdd5988621f35187d9c20d6b2e3b",
      "f83751b8e9bbbcfd9360233d250ab5810d9d375d5643e6bad7adaf96a761c615"
    ],
    "source": "supabase/controlled/ai_capacity_reserve_settle.sql"
  },
  {
    "stage": "credit",
    "name": "ai_capacity_settle",
    "identity_arguments": "p_reservation_id uuid, p_actual_eur_microcents bigint, p_provider text, p_model text, p_input_tokens bigint, p_cached_input_tokens bigint, p_cache_write_tokens bigint, p_output_tokens bigint, p_reasoning_tokens bigint, p_pricing_version text, p_fx_version text, p_metadata jsonb",
    "result": "TABLE(reservation_id uuid, state text, settled_eur_microcents bigint, released_eur_microcents bigint)",
    "owner": "postgres",
    "config": [
      "search_path=pg_catalog, public, pg_temp",
      "row_security=off"
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 1,
    "defaults": "'{}'::jsonb",
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "39f2d470ccb3f1b31726d46120b52bd73263ce252ebf5b687bc9f29e71c73ba5",
      "94299df3812c4222c1fa81adbec54884e05501c51885b9d820b70c41aa2ee225"
    ],
    "source": "supabase/controlled/ai_capacity_reserve_settle.sql"
  },
  {
    "stage": "credit",
    "name": "sync_ai_capacity_entitlement",
    "identity_arguments": "p_snapshot text, p_envelope text, p_expected_revision bigint",
    "result": "bigint",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "4fe3f6aab9fa945fed8e335e8ce1bc63921643b8948cb969f9ee6c2187edf7b7",
      "bb8df7489b6814722d5c0b224368662b198c078c3ebf9921eda536b3ec5ccefe"
    ],
    "source": "supabase/controlled/ai_capacity_entitlement_writer.sql"
  },
  {
    "stage": "checkout",
    "name": "read_ai_capacity_checkout_contract",
    "identity_arguments": "p_workspace_id uuid, p_owner_user_id uuid",
    "result": "TABLE(package_id text, price_id text, eligible boolean)",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "sql",
    "volatility": "s",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": true,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "0f01f046db412f296d51028341a3868e3eb643af065666be241366588caa5dbc",
      "1018fb389135266f955a001b3dad4a4e2cacd87bda29c53485a0f5b9db1f163c"
    ],
    "source": "supabase/controlled/ai_capacity_checkout_contracts.sql"
  },
  {
    "stage": "purchase",
    "name": "capacity_checkout_session",
    "identity_arguments": "p_user uuid, p_workspace uuid, p_session text, p_admitted_until timestamp with time zone",
    "result": "text",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "14f681963388bd61c8ceefc7948f6e86918c0f7cda114f9c7ad026689778993b",
      "30ec2de3f9e5a4baba8e5df65a986c2eb74ef7a2d48e6b1a6d084067a30c8868"
    ],
    "source": "supabase/controlled/ai_capacity_sandbox_customer_chain.sql"
  },
  {
    "stage": "purchase",
    "name": "capacity_sandbox_package_change",
    "identity_arguments": "p_workspace uuid, p_user uuid, p_action text, p_price text, p_request uuid, p_schedule text",
    "result": "jsonb",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "b77affd287b512b2f080555dd44176858a1551603e9984505452720345fefd71",
      "ed8a67364815044b5b5cb5e35c8e6eb77c2f2ed145a692e4fe44a9456fe0bcb1"
    ],
    "source": "supabase/controlled/ai_capacity_sandbox_customer_chain.sql"
  },
  {
    "stage": "purchase",
    "name": "finish_capacity_sandbox_billing",
    "identity_arguments": "p_snapshot text, p_envelope text",
    "result": "bigint",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "95ddf91a64ce715ccb353a1c2f496b42e5da7a335fa94c444f406852ac975491",
      "fd6fa645797fa9adf0aac856a164159c4c8d9d1d7035357154a180740ba4081d"
    ],
    "source": "supabase/controlled/ai_capacity_sandbox_customer_chain.sql"
  },
  {
    "stage": "purchase",
    "name": "prepare_capacity_sandbox_workspace",
    "identity_arguments": "p_user uuid, p_name text, p_package text, p_price text, p_terms text, p_released_session text",
    "result": "uuid",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "b2ffcfdfc439211be42f83bffaa017d9d8aa098ee78ec9fd79df1b9b07c44e42",
      "e818cdeff0e9f63763915fc2e99ef6387ed58ab1a59ccb89aff8637d885485ba"
    ],
    "source": "supabase/controlled/ai_capacity_sandbox_customer_chain.sql"
  },
  {
    "stage": "purchase",
    "name": "read_capacity_sandbox_billing_context",
    "identity_arguments": "p_workspace uuid, p_customer text, p_subscription text, p_references jsonb",
    "result": "jsonb",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "s",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "1504e64e8d27855f0c417007e31d8ce23ac4af0964debdad41eae27474026a74",
      "24ba02bf67a7f800374349779330401eea489978631af73395bf06fa39db9d2a"
    ],
    "source": "supabase/controlled/ai_capacity_sandbox_customer_chain.sql"
  },
  {
    "stage": "repurchase",
    "name": "is_released_capacity_purchase",
    "identity_arguments": "p_customer text, p_subscription text",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "sql",
    "volatility": "s",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "12607ab08ceec0cead2bb0210df6baf0f585d96bc0548b41a60bb0ebdf78a053",
      "6824f50ec9e7e7e10f3f5f6bc32484b285ccf9abb30c185102937b142a290578"
    ],
    "source": "supabase/controlled/20270102120000_capacity_repurchase.sql"
  },
  {
    "stage": "repurchase",
    "name": "release_refunded_capacity_purchase",
    "identity_arguments": "p_workspace uuid, p_customer text, p_subscription text",
    "result": "boolean",
    "owner": "postgres",
    "config": [
      "search_path=\"\""
    ],
    "executors": [
      "postgres",
      "service_role"
    ],
    "language": "plpgsql",
    "volatility": "v",
    "strict": false,
    "leakproof": false,
    "parallel": "u",
    "kind": "f",
    "returns_set": false,
    "default_count": 0,
    "defaults": null,
    "anon_execute": false,
    "authenticated_execute": false,
    "service_role_execute": true,
    "body_sha256": [
      "2a2656c26fe4d2e080d8db1fe0bac9fa065e76df3394acea0ca723c2dab14329",
      "9b602ced52f4724ff4b77dedf5a80f1b848076c212573ce9c37020accc94eb07"
    ],
    "source": "supabase/controlled/20270102120000_capacity_repurchase.sql"
  }
]
);
// The two triggers that protect a purchase, from the stage that installs them.
// Their functions are owner-only, no definers and plain plpgsql without arguments.
const REVIEWED_CAPACITY_TRIGGERS = Object.freeze(
[
  {
    "stage": "purchase",
    "name": "guard_capacity_sandbox_billing",
    "trigger_table": "workspaces",
    "trigger_type": 19,
    "trigger_columns": [
      "billing_status",
      "workspace_access_mode",
      "billing_current_period_end_at",
      "stripe_customer_id",
      "stripe_subscription_id",
      "last_invoice_id",
      "last_invoice_status",
      "billing_last_payment_at",
      "test_access_flags"
    ],
    "body_sha256": [
      "8132c1b4fbadfdfa2be82a89192a9670422bb01de1c44fd5fbef6bd234ff13d4",
      "d2137528b8cba3cd7b4123cb51e44c912c7d068042b311c180338861c4dac255"
    ],
    "source": "supabase/controlled/ai_capacity_sandbox_customer_chain.sql"
  },
  {
    "stage": "repurchase",
    "name": "settle_released_capacity_event",
    "trigger_table": "workspace_stripe_billing_events",
    "trigger_type": 7,
    "trigger_columns": [],
    "body_sha256": [
      "73356e7a056a72f1a64e9261cf65689a7583ca03589f74c36e502cd6e9621b6d",
      "f12d3301624393675e40f0c142cf148d601fde30642fb4eacf0457c94b3b3276"
    ],
    "source": "supabase/controlled/20270102120000_capacity_repurchase.sql"
  }
]
);
const CAPACITY_DEFINER_STAGES = Object.freeze(["ledger", "credit", "checkout", "purchase", "repurchase"]);
const CAPACITY_DEFINER_STATES = Object.freeze([-1, 0, 1, 2, 3, 4].map((last) => {
  const installed = REVIEWED_CAPACITY_DEFINER_PROFILE.filter(({ stage }) => CAPACITY_DEFINER_STAGES.indexOf(stage) <= last);
  return Object.freeze({
    total: installed.length,
    restricted: installed.filter(({ service_role_execute: restricted }) => restricted).length,
    stages: Object.freeze(CAPACITY_DEFINER_STAGES.map((stage) => installed.filter((entry) => entry.stage === stage).length)),
    triggers: Object.freeze(CAPACITY_DEFINER_STAGES.map((stage, index) =>
      index <= last ? REVIEWED_CAPACITY_TRIGGERS.filter((entry) => entry.stage === stage).length : 0)),
  });
}));

const SCHEMA_VERSION = 2;
const CANONICALIZATION = "postgresql-17-acl-json-array-hex-v2";
const SHA256 = /^[0-9a-f]{64}$/u;
const SNAPSHOT_ID = /^[0-9A-F]{8}-[0-9A-F]{8}-[1-9][0-9]*$/u;
const SAFE_ROLE = /^[^\u0000-\u001f\u007f]{1,63}$/u;
const SAFE_TOC_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_$-]{0,62}$/u;
const SAFE_EXTENSION_VERSION = /^[^\s\u0000-\u001f\u007f]{1,128}$/u;
const MAX_ROLE_BYTES = 63;
const MAX_REQUIRED_ROLES = 4096;
const MAX_REQUIRED_EXTENSIONS = 256;
const MAX_EXTENSION_VERSION_BYTES = 128;
const MAX_RECORD_COUNT = 1_000_000;
const MAX_ROLE_RECORD_COUNT = 100_000;
const MAX_DATABASE_CONTAINER_RECORD_COUNT = 100_000;
const MAX_EXTENSION_RECORD_COUNT = 100_000;
const MAX_GRANT_TUPLE_COUNT = 20_000_000;
const MAX_PROCESS_OUTPUT_BYTES = 256 * 1024;
const INITIAL_QUERY_TIMEOUT_MS = 60_000;
const CLOSE_TIMEOUT_MS = 10_000;
const CORE_TABLE_APP_GRANT_TUPLE_COUNT = 120;
const HARDENED_CORE_TABLE_APP_GRANT_TUPLE_COUNT = 116;
const ACCEPTED_CORE_TABLE_APP_GRANT_TUPLE_COUNTS = new Set([
  CORE_TABLE_APP_GRANT_TUPLE_COUNT,
  HARDENED_CORE_TABLE_APP_GRANT_TUPLE_COUNT,
]);
// Base generation 12, 13 or 29; plus 0, 4 or 5 WhatsApp functions; plus 0 or 1
// account deletion function; plus 0 or 1 account workspace function; plus the
// functions of one Capacity state (trigger, authenticated and owner-only
// functions are not counted here).
const restrictedFunctionCounts = (bases) => Object.freeze([...new Set(
  bases.flatMap((base) => [0, 4, 5].flatMap((whatsapp) => [0, 1, 2].flatMap((others) =>
    CAPACITY_DEFINER_STATES.map(({ restricted }) => base + whatsapp + others + restricted)))),
)].sort((left, right) => left - right));
export const HARDENED_RESTRICTED_SECURITY_DEFINER_FUNCTION_COUNTS = restrictedFunctionCounts([29]);
export const ACCEPTED_RESTRICTED_SECURITY_DEFINER_FUNCTION_COUNTS = restrictedFunctionCounts([12, 13, 29]);
// The same pairs of core grants and functions for the protected restore shell.
export const AUTHORIZATION_COUNT_PAIR_PATTERN =
  `(${CORE_TABLE_APP_GRANT_TUPLE_COUNT}\\|(${ACCEPTED_RESTRICTED_SECURITY_DEFINER_FUNCTION_COUNTS.join("|")})|` +
  `${HARDENED_CORE_TABLE_APP_GRANT_TUPLE_COUNT}\\|(${HARDENED_RESTRICTED_SECURITY_DEFINER_FUNCTION_COUNTS.join("|")}))`;
// Which reviewed part a rejected function boundary belongs to, for the log only.
export const SECURITY_DEFINER_BOUNDARY_PARTS = Object.freeze([
  "base", "whatsapp", "account_deletion", "account_workspace", "workspace_member",
  ...CAPACITY_DEFINER_STAGES.map((stage) => `capacity_${stage}`),
]);
const RESTRICTED_SECURITY_DEFINER_FUNCTION_COUNTS = new Set(ACCEPTED_RESTRICTED_SECURITY_DEFINER_FUNCTION_COUNTS);
const MAX_RECEIPT_BYTES = 16 * 1024;
const COMMIT = /^[0-9a-f]{40}$/u;
const FULL_BACKUP_BASENAME = /^fanmind-full-\d{13}\.tar\.gz\.age$/u;
const FULL_RECEIPT_V2_KEYS = Object.freeze([
  "schemaVersion",
  "createdAt",
  "sourceArtifactBasename",
  "outerSha256",
  "productionCommit",
  "databasePartEncryptedSha256",
  "databaseDumpSha256",
  "databaseAuthorizationContractVersion",
  "databaseAuthorizationFingerprintSha256",
  "databaseAuthorizationRecordCount",
  "databaseAuthorizationGrantTupleCount",
  "databaseAuthorizationRequiredRoles",
  "databaseAuthorizationRequiredRolesSha256",
  "databaseAuthorizationRoleFingerprintSha256",
  "databaseAuthorizationRoleRecordCount",
  "databaseAuthorizationContainerFingerprintSha256",
  "databaseAuthorizationContainerRecordCount",
  "databaseAuthorizationRequiredExtensions",
  "databaseAuthorizationRequiredExtensionsSha256",
  "databaseAuthorizationExtensionFingerprintSha256",
  "databaseAuthorizationExtensionRecordCount",
  "databaseCoreTableAppGrantTupleCount",
  "databaseRestrictedSecurityDefinerFunctionCount",
  "databaseAclTocEntryCount",
  "databaseDefaultAclTocEntryCount",
  "databaseAclTocSha256",
  "databasePrivilegesArchived",
  "databaseOwnershipArchived",
  "verifier",
].sort());

const PSQL_ARGS = Object.freeze([
  "--no-psqlrc",
  "--no-align",
  "--tuples-only",
  "--quiet",
  "--set",
  "ON_ERROR_STOP=1",
  "--no-password",
]);
const ALLOWED_LIBPQ_ENVIRONMENT = Object.freeze([
  "PGPASSFILE",
  "PGSSLMODE",
  "PGSSLROOTCERT",
  "PGGSSENCMODE",
  "PGCONNECT_TIMEOUT",
]);

const DATABASE_CONTAINER_CTES_SQL = String.raw`
current_database_definition as (
  select
    database_definition.oid,
    database_definition.datdba,
    database_definition.encoding,
    database_definition.datlocprovider,
    database_definition.datcollate,
    database_definition.datctype,
    database_definition.datlocale,
    database_definition.daticurules,
    database_definition.datcollversion,
    pg_catalog.pg_database_collation_actual_version(
      database_definition.oid
    ) as actual_collversion,
    database_definition.dattablespace,
    database_definition.datconnlimit,
    database_definition.datallowconn,
    database_definition.datistemplate,
    database_definition.datacl
  from pg_catalog.pg_database as database_definition
  where database_definition.datname = pg_catalog.current_database()
),
current_database_acl as (
  select
    privilege.grantee as grantee_oid,
    privilege.grantor as grantor_oid,
    case
      when privilege.grantee = 0 then 'PUBLIC'
      else grantee_role.rolname
    end as grantee_name,
    grantor_role.rolname as grantor_name,
    privilege.privilege_type,
    privilege.is_grantable
  from current_database_definition as database_definition
  cross join lateral pg_catalog.aclexplode(
    nullif(coalesce(
      database_definition.datacl,
      pg_catalog.acldefault('d'::"char", database_definition.datdba)
    ), '{}'::pg_catalog.aclitem[])
  ) as privilege
  left join pg_catalog.pg_roles as grantee_role
    on grantee_role.oid = privilege.grantee
   and privilege.grantee <> 0
  left join pg_catalog.pg_roles as grantor_role
    on grantor_role.oid = privilege.grantor
),
current_database_role_settings as (
  select
    setting.setrole as role_oid,
    case
      when setting.setrole = 0 then 'PUBLIC'
      else setting_role.rolname
    end as role_name,
    coalesce((
      select pg_catalog.jsonb_agg(
        configuration.setting
        order by configuration.setting collate "C"
      )
      from pg_catalog.unnest(setting.setconfig)
        as configuration(setting)
    ), '[]'::pg_catalog.jsonb) as settings
  from pg_catalog.pg_db_role_setting as setting
  join current_database_definition as database_definition
    on database_definition.oid = setting.setdatabase
  left join pg_catalog.pg_roles as setting_role
    on setting_role.oid = setting.setrole
   and setting.setrole <> 0
),
database_container_records as (
  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        '${CANONICALIZATION}',
        'database_container',
        'profile',
        owner_role.rolname,
        pg_catalog.jsonb_build_array(
          pg_catalog.pg_encoding_to_char(database_definition.encoding),
          database_definition.datlocprovider::text,
          database_definition.datcollate,
          database_definition.datctype,
          database_definition.datlocale,
          database_definition.daticurules,
          database_definition.datcollversion,
          database_definition.actual_collversion,
          tablespace.spcname,
          database_definition.datconnlimit,
          database_definition.datallowconn,
          database_definition.datistemplate
        )
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex
  from current_database_definition as database_definition
  left join pg_catalog.pg_roles as owner_role
    on owner_role.oid = database_definition.datdba
  left join pg_catalog.pg_tablespace as tablespace
    on tablespace.oid = database_definition.dattablespace

  union all

  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        '${CANONICALIZATION}',
        'database_container',
        'acl',
        database_acl.grantee_name,
        database_acl.grantor_name,
        database_acl.privilege_type,
        database_acl.is_grantable
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex
  from current_database_acl as database_acl

  union all

  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        '${CANONICALIZATION}',
        'database_container',
        'role_setting',
        role_setting.role_name,
        role_setting.settings
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex
  from current_database_role_settings as role_setting
),
database_container_payload as (
  select
    count(*)::integer as record_count,
    coalesce(
      pg_catalog.string_agg(
        record_hex,
        E'\n'
        order by record_hex collate "C"
      ) || E'\n',
      ''
    ) as payload_text
  from database_container_records
),
database_container_invariants as (
  select count(*)::integer as violation_count
  from current_database_definition as database_definition
  where database_definition.actual_collversion is distinct from
        database_definition.datcollversion
)`;

/*
 * This is the package-level extension contract that can be proved before a
 * restore.  Current ACL deltas remain part of the main authorization
 * fingerprint; this payload binds the installed package baseline that those
 * pg_dump ACL statements assume: exact extension metadata, configuration
 * table addresses/conditions, member identities, member owners and initial
 * privileges from pg_init_privs.
 */
const EXTENSION_CONTRACT_CTES_SQL = String.raw`
extension_contract_extensions as (
  select
    extension.oid,
    extension.extname,
    extension.extversion,
    extension.extnamespace,
    namespace.nspname as schema_name,
    namespace.nspowner as schema_owner_oid,
    schema_owner.rolname as schema_owner_name,
    extension.extowner,
    owner_role.rolname as owner_name,
    extension.extrelocatable,
    extension.extconfig,
    extension.extcondition,
    (
      namespace.nspname <> 'public'
      and namespace.nspname <> 'information_schema'
      and namespace.nspname !~ '^pg_'
      and not exists (
        select 1
        from pg_catalog.pg_depend as schema_dependency
        where schema_dependency.classid =
              'pg_catalog.pg_namespace'::pg_catalog.regclass
          and schema_dependency.objid = namespace.oid
          and schema_dependency.objsubid = 0
          and schema_dependency.refclassid =
              'pg_catalog.pg_extension'::pg_catalog.regclass
          and schema_dependency.deptype = 'e'
      )
    ) as schema_definition_archived
  from pg_catalog.pg_extension as extension
  left join pg_catalog.pg_namespace as namespace
    on namespace.oid = extension.extnamespace
  left join pg_catalog.pg_roles as owner_role
    on owner_role.oid = extension.extowner
  left join pg_catalog.pg_roles as schema_owner
    on schema_owner.oid = namespace.nspowner
),
extension_contract_direct_members as (
  select
    extension.extname,
    dependency.classid,
    dependency.objid,
    dependency.objsubid
  from extension_contract_extensions as extension
  join pg_catalog.pg_depend as dependency
    on dependency.refclassid =
       'pg_catalog.pg_extension'::pg_catalog.regclass
   and dependency.refobjid = extension.oid
   and dependency.deptype = 'e'
),
extension_contract_member_addresses(
  extname,
  classid,
  objid,
  objsubid
) as (
  select
    direct_member.extname,
    direct_member.classid,
    direct_member.objid,
    direct_member.objsubid
  from extension_contract_direct_members as direct_member

  union

  select
    parent_member.extname,
    derived_dependency.classid,
    derived_dependency.objid,
    derived_dependency.objsubid
  from extension_contract_member_addresses as parent_member
  join pg_catalog.pg_depend as derived_dependency
    on derived_dependency.refclassid = parent_member.classid
   and derived_dependency.refobjid = parent_member.objid
   and (
     parent_member.objsubid = 0
     or derived_dependency.refobjsubid = parent_member.objsubid
   )
   and derived_dependency.deptype in ('i', 'a', 'P', 'S')
),
extension_contract_members as (
  select
    member_address.extname,
    member_address.classid,
    member_address.objid,
    member_address.objsubid,
    exists (
      select 1
      from extension_contract_direct_members as direct_member
      where direct_member.extname = member_address.extname
        and direct_member.classid = member_address.classid
        and direct_member.objid = member_address.objid
        and direct_member.objsubid = member_address.objsubid
    ) as direct_member,
    class_namespace.nspname as catalog_schema_name,
    class_relation.relname as catalog_name,
    identified.object_type,
    case
      when toast_parent.oid is not null then toast_parent_namespace.nspname
      when toast_index_parent.oid is not null
        then toast_index_parent_namespace.nspname
      else identified.schema_name
    end as schema_name,
    case
      when toast_parent.oid is not null then '<toast-table>'
      when toast_index_parent.oid is not null then '<toast-index>'
      else identified.object_name
    end as object_name,
    case
      when toast_parent.oid is not null then
        'toast table for ' ||
        pg_catalog.quote_ident(toast_parent_namespace.nspname) || '.' ||
        pg_catalog.quote_ident(toast_parent.relname)
      when toast_index_parent.oid is not null then
        'toast index for ' ||
        pg_catalog.quote_ident(toast_index_parent_namespace.nspname) || '.' ||
        pg_catalog.quote_ident(toast_index_parent.relname)
      else identified.object_identity
    end as object_identity,
    case
      when toast_parent.oid is not null then
        pg_catalog.jsonb_build_object(
          'kind', 'toast_table',
          'parentSchema', toast_parent_namespace.nspname,
          'parentName', toast_parent.relname,
          'persistence', member_relation.relpersistence::text,
          'accessMethod', toast_access_method.amname,
          'options', coalesce(pg_catalog.to_jsonb(member_relation.reloptions),
            '[]'::pg_catalog.jsonb),
          'columns', coalesce((
            select pg_catalog.jsonb_agg(
              pg_catalog.jsonb_build_object(
                'number', attribute.attnum,
                'name', attribute.attname,
                'type', pg_catalog.format_type(
                  attribute.atttypid,
                  attribute.atttypmod
                ),
                'notNull', attribute.attnotnull,
                'storage', attribute.attstorage::text,
                'compression', attribute.attcompression::text
              )
              order by attribute.attnum
            )
            from pg_catalog.pg_attribute as attribute
            where attribute.attrelid = member_relation.oid
              and attribute.attnum > 0
              and not attribute.attisdropped
          ), '[]'::pg_catalog.jsonb)
        )
      when toast_index_parent.oid is not null then
        pg_catalog.jsonb_build_object(
          'kind', 'toast_index',
          'parentSchema', toast_index_parent_namespace.nspname,
          'parentName', toast_index_parent.relname,
          'unique', toast_index.indisunique,
          'primary', toast_index.indisprimary,
          'valid', toast_index.indisvalid,
          'ready', toast_index.indisready,
          'live', toast_index.indislive,
          'keyAttributeCount', toast_index.indnkeyatts,
          'attributeCount', toast_index.indnatts,
          'attributeNumbers', toast_index.indkey::text,
          'accessMethod', toast_index_access_method.amname,
          'operatorClasses', coalesce((
            select pg_catalog.jsonb_agg(
              pg_catalog.jsonb_build_array(
                operator_namespace.nspname,
                operator_class.opcname
              )
              order by operator_position.ordinal
            )
            from pg_catalog.unnest(
              toast_index.indclass::pg_catalog.oid[]
            )
              with ordinality as operator_position(opclass_oid, ordinal)
            join pg_catalog.pg_opclass as operator_class
              on operator_class.oid = operator_position.opclass_oid
            join pg_catalog.pg_namespace as operator_namespace
              on operator_namespace.oid = operator_class.opcnamespace
          ), '[]'::pg_catalog.jsonb)
        )
      when member_address.classid =
           'pg_catalog.pg_proc'::pg_catalog.regclass then (
        select pg_catalog.jsonb_build_object(
          'definition', pg_catalog.pg_get_functiondef(object.oid),
          'kind', object.prokind::text,
          'securityDefiner', object.prosecdef,
          'leakproof', object.proleakproof,
          'strict', object.proisstrict,
          'returnsSet', object.proretset,
          'volatility', object.provolatile::text,
          'parallel', object.proparallel::text,
          'argumentCount', object.pronargs,
          'defaultArgumentCount', object.pronargdefaults,
          'returnType', pg_catalog.format_type(object.prorettype, null),
          'source', object.prosrc,
          'binary', object.probin,
          'configuration', coalesce(pg_catalog.to_jsonb(object.proconfig),
            '[]'::pg_catalog.jsonb),
          'cost', object.procost,
          'rows', object.prorows,
          'supportFunction', case
            when object.prosupport = 0 then null
            else object.prosupport::pg_catalog.regprocedure::text
          end
        )
        from pg_catalog.pg_proc as object
        where object.oid = member_address.objid
      )
      when member_address.classid =
           'pg_catalog.pg_class'::pg_catalog.regclass then (
        select pg_catalog.jsonb_build_object(
          'kind', object.relkind::text,
          'persistence', object.relpersistence::text,
          'isPartition', object.relispartition,
          'rowSecurity', object.relrowsecurity,
          'forceRowSecurity', object.relforcerowsecurity,
          'replicaIdentity', object.relreplident::text,
          'accessMethod', access_method.amname,
          'options', coalesce(pg_catalog.to_jsonb(object.reloptions),
            '[]'::pg_catalog.jsonb),
          'hasToast', object.reltoastrelid <> 0,
          'indexDefinition', case
            when object.relkind in ('i', 'I')
              then pg_catalog.pg_get_indexdef(object.oid)
            else null
          end,
          'viewDefinition', case
            when object.relkind in ('v', 'm')
              then pg_catalog.pg_get_viewdef(object.oid, false)
            else null
          end,
          'partitionBound', case
            when object.relispartition
              then pg_catalog.pg_get_expr(object.relpartbound, object.oid, false)
            else null
          end,
          'columns', coalesce((
            select pg_catalog.jsonb_agg(
              pg_catalog.jsonb_build_object(
                'number', attribute.attnum,
                'name', attribute.attname,
                'type', pg_catalog.format_type(
                  attribute.atttypid,
                  attribute.atttypmod
                ),
                'notNull', attribute.attnotnull,
                'hasDefault', attribute.atthasdef,
                'identity', attribute.attidentity::text,
                'generated', attribute.attgenerated::text,
                'collation', case
                  when attribute.attcollation = 0 then null
                  else pg_catalog.concat_ws('.',
                    pg_catalog.quote_ident(collation_namespace.nspname),
                    pg_catalog.quote_ident(collation_definition.collname)
                  )
                end,
                'storage', attribute.attstorage::text,
                'compression', attribute.attcompression::text,
                'statisticsTarget', attribute.attstattarget,
                'options', coalesce(pg_catalog.to_jsonb(attribute.attoptions),
                  '[]'::pg_catalog.jsonb)
              )
              order by attribute.attnum
            )
            from pg_catalog.pg_attribute as attribute
            left join pg_catalog.pg_collation as collation_definition
              on collation_definition.oid = attribute.attcollation
             and attribute.attcollation <> 0
            left join pg_catalog.pg_namespace as collation_namespace
              on collation_namespace.oid =
                 collation_definition.collnamespace
            where attribute.attrelid = object.oid
              and attribute.attnum > 0
              and not attribute.attisdropped
          ), '[]'::pg_catalog.jsonb),
          'sequence', case
            when object.relkind = 'S' then (
              select pg_catalog.jsonb_build_object(
                'type', pg_catalog.format_type(sequence.seqtypid, null),
                'start', sequence.seqstart,
                'increment', sequence.seqincrement,
                'maximum', sequence.seqmax,
                'minimum', sequence.seqmin,
                'cache', sequence.seqcache,
                'cycle', sequence.seqcycle
              )
              from pg_catalog.pg_sequence as sequence
              where sequence.seqrelid = object.oid
            )
            else null
          end
        )
        from pg_catalog.pg_class as object
        left join pg_catalog.pg_am as access_method
          on access_method.oid = object.relam
        where object.oid = member_address.objid
      )
      when member_address.classid =
           'pg_catalog.pg_type'::pg_catalog.regclass then (
        select pg_catalog.jsonb_build_object(
          'kind', object.typtype::text,
          'category', object.typcategory::text,
          'preferred', object.typispreferred,
          'defined', object.typisdefined,
          'delimiter', object.typdelim::text,
          'length', object.typlen,
          'byValue', object.typbyval,
          'alignment', object.typalign::text,
          'storage', object.typstorage::text,
          'notNull', object.typnotnull,
          'baseType', case
            when object.typbasetype = 0 then null
            else pg_catalog.format_type(object.typbasetype, null)
          end,
          'typeModifier', object.typtypmod,
          'dimensions', object.typndims,
          'collation', case
            when object.typcollation = 0 then null
            else pg_catalog.concat_ws('.',
              pg_catalog.quote_ident(type_collation_namespace.nspname),
              pg_catalog.quote_ident(type_collation.collname)
            )
          end,
          'elementType', case
            when object.typelem = 0 then null
            else pg_catalog.format_type(object.typelem, null)
          end,
          'arrayType', case
            when object.typarray = 0 then null
            else pg_catalog.format_type(object.typarray, null)
          end,
          'relation', case
            when object.typrelid = 0 then null
            else type_relation_identity.object_identity
          end,
          'input', object.typinput::pg_catalog.regprocedure::text,
          'output', object.typoutput::pg_catalog.regprocedure::text,
          'receive', case when object.typreceive = 0 then null
            else object.typreceive::pg_catalog.regprocedure::text end,
          'send', case when object.typsend = 0 then null
            else object.typsend::pg_catalog.regprocedure::text end,
          'modifierInput', case when object.typmodin = 0 then null
            else object.typmodin::pg_catalog.regprocedure::text end,
          'modifierOutput', case when object.typmodout = 0 then null
            else object.typmodout::pg_catalog.regprocedure::text end,
          'analyze', case when object.typanalyze = 0 then null
            else object.typanalyze::pg_catalog.regprocedure::text end,
          'subscript', case when object.typsubscript = 0 then null
            else object.typsubscript::pg_catalog.regprocedure::text end,
          'defaultBinary', case
            when object.typdefaultbin is null then null
            else pg_catalog.pg_get_expr(object.typdefaultbin, 0, false)
          end,
          'defaultText', object.typdefault,
          'enumLabels', coalesce((
            select pg_catalog.jsonb_agg(enum.enumlabel order by enum.enumsortorder)
            from pg_catalog.pg_enum as enum
            where enum.enumtypid = object.oid
          ), '[]'::pg_catalog.jsonb),
          'range', (
            select pg_catalog.jsonb_build_object(
              'subtype', pg_catalog.format_type(range.rngsubtype, null),
              'collation', case when range.rngcollation = 0 then null
                else range.rngcollation::pg_catalog.regcollation::text end,
              'operatorClass', pg_catalog.concat_ws('.',
                pg_catalog.quote_ident(range_operator_namespace.nspname),
                pg_catalog.quote_ident(range_operator_class.opcname)
              ),
              'canonical', case when range.rngcanonical = 0 then null
                else range.rngcanonical::pg_catalog.regprocedure::text end,
              'subtypeDifference', case when range.rngsubdiff = 0 then null
                else range.rngsubdiff::pg_catalog.regprocedure::text end,
              'multirangeType', pg_catalog.format_type(
                range.rngmultitypid,
                null
              )
            )
            from pg_catalog.pg_range as range
            join pg_catalog.pg_opclass as range_operator_class
              on range_operator_class.oid = range.rngsubopc
            join pg_catalog.pg_namespace as range_operator_namespace
              on range_operator_namespace.oid =
                 range_operator_class.opcnamespace
            where range.rngtypid = object.oid
          )
        )
        from pg_catalog.pg_type as object
        left join pg_catalog.pg_collation as type_collation
          on type_collation.oid = object.typcollation
         and object.typcollation <> 0
        left join pg_catalog.pg_namespace as type_collation_namespace
          on type_collation_namespace.oid = type_collation.collnamespace
        left join lateral pg_catalog.pg_identify_object(
          'pg_catalog.pg_class'::pg_catalog.regclass,
          object.typrelid,
          0
        ) as type_relation_identity(
          object_type,
          schema_name,
          object_name,
          object_identity
        ) on object.typrelid <> 0
        where object.oid = member_address.objid
      )
      when member_address.classid =
           'pg_catalog.pg_language'::pg_catalog.regclass then (
        select pg_catalog.jsonb_build_object(
          'isProcedural', object.lanispl,
          'trusted', object.lanpltrusted,
          'callHandler', object.lanplcallfoid::pg_catalog.regprocedure::text,
          'inlineHandler', case when object.laninline = 0 then null
            else object.laninline::pg_catalog.regprocedure::text end,
          'validator', case when object.lanvalidator = 0 then null
            else object.lanvalidator::pg_catalog.regprocedure::text end
        )
        from pg_catalog.pg_language as object
        where object.oid = member_address.objid
      )
      when member_address.classid =
           'pg_catalog.pg_attrdef'::pg_catalog.regclass then (
        select pg_catalog.to_jsonb(pg_catalog.pg_get_expr(
          object.adbin,
          object.adrelid,
          false
        ))
        from pg_catalog.pg_attrdef as object
        where object.oid = member_address.objid
      )
      when member_address.classid =
           'pg_catalog.pg_constraint'::pg_catalog.regclass then (
        select pg_catalog.jsonb_build_object(
          'definition', pg_catalog.pg_get_constraintdef(object.oid, false),
          'validated', object.convalidated,
          'deferrable', object.condeferrable,
          'initiallyDeferred', object.condeferred
        )
        from pg_catalog.pg_constraint as object
        where object.oid = member_address.objid
      )
      when member_address.classid =
           'pg_catalog.pg_rewrite'::pg_catalog.regclass then (
        select pg_catalog.to_jsonb(pg_catalog.pg_get_ruledef(object.oid, false))
        from pg_catalog.pg_rewrite as object
        where object.oid = member_address.objid
      )
      when member_address.classid =
           'pg_catalog.pg_trigger'::pg_catalog.regclass then (
        select pg_catalog.to_jsonb(pg_catalog.pg_get_triggerdef(object.oid, false))
        from pg_catalog.pg_trigger as object
        where object.oid = member_address.objid
      )
      else null::pg_catalog.jsonb
    end as object_definition,
    case member_address.classid
      when 'pg_catalog.pg_namespace'::pg_catalog.regclass then (
        select object.nspowner from pg_catalog.pg_namespace as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_class'::pg_catalog.regclass then (
        select object.relowner from pg_catalog.pg_class as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_proc'::pg_catalog.regclass then (
        select object.proowner from pg_catalog.pg_proc as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_type'::pg_catalog.regclass then (
        select object.typowner from pg_catalog.pg_type as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_collation'::pg_catalog.regclass then (
        select object.collowner from pg_catalog.pg_collation as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_conversion'::pg_catalog.regclass then (
        select object.conowner from pg_catalog.pg_conversion as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_operator'::pg_catalog.regclass then (
        select object.oprowner from pg_catalog.pg_operator as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_opclass'::pg_catalog.regclass then (
        select object.opcowner from pg_catalog.pg_opclass as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_opfamily'::pg_catalog.regclass then (
        select object.opfowner from pg_catalog.pg_opfamily as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_statistic_ext'::pg_catalog.regclass then (
        select object.stxowner from pg_catalog.pg_statistic_ext as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_ts_config'::pg_catalog.regclass then (
        select object.cfgowner from pg_catalog.pg_ts_config as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_ts_dict'::pg_catalog.regclass then (
        select object.dictowner from pg_catalog.pg_ts_dict as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_language'::pg_catalog.regclass then (
        select object.lanowner from pg_catalog.pg_language as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_foreign_data_wrapper'::pg_catalog.regclass then (
        select object.fdwowner from pg_catalog.pg_foreign_data_wrapper as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_foreign_server'::pg_catalog.regclass then (
        select object.srvowner from pg_catalog.pg_foreign_server as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_event_trigger'::pg_catalog.regclass then (
        select object.evtowner from pg_catalog.pg_event_trigger as object
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_policy'::pg_catalog.regclass then (
        select relation.relowner
        from pg_catalog.pg_policy as object
        join pg_catalog.pg_class as relation
          on relation.oid = object.polrelid
        where object.oid = member_address.objid
      )
      when 'pg_catalog.pg_publication'::pg_catalog.regclass then (
        select object.pubowner from pg_catalog.pg_publication as object
        where object.oid = member_address.objid
      )
      else null::pg_catalog.oid
    end as owner_oid,
    member_address.classid in (
      'pg_catalog.pg_namespace'::pg_catalog.regclass,
      'pg_catalog.pg_class'::pg_catalog.regclass,
      'pg_catalog.pg_proc'::pg_catalog.regclass,
      'pg_catalog.pg_type'::pg_catalog.regclass,
      'pg_catalog.pg_collation'::pg_catalog.regclass,
      'pg_catalog.pg_conversion'::pg_catalog.regclass,
      'pg_catalog.pg_operator'::pg_catalog.regclass,
      'pg_catalog.pg_opclass'::pg_catalog.regclass,
      'pg_catalog.pg_opfamily'::pg_catalog.regclass,
      'pg_catalog.pg_statistic_ext'::pg_catalog.regclass,
      'pg_catalog.pg_ts_config'::pg_catalog.regclass,
      'pg_catalog.pg_ts_dict'::pg_catalog.regclass,
      'pg_catalog.pg_language'::pg_catalog.regclass,
      'pg_catalog.pg_foreign_data_wrapper'::pg_catalog.regclass,
      'pg_catalog.pg_foreign_server'::pg_catalog.regclass,
      'pg_catalog.pg_event_trigger'::pg_catalog.regclass,
      'pg_catalog.pg_policy'::pg_catalog.regclass,
      'pg_catalog.pg_publication'::pg_catalog.regclass
    ) as owner_required,
    member_address.classid in (
      'pg_catalog.pg_namespace'::pg_catalog.regclass,
      'pg_catalog.pg_class'::pg_catalog.regclass,
      'pg_catalog.pg_proc'::pg_catalog.regclass,
      'pg_catalog.pg_type'::pg_catalog.regclass,
      'pg_catalog.pg_cast'::pg_catalog.regclass,
      'pg_catalog.pg_collation'::pg_catalog.regclass,
      'pg_catalog.pg_conversion'::pg_catalog.regclass,
      'pg_catalog.pg_event_trigger'::pg_catalog.regclass,
      'pg_catalog.pg_foreign_data_wrapper'::pg_catalog.regclass,
      'pg_catalog.pg_foreign_server'::pg_catalog.regclass,
      'pg_catalog.pg_language'::pg_catalog.regclass,
      'pg_catalog.pg_operator'::pg_catalog.regclass,
      'pg_catalog.pg_opclass'::pg_catalog.regclass,
      'pg_catalog.pg_opfamily'::pg_catalog.regclass,
      'pg_catalog.pg_statistic_ext'::pg_catalog.regclass,
      'pg_catalog.pg_ts_config'::pg_catalog.regclass,
      'pg_catalog.pg_ts_dict'::pg_catalog.regclass,
      'pg_catalog.pg_ts_parser'::pg_catalog.regclass,
      'pg_catalog.pg_ts_template'::pg_catalog.regclass,
      'pg_catalog.pg_transform'::pg_catalog.regclass,
      'pg_catalog.pg_am'::pg_catalog.regclass,
      'pg_catalog.pg_policy'::pg_catalog.regclass,
      'pg_catalog.pg_publication'::pg_catalog.regclass,
      'pg_catalog.pg_publication_namespace'::pg_catalog.regclass,
      'pg_catalog.pg_publication_rel'::pg_catalog.regclass,
      'pg_catalog.pg_attrdef'::pg_catalog.regclass,
      'pg_catalog.pg_constraint'::pg_catalog.regclass,
      'pg_catalog.pg_rewrite'::pg_catalog.regclass,
      'pg_catalog.pg_trigger'::pg_catalog.regclass
    ) as supported_class,
    member_address.classid in (
      'pg_catalog.pg_proc'::pg_catalog.regclass,
      'pg_catalog.pg_class'::pg_catalog.regclass,
      'pg_catalog.pg_type'::pg_catalog.regclass,
      'pg_catalog.pg_language'::pg_catalog.regclass,
      'pg_catalog.pg_attrdef'::pg_catalog.regclass,
      'pg_catalog.pg_constraint'::pg_catalog.regclass,
      'pg_catalog.pg_rewrite'::pg_catalog.regclass,
      'pg_catalog.pg_trigger'::pg_catalog.regclass
    ) as definition_supported
  from extension_contract_member_addresses as member_address
  join pg_catalog.pg_class as class_relation
    on class_relation.oid = member_address.classid
  join pg_catalog.pg_namespace as class_namespace
    on class_namespace.oid = class_relation.relnamespace
  left join pg_catalog.pg_class as member_relation
    on member_address.classid = 'pg_catalog.pg_class'::pg_catalog.regclass
   and member_relation.oid = member_address.objid
  left join pg_catalog.pg_class as toast_parent
    on member_relation.relkind = 't'
   and toast_parent.reltoastrelid = member_relation.oid
  left join pg_catalog.pg_namespace as toast_parent_namespace
    on toast_parent_namespace.oid = toast_parent.relnamespace
  left join pg_catalog.pg_index as toast_index
    on member_relation.relkind in ('i', 'I')
   and toast_index.indexrelid = member_relation.oid
  left join pg_catalog.pg_class as toast_relation
    on toast_relation.oid = toast_index.indrelid
   and toast_relation.relkind = 't'
  left join pg_catalog.pg_class as toast_index_parent
    on toast_index_parent.reltoastrelid = toast_relation.oid
  left join pg_catalog.pg_namespace as toast_index_parent_namespace
    on toast_index_parent_namespace.oid = toast_index_parent.relnamespace
  left join pg_catalog.pg_am as toast_access_method
    on toast_access_method.oid = member_relation.relam
  left join pg_catalog.pg_am as toast_index_access_method
    on toast_index_access_method.oid = member_relation.relam
  cross join lateral pg_catalog.pg_identify_object(
    member_address.classid,
    member_address.objid,
    member_address.objsubid
  ) as identified(
    object_type,
    schema_name,
    object_name,
    object_identity
  )
),
extension_contract_member_materialized as (
  select
    member.*,
    owner_role.rolname as owner_name
  from extension_contract_members as member
  left join pg_catalog.pg_roles as owner_role
    on owner_role.oid = member.owner_oid
),
extension_contract_member_objects as (
  select distinct
    member.extname,
    member.classid,
    member.objid,
    member.catalog_schema_name,
    member.catalog_name
  from extension_contract_members as member
),
extension_contract_initial_privileges as (
  select
    member.extname,
    member.catalog_schema_name,
    member.catalog_name,
    initial_privileges.classoid,
    initial_privileges.objoid,
    initial_privileges.objsubid,
    initial_privileges.privtype,
    initial_privileges.initprivs,
    identified.object_type,
    identified.schema_name,
    identified.object_name,
    identified.object_identity,
    coalesce(initial_acl.entries, '[]'::pg_catalog.jsonb)
      as initial_acl_entries,
    coalesce(initial_acl.unresolved_role_count, 0)::integer
      as unresolved_initial_acl_role_count
  from extension_contract_member_objects as member
  join pg_catalog.pg_init_privs as initial_privileges
    on initial_privileges.classoid = member.classid
   and initial_privileges.objoid = member.objid
  cross join lateral pg_catalog.pg_identify_object(
    initial_privileges.classoid,
    initial_privileges.objoid,
    initial_privileges.objsubid
  ) as identified(
    object_type,
    schema_name,
    object_name,
    object_identity
  )
  left join lateral (
    select
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_array(
          case
            when privilege.grantee = 0 then 'PUBLIC'
            else grantee_role.rolname
          end,
          grantor_role.rolname,
          privilege.privilege_type,
          privilege.is_grantable
        )
        order by
          (case
            when privilege.grantee = 0 then 'PUBLIC'
            else grantee_role.rolname
          end) collate "C",
          grantor_role.rolname collate "C",
          privilege.privilege_type collate "C",
          privilege.is_grantable
      ) as entries,
      count(*) filter (
        where (privilege.grantee <> 0 and grantee_role.oid is null)
           or grantor_role.oid is null
      ) as unresolved_role_count
    from pg_catalog.aclexplode(
      nullif(initial_privileges.initprivs, '{}'::pg_catalog.aclitem[])
    ) as privilege
    left join pg_catalog.pg_roles as grantee_role
      on grantee_role.oid = privilege.grantee
     and privilege.grantee <> 0
    left join pg_catalog.pg_roles as grantor_role
      on grantor_role.oid = privilege.grantor
  ) as initial_acl on true
),
extension_contract_metadata_records as (
  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        '${CANONICALIZATION}',
        'extension',
        extension.extname,
        extension.extversion,
        extension.schema_name,
        extension.schema_owner_name,
        extension.schema_definition_archived,
        extension.owner_name,
        extension.extrelocatable,
        extension.extconfig is null,
        extension.extcondition is null,
        coalesce(pg_catalog.cardinality(extension.extconfig), 0),
        coalesce(pg_catalog.cardinality(extension.extcondition), 0)
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex
  from extension_contract_extensions as extension
),
extension_contract_config_records as (
  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        '${CANONICALIZATION}',
        'extension_config',
        extension.extname,
        configuration.ordinal,
        namespace.nspname,
        relation.relname,
        relation.relkind::text,
        extension.extcondition[configuration.ordinal]
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex,
  (namespace.oid is null or relation.oid is null) as unresolved
  from extension_contract_extensions as extension
  cross join lateral pg_catalog.generate_subscripts(
    extension.extconfig,
    1
  ) as configuration(ordinal)
  left join pg_catalog.pg_class as relation
    on relation.oid = extension.extconfig[configuration.ordinal]
  left join pg_catalog.pg_namespace as namespace
    on namespace.oid = relation.relnamespace
),
extension_contract_member_records as (
  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        '${CANONICALIZATION}',
        'extension_member',
        member.extname,
        member.direct_member,
        member.catalog_schema_name,
        member.catalog_name,
        member.objsubid,
        member.object_type,
        member.schema_name,
        member.object_name,
        member.object_identity,
        member.owner_name,
        member.object_definition
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex
  from extension_contract_member_materialized as member
),
extension_contract_initial_privilege_records as (
  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        '${CANONICALIZATION}',
        'extension_member_initial_acl',
        initial_privilege.extname,
        initial_privilege.catalog_schema_name,
        initial_privilege.catalog_name,
        initial_privilege.objsubid,
        initial_privilege.object_type,
        initial_privilege.schema_name,
        initial_privilege.object_name,
        initial_privilege.object_identity,
        initial_privilege.privtype::text,
        initial_privilege.initial_acl_entries
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex
  from extension_contract_initial_privileges as initial_privilege
),
extension_contract_records as (
  select record_hex from extension_contract_metadata_records
  union all
  select record_hex from extension_contract_config_records
  union all
  select record_hex from extension_contract_member_records
  union all
  select record_hex from extension_contract_initial_privilege_records
),
extension_contract_payload as (
  select
    count(*)::integer as record_count,
    coalesce(
      pg_catalog.string_agg(
        record_hex,
        E'\n'
        order by record_hex collate "C"
      ) || E'\n',
      ''
    ) as payload_text
  from extension_contract_records
),
required_extensions as (
  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'name', extension.extname,
        'version', extension.extversion,
        'schema', extension.schema_name,
        'schemaOwner', extension.schema_owner_name,
        'schemaDefinitionArchived',
          extension.schema_definition_archived,
        'owner', extension.owner_name,
        'relocatable', extension.extrelocatable
      )
      order by extension.extname collate "C"
    ),
    '[]'::pg_catalog.jsonb
  ) as descriptors
  from extension_contract_extensions as extension
),
extension_contract_invariants as (
  select (
    (select count(*) from extension_contract_extensions as extension
      where extension.schema_name is null
         or extension.schema_owner_name is null
         or extension.owner_name is null
         or extension.extversion is null
         or pg_catalog.cardinality(extension.extconfig)
            is distinct from
            pg_catalog.cardinality(extension.extcondition))
    + (select count(*) from extension_contract_member_materialized as member
       where not member.supported_class
          or not member.definition_supported
          or (member.owner_required and member.owner_name is null)
          or member.object_type is null
          or member.object_identity is null
          or member.object_definition is null)
    + (select count(*)
       from (
         select member.classid, member.objid, member.objsubid
         from extension_contract_member_addresses as member
         group by member.classid, member.objid, member.objsubid
         having count(distinct member.extname) <> 1
       ) as multiply_claimed_member)
    + (select count(*) from extension_contract_initial_privileges
         as initial_privilege
       where initial_privilege.unresolved_initial_acl_role_count <> 0)
    + (select count(*) from extension_contract_config_records as configuration
       where configuration.unresolved)
  )::integer as violation_count,
  (
    select count(*)::integer
    from extension_contract_member_materialized as member
    where not member.supported_class
       or not member.definition_supported
  ) as unsupported_class_count
)`;

export const DATABASE_AUTHORIZATION_CONTRACT_SQL = String.raw`
with recursive
last_builtin as (
  /* PostgreSQL 17 FirstNormalObjectId is 16384, as used by pg_dump. */
  select 16383::pg_catalog.oid as last_builtin_oid
),
extension_members as (
  select dependency.classid, dependency.objid, dependency.objsubid
    from pg_catalog.pg_depend as dependency
   where dependency.refclassid = 'pg_catalog.pg_extension'::pg_catalog.regclass
     and dependency.deptype = 'e'
),
schema_scope as (
  select
    namespace.oid,
    namespace.nspname,
    (
      namespace.nspname !~ '^pg_'
      and namespace.nspname <> 'information_schema'
    ) as dump_all
    from pg_catalog.pg_namespace as namespace
   where namespace.nspname <> 'pg_toast'
     and namespace.nspname !~ '^pg_(temp|toast_temp)_[0-9]+$'
),
${DATABASE_CONTAINER_CTES_SQL},
${EXTENSION_CONTRACT_CTES_SQL},
raw_acl_objects (
  object_kind,
  schema_name,
  object_name,
  subidentity,
  owner_oid,
  raw_acl,
  hard_default_acl,
  init_acl,
  include_complete
) as (
  select
    'schema',
    namespace.nspname,
    '',
    '',
    namespace.nspowner,
    namespace.nspacl,
    pg_catalog.acldefault('n'::"char", namespace.nspowner),
    initial_privileges.initprivs,
    scope.dump_all and extension_member.objid is null
  from pg_catalog.pg_namespace as namespace
  join schema_scope as scope on scope.oid = namespace.oid
  left join pg_catalog.pg_init_privs as initial_privileges
    on initial_privileges.classoid =
       'pg_catalog.pg_namespace'::pg_catalog.regclass
   and initial_privileges.objoid = namespace.oid
   and initial_privileges.objsubid = 0
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_namespace'::pg_catalog.regclass
   and extension_member.objid = namespace.oid
   and extension_member.objsubid = 0
  where scope.dump_all
     or namespace.nspname = 'pg_catalog'
     or extension_member.objid is not null

  union all

  select
    case relation.relkind
      when 'S' then 'sequence'
      when 'r' then 'relation:table'
      when 'p' then 'relation:partitioned_table'
      when 'v' then 'relation:view'
      when 'm' then 'relation:materialized_view'
      when 'f' then 'relation:foreign_table'
    end,
    namespace.nspname,
    relation.relname,
    '',
    relation.relowner,
    relation.relacl,
    pg_catalog.acldefault(
      case
        when relation.relkind = 'S' then 's'::"char"
        else 'r'::"char"
      end,
      relation.relowner
    ),
    initial_privileges.initprivs,
    scope.dump_all and extension_member.objid is null
  from pg_catalog.pg_class as relation
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = relation.relnamespace
  join schema_scope as scope on scope.oid = namespace.oid
  left join pg_catalog.pg_init_privs as initial_privileges
    on initial_privileges.classoid = 'pg_catalog.pg_class'::pg_catalog.regclass
   and initial_privileges.objoid = relation.oid
   and initial_privileges.objsubid = 0
  left join extension_members as extension_member
    on extension_member.classid = 'pg_catalog.pg_class'::pg_catalog.regclass
   and extension_member.objid = relation.oid
   and extension_member.objsubid = 0
  where relation.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    and (
      scope.dump_all
      or namespace.nspname = 'pg_catalog'
      or extension_member.objid is not null
    )

  union all

  select
    case function_definition.prokind
      when 'p' then 'procedure'
      when 'a' then 'aggregate'
      when 'w' then 'window_function'
      else 'function'
    end,
    namespace.nspname,
    function_definition.proname,
    pg_catalog.pg_get_function_identity_arguments(function_definition.oid),
    function_definition.proowner,
    function_definition.proacl,
    pg_catalog.acldefault('f'::"char", function_definition.proowner),
    initial_privileges.initprivs,
    scope.dump_all and extension_member.objid is null
  from pg_catalog.pg_proc as function_definition
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = function_definition.pronamespace
  join schema_scope as scope on scope.oid = namespace.oid
  left join pg_catalog.pg_init_privs as initial_privileges
    on initial_privileges.classoid = 'pg_catalog.pg_proc'::pg_catalog.regclass
   and initial_privileges.objoid = function_definition.oid
   and initial_privileges.objsubid = 0
  left join extension_members as extension_member
    on extension_member.classid = 'pg_catalog.pg_proc'::pg_catalog.regclass
   and extension_member.objid = function_definition.oid
   and extension_member.objsubid = 0
  where not exists (
    select 1
      from pg_catalog.pg_depend as internal_dependency
     where internal_dependency.classid =
           'pg_catalog.pg_proc'::pg_catalog.regclass
       and internal_dependency.objid = function_definition.oid
       and internal_dependency.deptype = 'i'
  )
    and (
      scope.dump_all
      or namespace.nspname = 'pg_catalog'
      or extension_member.objid is not null
    )

  union all

  select
    'type',
    namespace.nspname,
    type_definition.typname,
    type_definition.typtype::text,
    type_definition.typowner,
    type_definition.typacl,
    pg_catalog.acldefault('T'::"char", type_definition.typowner),
    initial_privileges.initprivs,
    scope.dump_all and extension_member.objid is null
  from pg_catalog.pg_type as type_definition
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = type_definition.typnamespace
  join schema_scope as scope on scope.oid = namespace.oid
  left join pg_catalog.pg_class as type_relation
    on type_relation.oid = type_definition.typrelid
  left join pg_catalog.pg_init_privs as initial_privileges
    on initial_privileges.classoid = 'pg_catalog.pg_type'::pg_catalog.regclass
   and initial_privileges.objoid = type_definition.oid
   and initial_privileges.objsubid = 0
  left join extension_members as extension_member
    on extension_member.classid = 'pg_catalog.pg_type'::pg_catalog.regclass
   and extension_member.objid = type_definition.oid
   and extension_member.objsubid = 0
  where not (
    type_definition.typrelid <> 0
    and coalesce(type_relation.relkind, ' ') <> 'c'
  )
    and not exists (
      select 1
        from pg_catalog.pg_type as base_type
       where base_type.typarray = type_definition.oid
    )
    and not exists (
      select 1
        from pg_catalog.pg_range as range_definition
       where range_definition.rngmultitypid = type_definition.oid
    )
    and (
      scope.dump_all
      or namespace.nspname = 'pg_catalog'
      or extension_member.objid is not null
    )

  union all

  select
    'column',
    namespace.nspname,
    relation.relname,
    attribute.attname,
    relation.relowner,
    attribute.attacl,
    pg_catalog.acldefault('c'::"char", relation.relowner),
    initial_privileges.initprivs,
    scope.dump_all and extension_member.objid is null
  from pg_catalog.pg_attribute as attribute
  join pg_catalog.pg_class as relation on relation.oid = attribute.attrelid
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = relation.relnamespace
  join schema_scope as scope on scope.oid = namespace.oid
  left join pg_catalog.pg_init_privs as initial_privileges
    on initial_privileges.classoid = 'pg_catalog.pg_class'::pg_catalog.regclass
   and initial_privileges.objoid = relation.oid
   and initial_privileges.objsubid = attribute.attnum
  left join extension_members as extension_member
    on extension_member.classid = 'pg_catalog.pg_class'::pg_catalog.regclass
   and extension_member.objid = relation.oid
   and extension_member.objsubid = 0
  where relation.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
    and attribute.attnum <> 0
    and not attribute.attisdropped
    and (
      scope.dump_all
      or namespace.nspname = 'pg_catalog'
      or extension_member.objid is not null
    )

  union all

  select
    'default_acl',
    coalesce(namespace.nspname, ''),
    case default_privileges.defaclobjtype
      when 'r' then 'relations'
      when 'S' then 'sequences'
      when 'f' then 'functions'
      when 'T' then 'types'
      when 'n' then 'schemas'
      else 'unsupported:' || default_privileges.defaclobjtype::text
    end,
    '',
    default_privileges.defaclrole,
    default_privileges.defaclacl,
    case
      when default_privileges.defaclnamespace <> 0
        then '{}'::pg_catalog.aclitem[]
      when default_privileges.defaclobjtype = 'S'
        then pg_catalog.acldefault(
          's'::"char",
          default_privileges.defaclrole
        )
      when default_privileges.defaclobjtype in ('r', 'f', 'T', 'n')
        then pg_catalog.acldefault(
          default_privileges.defaclobjtype,
          default_privileges.defaclrole
        )
      else '{}'::pg_catalog.aclitem[]
    end,
    null::pg_catalog.aclitem[],
    true
  from pg_catalog.pg_default_acl as default_privileges
  left join pg_catalog.pg_namespace as namespace
    on namespace.oid = default_privileges.defaclnamespace
  where default_privileges.defaclnamespace = 0
     or exists (
       select 1
         from schema_scope as scope
        where scope.oid = default_privileges.defaclnamespace
          and (
            scope.dump_all
            or scope.nspname = 'pg_catalog'
          )
     )

  union all

  select
    'language',
    '',
    language_definition.lanname,
    '',
    language_definition.lanowner,
    language_definition.lanacl,
    pg_catalog.acldefault('l'::"char", language_definition.lanowner),
    initial_privileges.initprivs,
    language_definition.oid > last_builtin.last_builtin_oid
      and extension_member.objid is null
  from pg_catalog.pg_language as language_definition
  cross join last_builtin
  left join pg_catalog.pg_init_privs as initial_privileges
    on initial_privileges.classoid =
       'pg_catalog.pg_language'::pg_catalog.regclass
   and initial_privileges.objoid = language_definition.oid
   and initial_privileges.objsubid = 0
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_language'::pg_catalog.regclass
   and extension_member.objid = language_definition.oid
   and extension_member.objsubid = 0
  where language_definition.lanispl

  union all

  select
    'foreign_data_wrapper',
    '',
    wrapper.fdwname,
    '',
    wrapper.fdwowner,
    wrapper.fdwacl,
    pg_catalog.acldefault('F'::"char", wrapper.fdwowner),
    initial_privileges.initprivs,
    extension_member.objid is null
  from pg_catalog.pg_foreign_data_wrapper as wrapper
  left join pg_catalog.pg_init_privs as initial_privileges
    on initial_privileges.classoid =
       'pg_catalog.pg_foreign_data_wrapper'::pg_catalog.regclass
   and initial_privileges.objoid = wrapper.oid
   and initial_privileges.objsubid = 0
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_foreign_data_wrapper'::pg_catalog.regclass
   and extension_member.objid = wrapper.oid
   and extension_member.objsubid = 0

  union all

  select
    'foreign_server',
    '',
    server_definition.srvname,
    '',
    server_definition.srvowner,
    server_definition.srvacl,
    pg_catalog.acldefault('S'::"char", server_definition.srvowner),
    initial_privileges.initprivs,
    extension_member.objid is null
  from pg_catalog.pg_foreign_server as server_definition
  left join pg_catalog.pg_init_privs as initial_privileges
    on initial_privileges.classoid =
       'pg_catalog.pg_foreign_server'::pg_catalog.regclass
   and initial_privileges.objoid = server_definition.oid
   and initial_privileges.objsubid = 0
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_foreign_server'::pg_catalog.regclass
   and extension_member.objid = server_definition.oid
   and extension_member.objsubid = 0

  union all

  select
    'large_object',
    '',
    large_object.oid::text,
    '',
    large_object.lomowner,
    large_object.lomacl,
    pg_catalog.acldefault('L'::"char", large_object.lomowner),
    null::pg_catalog.aclitem[],
    true
  from pg_catalog.pg_largeobject_metadata as large_object
),
filtered_acl_objects (
  object_kind,
  schema_name,
  object_name,
  subidentity,
  owner_oid,
  raw_acl,
  hard_default_acl,
  init_acl
) as (
  select
    candidate.object_kind,
    candidate.schema_name,
    candidate.object_name,
    candidate.subidentity,
    case
      when candidate.include_complete then candidate.owner_oid
      else null::pg_catalog.oid
    end,
    candidate.raw_acl,
    candidate.hard_default_acl,
    candidate.init_acl
  from raw_acl_objects as candidate
  where (
       candidate.include_complete
       and candidate.object_kind <> 'default_acl'
     )
     or exists (
       select
         current_privilege.grantee,
         current_privilege.grantor,
         current_privilege.privilege_type,
         current_privilege.is_grantable
       from pg_catalog.aclexplode(
         nullif(coalesce(
           candidate.raw_acl,
           candidate.hard_default_acl,
           '{}'::pg_catalog.aclitem[]
         ), '{}'::pg_catalog.aclitem[])
       ) as current_privilege
       except
       select
         baseline_privilege.grantee,
         baseline_privilege.grantor,
         baseline_privilege.privilege_type,
         baseline_privilege.is_grantable
       from pg_catalog.aclexplode(
         nullif(coalesce(
           candidate.init_acl,
           candidate.hard_default_acl,
           '{}'::pg_catalog.aclitem[]
         ), '{}'::pg_catalog.aclitem[])
       ) as baseline_privilege
     )
     or exists (
       select
         baseline_privilege.grantee,
         baseline_privilege.grantor,
         baseline_privilege.privilege_type,
         baseline_privilege.is_grantable
       from pg_catalog.aclexplode(
         nullif(coalesce(
           candidate.init_acl,
           candidate.hard_default_acl,
           '{}'::pg_catalog.aclitem[]
         ), '{}'::pg_catalog.aclitem[])
       ) as baseline_privilege
       except
       select
         current_privilege.grantee,
         current_privilege.grantor,
         current_privilege.privilege_type,
         current_privilege.is_grantable
       from pg_catalog.aclexplode(
         nullif(coalesce(
           candidate.raw_acl,
           candidate.hard_default_acl,
           '{}'::pg_catalog.aclitem[]
         ), '{}'::pg_catalog.aclitem[])
       ) as current_privilege
     )
),
owner_only_objects (
  object_kind,
  schema_name,
  object_name,
  subidentity,
  owner_oid,
  raw_acl,
  hard_default_acl,
  init_acl
) as (
  select
    'collation',
    namespace.nspname,
    collation_definition.collname,
    collation_definition.collencoding::text,
    collation_definition.collowner,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_collation as collation_definition
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = collation_definition.collnamespace
  join schema_scope as scope on scope.oid = namespace.oid
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_collation'::pg_catalog.regclass
   and extension_member.objid = collation_definition.oid
   and extension_member.objsubid = 0
  where scope.dump_all
    and extension_member.objid is null

  union all

  select
    'conversion',
    namespace.nspname,
    conversion.conname,
    '',
    conversion.conowner,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_conversion as conversion
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = conversion.connamespace
  join schema_scope as scope on scope.oid = namespace.oid
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_conversion'::pg_catalog.regclass
   and extension_member.objid = conversion.oid
   and extension_member.objsubid = 0
  where scope.dump_all
    and extension_member.objid is null

  union all

  select
    'operator',
    namespace.nspname,
    operator_definition.oprname,
    case
      when operator_definition.oprleft = 0 then ''
      else pg_catalog.format_type(operator_definition.oprleft, null)
    end || ',' || case
      when operator_definition.oprright = 0 then ''
      else pg_catalog.format_type(operator_definition.oprright, null)
    end,
    operator_definition.oprowner,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_operator as operator_definition
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = operator_definition.oprnamespace
  join schema_scope as scope on scope.oid = namespace.oid
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_operator'::pg_catalog.regclass
   and extension_member.objid = operator_definition.oid
   and extension_member.objsubid = 0
  where scope.dump_all
    and extension_member.objid is null

  union all

  select
    'operator_class',
    namespace.nspname,
    operator_class.opcname,
    access_method.amname,
    operator_class.opcowner,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_opclass as operator_class
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = operator_class.opcnamespace
  join schema_scope as scope on scope.oid = namespace.oid
  join pg_catalog.pg_am as access_method
    on access_method.oid = operator_class.opcmethod
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_opclass'::pg_catalog.regclass
   and extension_member.objid = operator_class.oid
   and extension_member.objsubid = 0
  where scope.dump_all
    and extension_member.objid is null

  union all

  select
    'operator_family',
    namespace.nspname,
    operator_family.opfname,
    access_method.amname,
    operator_family.opfowner,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_opfamily as operator_family
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = operator_family.opfnamespace
  join schema_scope as scope on scope.oid = namespace.oid
  join pg_catalog.pg_am as access_method
    on access_method.oid = operator_family.opfmethod
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_opfamily'::pg_catalog.regclass
   and extension_member.objid = operator_family.oid
   and extension_member.objsubid = 0
  where scope.dump_all
    and extension_member.objid is null

  union all

  select
    'extended_statistics',
    namespace.nspname,
    statistics.stxname,
    '',
    statistics.stxowner,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_statistic_ext as statistics
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = statistics.stxnamespace
  join schema_scope as scope on scope.oid = namespace.oid
  join pg_catalog.pg_class as statistics_relation
    on statistics_relation.oid = statistics.stxrelid
  join schema_scope as relation_scope
    on relation_scope.oid = statistics_relation.relnamespace
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_statistic_ext'::pg_catalog.regclass
   and extension_member.objid = statistics.oid
   and extension_member.objsubid = 0
  left join extension_members as relation_extension_member
    on relation_extension_member.classid =
       'pg_catalog.pg_class'::pg_catalog.regclass
   and relation_extension_member.objid = statistics_relation.oid
   and relation_extension_member.objsubid = 0
  where scope.dump_all
    and relation_scope.dump_all
    and extension_member.objid is null
    and relation_extension_member.objid is null

  union all

  select
    'text_search_configuration',
    namespace.nspname,
    configuration.cfgname,
    '',
    configuration.cfgowner,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_ts_config as configuration
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = configuration.cfgnamespace
  join schema_scope as scope on scope.oid = namespace.oid
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_ts_config'::pg_catalog.regclass
   and extension_member.objid = configuration.oid
   and extension_member.objsubid = 0
  where scope.dump_all
    and extension_member.objid is null

  union all

  select
    'text_search_dictionary',
    namespace.nspname,
    dictionary.dictname,
    '',
    dictionary.dictowner,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_ts_dict as dictionary
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = dictionary.dictnamespace
  join schema_scope as scope on scope.oid = namespace.oid
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_ts_dict'::pg_catalog.regclass
   and extension_member.objid = dictionary.oid
   and extension_member.objsubid = 0
  where scope.dump_all
    and extension_member.objid is null

  union all

  select
    'text_search_parser',
    namespace.nspname,
    parser.prsname,
    '',
    null::pg_catalog.oid,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_ts_parser as parser
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = parser.prsnamespace
  join schema_scope as scope on scope.oid = namespace.oid
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_ts_parser'::pg_catalog.regclass
   and extension_member.objid = parser.oid
   and extension_member.objsubid = 0
  where scope.dump_all
    and extension_member.objid is null

  union all

  select
    'text_search_template',
    namespace.nspname,
    template.tmplname,
    '',
    null::pg_catalog.oid,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_ts_template as template
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = template.tmplnamespace
  join schema_scope as scope on scope.oid = namespace.oid
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_ts_template'::pg_catalog.regclass
   and extension_member.objid = template.oid
   and extension_member.objsubid = 0
  where scope.dump_all
    and extension_member.objid is null

  union all

  select
    'cast',
    '',
    pg_catalog.format_type(cast_definition.castsource, null),
    pg_catalog.format_type(cast_definition.casttarget, null),
    null::pg_catalog.oid,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_cast as cast_definition
  left join extension_members as extension_member
    on extension_member.classid = 'pg_catalog.pg_cast'::pg_catalog.regclass
   and extension_member.objid = cast_definition.oid
   and extension_member.objsubid = 0
  where extension_member.objid is null
    and cast_definition.oid > (select last_builtin_oid from last_builtin)

  union all

  select
    'transform',
    '',
    pg_catalog.format_type(transform.trftype, null),
    language_definition.lanname,
    null::pg_catalog.oid,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_transform as transform
  join pg_catalog.pg_language as language_definition
    on language_definition.oid = transform.trflang
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_transform'::pg_catalog.regclass
   and extension_member.objid = transform.oid
   and extension_member.objsubid = 0
  where extension_member.objid is null
    and transform.oid > (select last_builtin_oid from last_builtin)

  union all

  select
    'event_trigger',
    '',
    event_trigger.evtname,
    '',
    event_trigger.evtowner,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_event_trigger as event_trigger
  left join extension_members as extension_member
    on extension_member.classid =
       'pg_catalog.pg_event_trigger'::pg_catalog.regclass
   and extension_member.objid = event_trigger.oid
   and extension_member.objsubid = 0
  where extension_member.objid is null

  union all

  select
    'publication',
    '',
    publication.pubname,
    '',
    publication.pubowner,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_publication as publication

  union all

  select
    'subscription',
    '',
    subscription.subname,
    '',
    subscription.subowner,
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_subscription as subscription
  where subscription.subdbid = (
    select database_definition.oid
    from pg_catalog.pg_database as database_definition
    where database_definition.datname = current_database()
  )

  union all

  select
    'user_mapping_role',
    '',
    server_definition.srvname,
    case
      when user_mapping.umuser = 0 then 'PUBLIC'
      else mapped_role.rolname
    end,
    nullif(user_mapping.umuser, 0),
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[],
    null::pg_catalog.aclitem[]
  from pg_catalog.pg_user_mapping as user_mapping
  join pg_catalog.pg_foreign_server as server_definition
    on server_definition.oid = user_mapping.umserver
  left join extension_members as server_extension_member
    on server_extension_member.classid =
       'pg_catalog.pg_foreign_server'::pg_catalog.regclass
   and server_extension_member.objid = server_definition.oid
   and server_extension_member.objsubid = 0
  left join pg_catalog.pg_roles as mapped_role
    on mapped_role.oid = user_mapping.umuser
   and user_mapping.umuser <> 0
  where server_extension_member.objid is null
),
authorization_objects as (
  select * from filtered_acl_objects
  union all
  select * from owner_only_objects
),
materialized_objects as (
  select
    object_definition.*,
    owner_role.rolname as owner_name,
    coalesce(privileges.entries, '[]'::pg_catalog.jsonb) as acl_entries
  from authorization_objects as object_definition
  left join pg_catalog.pg_roles as owner_role
    on owner_role.oid = object_definition.owner_oid
  left join lateral (
    select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_array(
        case
          when privilege.grantee = 0 then 'PUBLIC'
          else grantee_role.rolname
        end,
        grantor_role.rolname,
        privilege.privilege_type,
        privilege.is_grantable
      )
      order by
        (
          case
            when privilege.grantee = 0 then 'PUBLIC'
            else grantee_role.rolname
          end
        ) collate "C",
        grantor_role.rolname collate "C",
        privilege.privilege_type collate "C",
        privilege.is_grantable
    ) as entries
    from pg_catalog.aclexplode(
      nullif(coalesce(
        object_definition.raw_acl,
        object_definition.hard_default_acl
      ), '{}'::pg_catalog.aclitem[])
    ) as privilege
    left join pg_catalog.pg_roles as grantee_role
      on grantee_role.oid = privilege.grantee
     and privilege.grantee <> 0
    left join pg_catalog.pg_roles as grantor_role
      on grantor_role.oid = privilege.grantor
  ) as privileges on true
),
canonical_object_records as (
  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        '${CANONICALIZATION}',
        object_kind,
        schema_name,
        object_name,
        subidentity,
        owner_name,
        acl_entries
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex,
  pg_catalog.jsonb_array_length(acl_entries)::bigint as grant_tuple_count
  from materialized_objects
),
role_oid_references as (
  select owner_oid as role_oid from authorization_objects

  union

  select database_definition.datdba
  from current_database_definition as database_definition

  union

  select database_acl.grantee_oid
  from current_database_acl as database_acl
  where database_acl.grantee_oid <> 0

  union

  select database_acl.grantor_oid
  from current_database_acl as database_acl
  where database_acl.grantor_oid <> 0

  union

  select role_setting.role_oid
  from current_database_role_settings as role_setting
  where role_setting.role_oid <> 0

  union

  select extension.extowner
  from extension_contract_extensions as extension

  union

  select extension.schema_owner_oid
  from extension_contract_extensions as extension

  union

  select member.owner_oid
  from extension_contract_member_materialized as member
  where member.owner_oid is not null

  union

  select privilege.grantee
  from extension_contract_initial_privileges as initial_privileges
  cross join lateral pg_catalog.aclexplode(
    nullif(initial_privileges.initprivs, '{}'::pg_catalog.aclitem[])
  ) as privilege
  where privilege.grantee <> 0

  union

  select privilege.grantor
  from extension_contract_initial_privileges as initial_privileges
  cross join lateral pg_catalog.aclexplode(
    nullif(initial_privileges.initprivs, '{}'::pg_catalog.aclitem[])
  ) as privilege
  where privilege.grantor <> 0

  union

  select login_role.oid
  from pg_catalog.pg_roles as login_role
  where login_role.rolcanlogin

  union

  select privilege.grantee
  from authorization_objects as object_definition
  cross join lateral pg_catalog.aclexplode(
    nullif(coalesce(
      object_definition.raw_acl,
      object_definition.hard_default_acl
    ), '{}'::pg_catalog.aclitem[])
  ) as privilege
  where privilege.grantee <> 0

  union

  select privilege.grantor
  from authorization_objects as object_definition
  cross join lateral pg_catalog.aclexplode(
    nullif(coalesce(
      object_definition.raw_acl,
      object_definition.hard_default_acl
    ), '{}'::pg_catalog.aclitem[])
  ) as privilege
  where privilege.grantor <> 0

  union

  select privilege.grantee
  from authorization_objects as object_definition
  cross join lateral pg_catalog.aclexplode(
    nullif(object_definition.init_acl, '{}'::pg_catalog.aclitem[])
  )
    as privilege
  where privilege.grantee <> 0

  union

  select privilege.grantor
  from authorization_objects as object_definition
  cross join lateral pg_catalog.aclexplode(
    nullif(object_definition.init_acl, '{}'::pg_catalog.aclitem[])
  )
    as privilege
  where privilege.grantor <> 0

  union

  select policy_role.role_oid
  from pg_catalog.pg_policy as policy
  join pg_catalog.pg_class as relation on relation.oid = policy.polrelid
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = relation.relnamespace
  join schema_scope as scope on scope.oid = namespace.oid
  left join extension_members as extension_member
    on extension_member.classid = 'pg_catalog.pg_policy'::pg_catalog.regclass
   and extension_member.objid = policy.oid
   and extension_member.objsubid = 0
  cross join lateral pg_catalog.unnest(policy.polroles)
    as policy_role(role_oid)
  where scope.dump_all
    and extension_member.objid is null
    and policy_role.role_oid <> 0
),
role_component(role_oid) as (
  select reference.role_oid
  from role_oid_references as reference
  where reference.role_oid is not null

  union

  select membership_endpoint.role_oid
  from pg_catalog.pg_auth_members as membership
  join role_component as connected_role
    on connected_role.role_oid in (
      membership.member,
      membership.roleid,
      membership.grantor
    )
  cross join lateral (
    values
      (membership.member),
      (membership.roleid),
      (membership.grantor)
  ) as membership_endpoint(role_oid)
),
required_role_names as (
  select role_definition.rolname
  from role_component as reference
  join pg_catalog.pg_roles as role_definition
    on role_definition.oid = reference.role_oid
),
required_roles as (
  select coalesce(
    pg_catalog.jsonb_agg(
      role_name.rolname
      order by role_name.rolname collate "C"
    ),
    '[]'::pg_catalog.jsonb
  ) as role_names
  from required_role_names as role_name
),
canonical_role_records as (
  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        '${CANONICALIZATION}',
        'role',
        '',
        role_definition.rolname,
        '',
        null,
        'attributes',
        pg_catalog.jsonb_build_array(
          role_definition.rolsuper,
          role_definition.rolinherit,
          role_definition.rolcreaterole,
          role_definition.rolcreatedb,
          role_definition.rolcanlogin,
          role_definition.rolreplication,
          role_definition.rolbypassrls,
          role_definition.rolconnlimit,
          case
            when role_definition.rolvaliduntil is null then null
            when role_definition.rolvaliduntil =
                 'infinity'::pg_catalog.timestamptz
              then 'infinity'
            when role_definition.rolvaliduntil =
                 '-infinity'::pg_catalog.timestamptz
              then '-infinity'
            else pg_catalog.to_char(
              role_definition.rolvaliduntil at time zone 'UTC',
              'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
            )
          end,
          coalesce((
            select pg_catalog.jsonb_agg(
              role_setting.setting
              order by role_setting.setting collate "C"
            )
            from pg_catalog.unnest(role_definition.rolconfig)
              as role_setting(setting)
          ), '[]'::pg_catalog.jsonb)
        )
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex,
  0::bigint as grant_tuple_count
  from role_component as required_role
  join pg_catalog.pg_roles as role_definition
    on role_definition.oid = required_role.role_oid

  union all

  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        '${CANONICALIZATION}',
        'role_membership',
        '',
        member_role.rolname,
        parent_role.rolname,
        null,
        'membership',
        pg_catalog.jsonb_build_array(
          grantor_role.rolname,
          membership.admin_option,
          membership.inherit_option,
          membership.set_option
        )
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex,
  0::bigint as grant_tuple_count
  from pg_catalog.pg_auth_members as membership
  join role_component as required_member
    on required_member.role_oid = membership.member
  join pg_catalog.pg_roles as member_role
    on member_role.oid = membership.member
  join pg_catalog.pg_roles as parent_role
    on parent_role.oid = membership.roleid
  join pg_catalog.pg_roles as grantor_role
    on grantor_role.oid = membership.grantor
),
canonical_payload as (
  select
    count(*)::bigint as record_count,
    coalesce(sum(grant_tuple_count), 0)::bigint as grant_tuple_count,
    coalesce(
      pg_catalog.string_agg(
        record_hex,
        E'\n'
        order by record_hex collate "C"
      ) || E'\n',
      ''
    ) as payload_text
  from canonical_object_records
),
canonical_role_payload as (
  select
    count(*)::bigint as record_count,
    coalesce(
      pg_catalog.string_agg(
        record_hex,
        E'\n'
        order by record_hex collate "C"
      ) || E'\n',
      ''
    ) as payload_text
  from canonical_role_records
),
unresolved_roles as (
  select count(distinct reference.role_oid)::integer as unresolved_count
  from role_oid_references as reference
  left join pg_catalog.pg_roles as role_definition
    on role_definition.oid = reference.role_oid
  where role_definition.oid is null
),
app_roles as (
  select oid, rolname
  from pg_catalog.pg_roles
  where rolname in ('anon', 'authenticated', 'service_role')
),
core_relation_names(relation_name) as (
  values
    ('contacts'),
    ('followups'),
    ('memories'),
    ('workspace_members'),
    ('workspaces')
),
core_privilege_names(privilege_name) as (
  values
    ('SELECT'),
    ('INSERT'),
    ('UPDATE'),
    ('DELETE'),
    ('TRUNCATE'),
    ('REFERENCES'),
    ('TRIGGER'),
    ('MAINTAIN')
),
core_table_app_grants as (
  select count(*)::integer as grant_count
  from core_relation_names as expected_relation
  cross join app_roles as expected_role
  cross join core_privilege_names as expected_privilege
  where exists (
    select 1
    from pg_catalog.pg_class as relation
    join pg_catalog.pg_namespace as namespace
      on namespace.oid = relation.relnamespace
    cross join lateral pg_catalog.aclexplode(
      nullif(coalesce(
        relation.relacl,
        pg_catalog.acldefault('r'::"char", relation.relowner)
      ), '{}'::pg_catalog.aclitem[])
    ) as privilege
    where namespace.nspname = 'public'
      and relation.relname = expected_relation.relation_name
      and relation.relkind in ('r', 'p')
      and privilege.grantee = expected_role.oid
      and privilege.privilege_type = expected_privilege.privilege_name
      and not privilege.is_grantable
  )
),
core_table_app_grant_stats as (
  select
    count(*)::integer as row_count,
    count(*) filter (where privilege.is_grantable)::integer
      as grant_option_count
  from pg_catalog.pg_class as relation
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = relation.relnamespace
  cross join lateral pg_catalog.aclexplode(
    nullif(coalesce(
      relation.relacl,
      pg_catalog.acldefault('r'::"char", relation.relowner)
    ), '{}'::pg_catalog.aclitem[])
  ) as privilege
  where namespace.nspname = 'public'
    and relation.relname in (select relation_name from core_relation_names)
    and relation.relkind in ('r', 'p')
    and privilege.grantee in (select oid from app_roles)
    and privilege.privilege_type in (
      select privilege_name from core_privilege_names
    )
),
hardened_workspace_owner_columns(column_name) as (
  values
    ('name'),
    ('organization_name'),
    ('street_address'),
    ('postal_code'),
    ('city'),
    ('country'),
    ('vat_id'),
    ('tax_number'),
    ('company_register_number'),
    ('company_register_court')
),
hardened_workspace_profile as (
  select exists (
    select 1
    from pg_catalog.pg_class as relation
    join pg_catalog.pg_namespace as namespace
      on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public'
      and relation.relname = 'workspaces'
      and relation.relkind in ('r', 'p')
      and relation.relrowsecurity
      and not pg_catalog.has_table_privilege(
        'anon', relation.oid, 'INSERT'
      )
      and not pg_catalog.has_table_privilege(
        'anon', relation.oid, 'UPDATE'
      )
      and not pg_catalog.has_table_privilege(
        'authenticated', relation.oid, 'INSERT'
      )
      and not pg_catalog.has_table_privilege(
        'authenticated', relation.oid, 'UPDATE'
      )
      and pg_catalog.has_table_privilege(
        'service_role', relation.oid, 'INSERT'
      )
      and pg_catalog.has_table_privilege(
        'service_role', relation.oid, 'UPDATE'
      )
      and (
        select count(*)
        from pg_catalog.pg_attribute as attribute
        join hardened_workspace_owner_columns as allowed
          on allowed.column_name = attribute.attname
        where attribute.attrelid = relation.oid
          and attribute.attnum > 0
          and not attribute.attisdropped
      ) = 10
      and not exists (
        select 1
        from pg_catalog.pg_attribute as attribute
        where attribute.attrelid = relation.oid
          and attribute.attnum > 0
          and not attribute.attisdropped
          and (
            pg_catalog.has_column_privilege(
              'anon', relation.oid, attribute.attname, 'INSERT'
            )
            or pg_catalog.has_column_privilege(
              'authenticated', relation.oid, attribute.attname, 'INSERT'
            )
            or pg_catalog.has_column_privilege(
              'anon', relation.oid, attribute.attname, 'UPDATE'
            )
            or (
              pg_catalog.has_column_privilege(
                'authenticated', relation.oid, attribute.attname, 'UPDATE'
              ) is distinct from exists (
                select 1
                from hardened_workspace_owner_columns as allowed
                where allowed.column_name = attribute.attname
              )
            )
          )
      )
      and exists (
        select 1
        from pg_catalog.pg_policy as policy
        join app_roles as authenticated_role
          on authenticated_role.rolname = 'authenticated'
        where policy.polrelid = relation.oid
          and policy.polname = 'workspaces_update_owner_boundary'
          and policy.polpermissive is false
          and policy.polcmd = 'w'
          and pg_catalog.cardinality(policy.polroles) = 1
          and authenticated_role.oid = any(policy.polroles)
          and pg_catalog.pg_get_expr(policy.polqual, policy.polrelid)
            in ('(owner_user_id = auth.uid())', 'owner_user_id = auth.uid()')
          and pg_catalog.pg_get_expr(policy.polwithcheck, policy.polrelid)
            in ('(owner_user_id = auth.uid())', 'owner_user_id = auth.uid()')
      )
  ) as valid
),
expected_recovery_extensions(
  extname,
  extversion,
  relocatable,
  schema_name,
  member_count
) as (
  values
    ('plpgsql', '1.0', false, 'pg_catalog', 4),
    ('pgcrypto', '1.3', true, 'extensions', 36)
),
resolved_recovery_extensions as (
  select
    extension.oid,
    extension.extname,
    extension.extnamespace,
    expected.member_count
  from expected_recovery_extensions as expected
  join pg_catalog.pg_extension as extension
    on extension.extname = expected.extname
   and extension.extversion = expected.extversion
   and extension.extrelocatable = expected.relocatable
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = extension.extnamespace
   and namespace.nspname = expected.schema_name
  where extension.extconfig is null
    and extension.extcondition is null
),
actual_recovery_extension_members as (
  select
    extension.extname,
    dependency.classid,
    dependency.objid,
    dependency.objsubid
  from resolved_recovery_extensions as extension
  join pg_catalog.pg_depend as dependency
    on dependency.refclassid =
       'pg_catalog.pg_extension'::pg_catalog.regclass
   and dependency.refobjid = extension.oid
   and dependency.deptype = 'e'
),
recovery_extension_inventory_records as (
  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        'function',
        member.extname,
        function_definition.proname,
        pg_catalog.pg_get_function_identity_arguments(
          function_definition.oid
        ),
        function_definition.probin,
        function_definition.prosrc,
        pg_catalog.pg_get_function_result(function_definition.oid),
        function_definition.prokind,
        language.lanname,
        function_definition.proisstrict,
        function_definition.provolatile,
        function_definition.proparallel,
        function_definition.prosecdef,
        function_definition.proleakproof,
        function_definition.proconfig is null,
        function_definition.protrftypes is null,
        function_definition.prosupport = 0,
        function_definition.provariadic = 0,
        function_definition.pronargdefaults,
        function_definition.proargdefaults is null,
        function_definition.procost,
        function_definition.prorows
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex
  from actual_recovery_extension_members as member
  join pg_catalog.pg_proc as function_definition
    on member.classid = 'pg_catalog.pg_proc'::pg_catalog.regclass
   and function_definition.oid = member.objid
   and member.objsubid = 0
  join pg_catalog.pg_language as language
    on language.oid = function_definition.prolang

  union all

  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        'language',
        member.extname,
        language.lanname,
        language.lanispl,
        language.lanpltrusted,
        call_handler.proname,
        pg_catalog.pg_get_function_identity_arguments(call_handler.oid),
        inline_handler.proname,
        pg_catalog.pg_get_function_identity_arguments(inline_handler.oid),
        validator.proname,
        pg_catalog.pg_get_function_identity_arguments(validator.oid),
        language.lanacl is null
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex
  from actual_recovery_extension_members as member
  join pg_catalog.pg_language as language
    on member.classid = 'pg_catalog.pg_language'::pg_catalog.regclass
   and language.oid = member.objid
   and member.objsubid = 0
  join pg_catalog.pg_proc as call_handler
    on call_handler.oid = language.lanplcallfoid
  join pg_catalog.pg_proc as inline_handler
    on inline_handler.oid = language.laninline
  join pg_catalog.pg_proc as validator
    on validator.oid = language.lanvalidator
),
recovery_extension_inventory_payload as (
  select
    count(*)::integer as record_count,
    coalesce(
      pg_catalog.string_agg(
        record_hex,
        E'\n'
        order by record_hex collate "C"
      ) || E'\n',
      ''
    ) as payload_text
  from recovery_extension_inventory_records
),
recovery_extension_member_stats as (
  select
    count(*)::integer as member_count,
    count(*) filter (where extname = 'plpgsql')::integer
      as plpgsql_member_count,
    count(*) filter (where extname = 'pgcrypto')::integer
      as pgcrypto_member_count
  from actual_recovery_extension_members
),
recovery_extension_member_namespace_violations as (
  select count(*)::integer as violation_count
  from actual_recovery_extension_members as member
  join resolved_recovery_extensions as extension
    on extension.extname = member.extname
  join pg_catalog.pg_proc as function_definition
    on member.classid = 'pg_catalog.pg_proc'::pg_catalog.regclass
   and function_definition.oid = member.objid
   and member.objsubid = 0
  where function_definition.pronamespace <> extension.extnamespace
),
extension_recovery_invariants as (
  select (
    case
      when (select count(*) from resolved_recovery_extensions) = 2 then 0
      else 1
    end
    + case
      when member_stats.member_count = 40
       and member_stats.plpgsql_member_count = 4
       and member_stats.pgcrypto_member_count = 36
        then 0
      else 1
    end
    + case
      when inventory.record_count = 40 then 0
      else 1
    end
    + namespace_violations.violation_count
    + case
      when pg_catalog.encode(
        pg_catalog.sha256(
          pg_catalog.convert_to(inventory.payload_text, 'UTF8')
        ),
        'hex'
      ) = '1e2296ca95301c346504d97552fff0d38cf81755653ce24687a261a8e97b7a9e'
        then 0
      else 1
    end
  )::integer as violation_count
  from recovery_extension_inventory_payload as inventory
  cross join recovery_extension_member_stats as member_stats
  cross join recovery_extension_member_namespace_violations
    as namespace_violations
),
allowed_container_schemas as (
  select namespace.nspname
  from pg_catalog.pg_namespace as namespace
  where (
    namespace.nspname = 'extensions'
    and namespace.nspowner = 'postgres'::pg_catalog.regrole
    and pg_catalog.cardinality(namespace.nspacl) = 5
    and namespace.nspacl @> array[
      'postgres=UC/postgres'::pg_catalog.aclitem,
      'anon=U/postgres'::pg_catalog.aclitem,
      'authenticated=U/postgres'::pg_catalog.aclitem,
      'service_role=U/postgres'::pg_catalog.aclitem,
      'dashboard_user=UC/postgres'::pg_catalog.aclitem
    ]
  ) or (
    namespace.nspname = 'public'
    and namespace.nspowner = 'pg_database_owner'::pg_catalog.regrole
    and pg_catalog.cardinality(namespace.nspacl) = 6
    and namespace.nspacl @> array[
      'pg_database_owner=UC/pg_database_owner'::pg_catalog.aclitem,
      '=U/pg_database_owner'::pg_catalog.aclitem,
      'postgres=U/pg_database_owner'::pg_catalog.aclitem,
      'anon=U/pg_database_owner'::pg_catalog.aclitem,
      'authenticated=U/pg_database_owner'::pg_catalog.aclitem,
      'service_role=U/pg_database_owner'::pg_catalog.aclitem
    ]
  )
),
container_recovery_invariants as (
  select (
    count(*) + (select violation_count from database_container_invariants)
  )::integer as violation_count
  from (values ('extensions'), ('public')) as expected(schema_name)
  where not exists (
    select 1
    from allowed_container_schemas as allowed
    where allowed.nspname = expected.schema_name
  )
),
public_security_definer_totals as (
  select count(*)::integer as function_count
  from pg_catalog.pg_proc as function_definition
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = function_definition.pronamespace
  where namespace.nspname = 'public'
    and function_definition.prosecdef
),
reviewed_security_definers as (
  select * from pg_catalog.jsonb_to_recordset(
    '${JSON.stringify(REVIEWED_SECURITY_DEFINER_PROFILE).replaceAll("'", "''")}'::jsonb
  ) as expected(
    name text, identity_arguments text, result text, owner text,
    config text[], executors text[], language text, volatility text,
    strict boolean, leakproof boolean, parallel text, kind text,
    returns_set boolean, default_count integer, defaults text,
    anon_execute boolean, authenticated_execute boolean,
    service_role_execute boolean, body_sha256 text[], source text
  )
),
reviewed_recovery_cohort as (
  select count(*)::integer as present_count
  from pg_catalog.pg_proc as p
  where p.pronamespace = 'public'::pg_catalog.regnamespace
    and p.proname in (
      select name from reviewed_security_definers
      where name like 'support_%' or name = 'chat_admin_media_writes_allowed'
    )
),
reviewed_security_definer_checks as (
  select expected.*, p.oid,
    p.prosecdef,
    pg_catalog.pg_get_userbyid(p.proowner) as actual_owner,
    pg_catalog.pg_get_function_result(p.oid) as actual_result,
    p.proconfig as actual_config, language.lanname as actual_language,
    p.provolatile::text as actual_volatility,
    p.proisstrict as actual_strict, p.proleakproof as actual_leakproof,
    p.proparallel::text as actual_parallel, p.prokind::text as actual_kind,
    p.proretset as actual_returns_set, p.pronargdefaults as actual_default_count,
    pg_catalog.pg_get_expr(p.proargdefaults, 0) as actual_defaults,
    p.prosupport, p.probin,
    pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex') as actual_body_sha256,
    coalesce(pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE'),false) as actual_anon_execute,
    coalesce(pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE'),false) as actual_authenticated_execute,
    coalesce(pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE'),false) as actual_service_role_execute,
    coalesce((
      select pg_catalog.array_agg(
        case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end
        order by (case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end) collate "C"
      ) from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f'::"char",p.proowner))) a
      where a.privilege_type='EXECUTE' and not a.is_grantable and a.grantor=p.proowner
    ),'{}'::text[]) as actual_executors,
    (select count(*) from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f'::"char",p.proowner))) a
      where a.privilege_type<>'EXECUTE' or a.is_grantable or a.grantor<>p.proowner
    )::integer as invalid_acl_count
  from reviewed_security_definers expected
  left join pg_catalog.pg_proc p
    on p.pronamespace='public'::pg_catalog.regnamespace
   and p.proname=expected.name
   and pg_catalog.pg_get_function_identity_arguments(p.oid)=expected.identity_arguments
  left join pg_catalog.pg_language language on language.oid=p.prolang
),
reviewed_security_definer_contract as (
  select count(oid)::integer as installed_count,
    count(*) filter(where oid is null
      or prosecdef is distinct from true
      or actual_owner is distinct from owner
      or actual_result is distinct from result
      or actual_config is distinct from config
      or actual_language is distinct from language
      or actual_volatility is distinct from volatility
      or actual_strict is distinct from strict
      or actual_leakproof is distinct from leakproof
      or actual_parallel is distinct from parallel
      or actual_kind is distinct from kind
      or actual_returns_set is distinct from returns_set
      or actual_default_count is distinct from default_count
      or actual_defaults is distinct from defaults
      or prosupport <> 0 or probin is not null
      or not (actual_body_sha256=any(body_sha256))
      or actual_executors is distinct from executors
      or invalid_acl_count <> 0
      or actual_anon_execute is distinct from anon_execute
      or actual_authenticated_execute is distinct from authenticated_execute
      or actual_service_role_execute is distinct from service_role_execute
    )::integer as violation_count
  from reviewed_security_definer_checks
),
reviewed_whatsapp_definers as (
  select * from pg_catalog.jsonb_to_recordset(
    '${JSON.stringify(REVIEWED_WHATSAPP_DEFINER_PROFILE).replaceAll("'", "''")}'::jsonb
  ) as expected(
    name text, identity_arguments text, result text, owner text,
    config text[], executors text[], language text, volatility text,
    strict boolean, leakproof boolean, parallel text, kind text,
    returns_set boolean, default_count integer, defaults text,
    anon_execute boolean, authenticated_execute boolean,
    service_role_execute boolean, body_sha256 text[], cohort text,
    trigger_name text, trigger_table text, trigger_type integer,
    trigger_columns text[], source text
  )
),
whatsapp_definer_matches as (
  select expected.cohort
  from reviewed_whatsapp_definers expected
  join pg_catalog.pg_proc p
    on p.pronamespace='public'::pg_catalog.regnamespace
   and p.proname=expected.name
   and pg_catalog.pg_get_function_identity_arguments(p.oid)=expected.identity_arguments
  join pg_catalog.pg_language language on language.oid=p.prolang
  where p.prosecdef
    and pg_catalog.pg_get_userbyid(p.proowner)=expected.owner
    and pg_catalog.pg_get_function_result(p.oid)=expected.result
    and p.proconfig is not distinct from expected.config
    and language.lanname=expected.language
    and p.provolatile::text=expected.volatility
    and p.proisstrict=expected.strict
    and p.proleakproof=expected.leakproof
    and p.proparallel::text=expected.parallel
    and p.prokind::text=expected.kind
    and p.proretset=expected.returns_set
    and p.pronargdefaults=expected.default_count
    and pg_catalog.pg_get_expr(p.proargdefaults, 0) is not distinct from expected.defaults
    and p.prosupport = 0 and p.probin is null and p.prosqlbody is null
    and pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex')=any(expected.body_sha256)
    and coalesce(pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE'),false)=expected.anon_execute
    and coalesce(pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE'),false)=expected.authenticated_execute
    and coalesce(pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE'),false)=expected.service_role_execute
    and (
      select pg_catalog.array_agg(
        case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end
        order by (case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end) collate "C"
      ) from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f'::"char",p.proowner))) a
    ) = expected.executors
    and not exists (
      select 1 from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f'::"char",p.proowner))) a
      where a.privilege_type<>'EXECUTE' or a.is_grantable or a.grantor<>p.proowner
    )
),
whatsapp_triggers as (
  select t.tgname, t.tgenabled, t.tgtype::integer as trigger_type, t.tgqual,
    t.tgrelid, p.proname, p.pronamespace,
    coalesce((
      select pg_catalog.array_agg(a.attname::text order by u.position)
      from pg_catalog.unnest(t.tgattr::smallint[]) with ordinality as u(attnum, position)
      join pg_catalog.pg_attribute a on a.attrelid=t.tgrelid and a.attnum=u.attnum
    ),'{}'::text[]) as columns
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_proc p on p.oid=t.tgfoid
  where not t.tgisinternal
    and (p.proname in (select name from reviewed_whatsapp_definers where trigger_name is not null)
      or t.tgname in (select trigger_name from reviewed_whatsapp_definers where trigger_name is not null))
),
whatsapp_definer_contract as (
  select
    (select count(*)::integer from whatsapp_triggers) as trigger_count,
    (select count(*)::integer
      from whatsapp_triggers t
      join reviewed_whatsapp_definers expected
        on expected.trigger_name=t.tgname and expected.name=t.proname
      where t.pronamespace='public'::pg_catalog.regnamespace
        and t.tgrelid=pg_catalog.to_regclass('public.' || expected.trigger_table)
        and t.trigger_type=expected.trigger_type
        and t.columns=expected.trigger_columns
        and t.tgqual is null
        and t.tgenabled='O') as trigger_match_count,
    (select count(*)::integer from pg_catalog.pg_proc as p
      where p.pronamespace='public'::pg_catalog.regnamespace
        and p.proname in (select name from reviewed_whatsapp_definers)) as function_count,
    count(*) filter (where cohort='foundation')::integer as foundation_match_count,
    count(*) filter (where cohort='link')::integer as link_match_count
  from whatsapp_definer_matches
),
reviewed_account_deletion_definers as (
  select * from pg_catalog.jsonb_to_recordset(
    '${JSON.stringify(REVIEWED_ACCOUNT_DELETION_DEFINER_PROFILE).replaceAll("'", "''")}'::jsonb
  ) as expected(
    name text, identity_arguments text, result text, owner text,
    config text[], executors text[], language text, volatility text,
    strict boolean, leakproof boolean, parallel text, kind text,
    returns_set boolean, default_count integer, defaults text,
    anon_execute boolean, authenticated_execute boolean,
    service_role_execute boolean, body_sha256 text[],
    trigger_table text, trigger_type integer, trigger_columns text[], source text
  )
),
account_deletion_definer_matches as (
  select expected.name
  from reviewed_account_deletion_definers expected
  join pg_catalog.pg_proc p
    on p.pronamespace='public'::pg_catalog.regnamespace
   and p.proname=expected.name
   and pg_catalog.pg_get_function_identity_arguments(p.oid)=expected.identity_arguments
  join pg_catalog.pg_language language on language.oid=p.prolang
  where p.prosecdef
    and pg_catalog.pg_get_userbyid(p.proowner)=expected.owner
    and pg_catalog.pg_get_function_result(p.oid)=expected.result
    and p.proconfig is not distinct from expected.config
    and language.lanname=expected.language
    and p.provolatile::text=expected.volatility
    and p.proisstrict=expected.strict
    and p.proleakproof=expected.leakproof
    and p.proparallel::text=expected.parallel
    and p.prokind::text=expected.kind
    and p.proretset=expected.returns_set
    and p.pronargdefaults=expected.default_count
    and pg_catalog.pg_get_expr(p.proargdefaults, 0) is not distinct from expected.defaults
    and p.prosupport = 0 and p.probin is null and p.prosqlbody is null
    and pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex')=any(expected.body_sha256)
    and coalesce(pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE'),false)=expected.anon_execute
    and coalesce(pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE'),false)=expected.authenticated_execute
    and coalesce(pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE'),false)=expected.service_role_execute
    and (
      select pg_catalog.array_agg(
        case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end
        order by (case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end) collate "C"
      ) from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f'::"char",p.proowner))) a
    ) = expected.executors
    and not exists (
      select 1 from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f'::"char",p.proowner))) a
      where a.privilege_type<>'EXECUTE' or a.is_grantable or a.grantor<>p.proowner
    )
),
account_deletion_triggers as (
  select t.tgname, t.tgenabled, t.tgtype::integer as trigger_type, t.tgqual,
    t.tgrelid, p.proname, p.pronamespace,
    coalesce((
      select pg_catalog.array_agg(a.attname::text order by u.position)
      from pg_catalog.unnest(t.tgattr::smallint[]) with ordinality as u(attnum, position)
      join pg_catalog.pg_attribute a on a.attrelid=t.tgrelid and a.attnum=u.attnum
    ),'{}'::text[]) as columns
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_proc p on p.oid=t.tgfoid
  where not t.tgisinternal
    and (p.proname in (select name from reviewed_account_deletion_definers)
      or t.tgname in (select name from reviewed_account_deletion_definers))
),
account_deletion_definer_contract as (
  select
    (select count(*)::integer from pg_catalog.pg_proc as p
      where p.pronamespace='public'::pg_catalog.regnamespace
        and p.proname in (select name from reviewed_account_deletion_definers)) as function_count,
    (select count(*)::integer from account_deletion_definer_matches) as match_count,
    (select count(*)::integer from account_deletion_triggers) as trigger_count,
    (select count(*)::integer
      from account_deletion_triggers t
      join reviewed_account_deletion_definers expected
        on expected.name=t.tgname and expected.name=t.proname
      where t.pronamespace='public'::pg_catalog.regnamespace
        and t.tgrelid=pg_catalog.to_regclass('public.' || expected.trigger_table)
        and t.trigger_type=expected.trigger_type
        and t.columns=expected.trigger_columns
        and t.tgqual is null
        and t.tgenabled='O') as trigger_match_count
),
reviewed_account_workspace_definers as (
  select * from pg_catalog.jsonb_to_recordset(
    '${JSON.stringify(REVIEWED_ACCOUNT_WORKSPACE_DEFINER_PROFILE).replaceAll("'", "''")}'::jsonb
  ) as expected(
    name text, identity_arguments text, result text, owner text,
    config text[], executors text[], language text, volatility text,
    strict boolean, leakproof boolean, parallel text, kind text,
    returns_set boolean, default_count integer, defaults text,
    anon_execute boolean, authenticated_execute boolean,
    service_role_execute boolean, body_sha256 text[], source text
  )
),
account_workspace_definer_matches as (
  select expected.name
  from reviewed_account_workspace_definers expected
  join pg_catalog.pg_proc p
    on p.pronamespace='public'::pg_catalog.regnamespace
   and p.proname=expected.name
   and pg_catalog.pg_get_function_identity_arguments(p.oid)=expected.identity_arguments
  join pg_catalog.pg_language language on language.oid=p.prolang
  where p.prosecdef
    and pg_catalog.pg_get_userbyid(p.proowner)=expected.owner
    and pg_catalog.pg_get_function_result(p.oid)=expected.result
    and p.proconfig is not distinct from expected.config
    and language.lanname=expected.language
    and p.provolatile::text=expected.volatility
    and p.proisstrict=expected.strict
    and p.proleakproof=expected.leakproof
    and p.proparallel::text=expected.parallel
    and p.prokind::text=expected.kind
    and p.proretset=expected.returns_set
    and p.pronargdefaults=expected.default_count
    and pg_catalog.pg_get_expr(p.proargdefaults, 0) is not distinct from expected.defaults
    and p.prosupport = 0 and p.probin is null and p.prosqlbody is null
    and pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex')=any(expected.body_sha256)
    and coalesce(pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE'),false)=expected.anon_execute
    and coalesce(pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE'),false)=expected.authenticated_execute
    and coalesce(pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE'),false)=expected.service_role_execute
    and (
      select pg_catalog.array_agg(
        case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end
        order by (case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end) collate "C"
      ) from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f'::"char",p.proowner))) a
    ) = expected.executors
    and not exists (
      select 1 from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f'::"char",p.proowner))) a
      where a.privilege_type<>'EXECUTE' or a.is_grantable or a.grantor<>p.proowner
    )
),
account_workspace_definer_contract as (
  select
    (select count(*)::integer from pg_catalog.pg_proc as p
      where p.pronamespace='public'::pg_catalog.regnamespace
        and p.proname in (select name from reviewed_account_workspace_definers)) as function_count,
    (select count(*)::integer from account_workspace_definer_matches) as match_count
),
reviewed_workspace_member_definers as (
  select * from pg_catalog.jsonb_to_recordset(
    '${JSON.stringify(REVIEWED_WORKSPACE_MEMBER_DEFINER_PROFILE).replaceAll("'", "''")}'::jsonb
  ) as expected(
    name text, identity_arguments text, result text, owner text,
    config text[], executors text[], language text, volatility text,
    strict boolean, leakproof boolean, parallel text, kind text,
    returns_set boolean, default_count integer, defaults text,
    anon_execute boolean, authenticated_execute boolean,
    service_role_execute boolean, body_sha256 text[], source text
  )
),
workspace_member_definer_matches as (
  select expected.name
  from reviewed_workspace_member_definers expected
  join pg_catalog.pg_proc p
    on p.pronamespace='public'::pg_catalog.regnamespace
   and p.proname=expected.name
   and pg_catalog.pg_get_function_identity_arguments(p.oid)=expected.identity_arguments
  join pg_catalog.pg_language language on language.oid=p.prolang
  where p.prosecdef
    and pg_catalog.pg_get_userbyid(p.proowner)=expected.owner
    and pg_catalog.pg_get_function_result(p.oid)=expected.result
    and p.proconfig is not distinct from expected.config
    and language.lanname=expected.language
    and p.provolatile::text=expected.volatility
    and p.proisstrict=expected.strict
    and p.proleakproof=expected.leakproof
    and p.proparallel::text=expected.parallel
    and p.prokind::text=expected.kind
    and p.proretset=expected.returns_set
    and p.pronargdefaults=expected.default_count
    and pg_catalog.pg_get_expr(p.proargdefaults, 0) is not distinct from expected.defaults
    and p.prosupport = 0 and p.probin is null and p.prosqlbody is null
    and pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex')=any(expected.body_sha256)
    and coalesce(pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE'),false)=expected.anon_execute
    and coalesce(pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE'),false)=expected.authenticated_execute
    and coalesce(pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE'),false)=expected.service_role_execute
    and (
      select pg_catalog.array_agg(
        case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end
        order by (case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end) collate "C"
      ) from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f'::"char",p.proowner))) a
    ) = expected.executors
    and not exists (
      select 1 from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f'::"char",p.proowner))) a
      where a.privilege_type<>'EXECUTE' or a.is_grantable or a.grantor<>p.proowner
    )
),
workspace_member_definer_contract as (
  select
    (select count(*)::integer from pg_catalog.pg_proc as p
      where p.pronamespace='public'::pg_catalog.regnamespace
        and p.proname in (select name from reviewed_workspace_member_definers)) as function_count,
    (select count(*)::integer from workspace_member_definer_matches) as match_count
),
reviewed_capacity_definers as (
  select * from pg_catalog.jsonb_to_recordset(
    '${JSON.stringify(REVIEWED_CAPACITY_DEFINER_PROFILE).replaceAll("'", "''")}'::jsonb
  ) as expected(
    stage text, name text, identity_arguments text, result text, owner text,
    config text[], executors text[], language text, volatility text,
    strict boolean, leakproof boolean, parallel text, kind text,
    returns_set boolean, default_count integer, defaults text,
    anon_execute boolean, authenticated_execute boolean,
    service_role_execute boolean, body_sha256 text[], source text
  )
),
capacity_definer_matches as (
  select expected.stage
  from reviewed_capacity_definers expected
  join pg_catalog.pg_proc p
    on p.pronamespace='public'::pg_catalog.regnamespace
   and p.proname=expected.name
   and pg_catalog.pg_get_function_identity_arguments(p.oid)=expected.identity_arguments
  join pg_catalog.pg_language language on language.oid=p.prolang
  where p.prosecdef
    and pg_catalog.pg_get_userbyid(p.proowner)=expected.owner
    and pg_catalog.pg_get_function_result(p.oid)=expected.result
    and p.proconfig is not distinct from expected.config
    and language.lanname=expected.language
    and p.provolatile::text=expected.volatility
    and p.proisstrict=expected.strict
    and p.proleakproof=expected.leakproof
    and p.proparallel::text=expected.parallel
    and p.prokind::text=expected.kind
    and p.proretset=expected.returns_set
    and p.pronargdefaults=expected.default_count
    and pg_catalog.pg_get_expr(p.proargdefaults, 0) is not distinct from expected.defaults
    and p.prosupport = 0 and p.probin is null and p.prosqlbody is null
    and pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex')=any(expected.body_sha256)
    and coalesce(pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE'),false)=expected.anon_execute
    and coalesce(pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE'),false)=expected.authenticated_execute
    and coalesce(pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE'),false)=expected.service_role_execute
    and (
      select pg_catalog.array_agg(
        case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end
        order by (case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end) collate "C"
      ) from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f'::"char",p.proowner))) a
    ) = expected.executors
    and not exists (
      select 1 from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f'::"char",p.proowner))) a
      where a.privilege_type<>'EXECUTE' or a.is_grantable or a.grantor<>p.proowner
    )
),
reviewed_capacity_triggers as (
  select * from pg_catalog.jsonb_to_recordset(
    '${JSON.stringify(REVIEWED_CAPACITY_TRIGGERS)}'::jsonb
  ) as expected(
    stage text, name text, trigger_table text, trigger_type integer,
    trigger_columns text[], body_sha256 text[], source text
  )
),
capacity_triggers as (
  select t.tgname, t.tgenabled, t.tgtype::integer as trigger_type, t.tgqual,
    t.tgrelid, t.tgfoid, p.proname,
    coalesce((
      select pg_catalog.array_agg(a.attname::text order by u.position)
      from pg_catalog.unnest(t.tgattr::smallint[]) with ordinality as u(attnum, position)
      join pg_catalog.pg_attribute a on a.attrelid=t.tgrelid and a.attnum=u.attnum
    ),'{}'::text[]) as columns
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_proc p on p.oid=t.tgfoid
  where not t.tgisinternal
    and (p.proname in (select name from reviewed_capacity_triggers)
      or t.tgname in (select name from reviewed_capacity_triggers))
),
capacity_trigger_matches as (
  select expected.stage
  from reviewed_capacity_triggers expected
  join capacity_triggers t on t.tgname=expected.name and t.proname=expected.name
  join pg_catalog.pg_proc p on p.oid=t.tgfoid
  join pg_catalog.pg_language language on language.oid=p.prolang
  where t.tgrelid=pg_catalog.to_regclass('public.' || expected.trigger_table)
    and t.trigger_type=expected.trigger_type
    and t.columns=expected.trigger_columns
    and t.tgqual is null
    and t.tgenabled='O'
    and p.pronamespace='public'::pg_catalog.regnamespace
    and p.pronargs=0
    and not p.prosecdef
    and pg_catalog.pg_get_userbyid(p.proowner)='postgres'
    and p.proconfig=array['search_path=""']
    and language.lanname='plpgsql'
    and pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex')=any(expected.body_sha256)
    and not exists (
      select 1 from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f'::"char",p.proowner))) a
      where a.grantee<>p.proowner
    )
),
capacity_definer_contract as (
  select
    (select count(*)::integer from pg_catalog.pg_proc as p
      where p.pronamespace='public'::pg_catalog.regnamespace
        and p.proname in (select name from reviewed_capacity_definers)) as function_count,
    array[${CAPACITY_DEFINER_STAGES.map((stage) => `
      (select count(*)::integer from capacity_definer_matches where stage='${stage}')`).join(",")}
    ] as stage_match_counts,
    (select count(*)::integer from capacity_triggers) as trigger_count,
    array[${CAPACITY_DEFINER_STAGES.map((stage) => `
      (select count(*)::integer from capacity_trigger_matches where stage='${stage}')`).join(",")}
    ] as trigger_match_counts
),
approved_additional_security_definers as (
  select *
  from (values
    (
      'admin_crm_read_allowed',
      'p_workspace_id uuid',
      null::text,
      array[
        'search_path=pg_catalog, public, pg_temp',
        'row_security=off'
      ]::text[],
      array['authenticated', 'postgres', 'service_role']::text[],
      false, true, true
    ),
    (
      'current_admin_crm_access_state',
      '',
      null::text,
      array[
        'search_path=pg_catalog, public, pg_temp',
        'row_security=off'
      ]::text[],
      array['authenticated', 'postgres', 'service_role']::text[],
      false, true, true
    ),
    (
      'admin_set_registered_user_crm_access',
      'p_target_user_id uuid, p_admin_user_id uuid, p_admin_email text, p_mode text, p_expires_at timestamp with time zone',
      null::text,
      array['search_path=pg_catalog, public, pg_temp']::text[],
      array['postgres', 'service_role']::text[],
      false, false, true
    ),
    (
      'create_chat_admin_fan_conversation',
      '',
      'trigger',
      array['search_path=""']::text[],
      array['postgres']::text[],
      false, false, false
    ),
    (
      'create_chat_admin_fan',
      'target_workspace_id uuid, target_character_id uuid, target_creation_id uuid, fan_data jsonb',
      null::text,
      array['search_path=""']::text[],
      array['authenticated', 'postgres']::text[],
      false, true, false
    ),
    (
      'persist_chat_admin_generation',
      'target_workspace_id uuid, target_character_id uuid, target_fan_id uuid, target_conversation_id uuid, target_character_revision integer, target_fan_revision integer, target_generation_id uuid, expected_history_ids uuid[], inbound_content text, suggested_contents text[]',
      null::text,
      array['search_path=""']::text[],
      array['authenticated', 'postgres']::text[],
      false, true, false
    ),
    (
      'persist_chat_admin_confirmed_reply',
      'target_workspace_id uuid, target_character_id uuid, target_fan_id uuid, target_conversation_id uuid, target_character_revision integer, target_fan_revision integer, target_confirmation_id uuid, reply_content text',
      null::text,
      array['search_path=""']::text[],
      array['authenticated', 'postgres']::text[],
      false, true, false
    )
  ) as expected(
    function_name,
    identity_arguments,
    function_result,
    function_config,
    executors,
    anon_execute,
    authenticated_execute,
    service_role_execute
  )
),
installed_additional_security_definers as (
  select
    expected.function_name,
    expected.identity_arguments,
    expected.function_result,
    expected.function_config,
    expected.executors,
    expected.anon_execute,
    expected.authenticated_execute,
    expected.service_role_execute,
    function_definition.oid,
    pg_catalog.pg_get_function_result(
      function_definition.oid
    ) as function_result_actual,
    function_definition.proconfig,
    pg_catalog.pg_get_userbyid(function_definition.proowner) as owner_name,
    coalesce(pg_catalog.has_function_privilege(
      (select oid from app_roles where rolname = 'anon'),
      function_definition.oid,
      'EXECUTE'
    ), false) as anon_execute_actual,
    coalesce(pg_catalog.has_function_privilege(
      (select oid from app_roles where rolname = 'authenticated'),
      function_definition.oid,
      'EXECUTE'
    ), false) as authenticated_execute_actual,
    coalesce(pg_catalog.has_function_privilege(
      (select oid from app_roles where rolname = 'service_role'),
      function_definition.oid,
      'EXECUTE'
    ), false) as service_role_execute_actual,
    coalesce((
      select pg_catalog.array_agg(
        case
          when privilege.grantee = 0 then 'PUBLIC'
          else pg_catalog.pg_get_userbyid(privilege.grantee)::text
        end
        order by case
          when privilege.grantee = 0 then 'PUBLIC'
          else pg_catalog.pg_get_userbyid(privilege.grantee)::text
        end collate "C"
      )
      from pg_catalog.aclexplode(coalesce(
        function_definition.proacl,
        pg_catalog.acldefault('f'::"char", function_definition.proowner)
      )) as privilege
      where privilege.privilege_type = 'EXECUTE'
        and not privilege.is_grantable
        and privilege.grantor = function_definition.proowner
    ), '{}'::text[]) as executors_actual,
    coalesce((
      select count(*)
      from pg_catalog.aclexplode(coalesce(
        function_definition.proacl,
        pg_catalog.acldefault('f'::"char", function_definition.proowner)
      )) as privilege
      where privilege.privilege_type <> 'EXECUTE'
         or privilege.is_grantable
         or privilege.grantor <> function_definition.proowner
    ), 0)::integer as invalid_acl_count
  from approved_additional_security_definers as expected
  left join pg_catalog.pg_proc as function_definition
    on function_definition.pronamespace = 'public'::pg_catalog.regnamespace
   and function_definition.prosecdef
   and function_definition.proname = expected.function_name
   and pg_catalog.pg_get_function_identity_arguments(
     function_definition.oid
   ) = expected.identity_arguments
),
additional_security_definer_contract as (
  select
    count(oid)::integer as installed_count,
    count(*) filter (
      where oid is null
         or owner_name <> 'postgres'
         or (
           function_result is not null
           and function_result_actual is distinct from function_result
         )
         or proconfig is distinct from function_config
         or executors_actual is distinct from executors
         or anon_execute_actual is distinct from anon_execute
         or authenticated_execute_actual is distinct from authenticated_execute
         or service_role_execute_actual is distinct from service_role_execute
         or invalid_acl_count <> 0
    )::integer as violation_count
  from installed_additional_security_definers
),
restricted_security_definers as (
  select count(*)::integer as function_count
  from pg_catalog.pg_proc as function_definition
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = function_definition.pronamespace
  where namespace.nspname = 'public'
    and function_definition.prosecdef
    and pg_catalog.pg_get_function_result(function_definition.oid) <> 'trigger'
    and not coalesce(
      pg_catalog.has_function_privilege(
        (select oid from app_roles where rolname = 'anon'),
        function_definition.oid,
        'EXECUTE'
      ),
      false
    )
    and not coalesce(
      pg_catalog.has_function_privilege(
        (select oid from app_roles where rolname = 'authenticated'),
        function_definition.oid,
        'EXECUTE'
      ),
      false
    )
    and coalesce(
      pg_catalog.has_function_privilege(
        (select oid from app_roles where rolname = 'service_role'),
        function_definition.oid,
        'EXECUTE'
      ),
      false
    )
),
exposed_security_definer_exception as (
  select count(*)::integer as function_count
  from pg_catalog.pg_proc as function_definition
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = function_definition.pronamespace
  where namespace.nspname = 'public'
    and function_definition.prosecdef
    and function_definition.proname =
        'trim_conversation_messages_to_latest_50'
    and pg_catalog.pg_get_function_identity_arguments(
      function_definition.oid
    ) = ''
    and pg_catalog.pg_get_function_result(function_definition.oid) = 'trigger'
    and coalesce(
      pg_catalog.has_function_privilege(
        (select oid from app_roles where rolname = 'anon'),
        function_definition.oid,
        'EXECUTE'
      ),
      false
    )
    and coalesce(
      pg_catalog.has_function_privilege(
        (select oid from app_roles where rolname = 'authenticated'),
        function_definition.oid,
        'EXECUTE'
      ),
      false
    )
    and coalesce(
      pg_catalog.has_function_privilege(
        (select oid from app_roles where rolname = 'service_role'),
        function_definition.oid,
        'EXECUTE'
      ),
      false
    )
),
hardened_security_definer_exception as (
  select count(*)::integer as function_count
  from pg_catalog.pg_proc as function_definition
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = function_definition.pronamespace
  where namespace.nspname = 'public'
    and function_definition.prosecdef
    and function_definition.proname =
        'trim_conversation_messages_to_latest_50'
    and pg_catalog.pg_get_function_identity_arguments(
      function_definition.oid
    ) = ''
    and pg_catalog.pg_get_function_result(function_definition.oid) = 'trigger'
    and function_definition.proconfig =
        array['search_path=pg_catalog, pg_temp']::text[]
    and not coalesce(
      pg_catalog.has_function_privilege(
        (select oid from app_roles where rolname = 'anon'),
        function_definition.oid, 'EXECUTE'
      ), false
    )
    and not coalesce(
      pg_catalog.has_function_privilege(
        (select oid from app_roles where rolname = 'authenticated'),
        function_definition.oid, 'EXECUTE'
      ), false
    )
    and coalesce(
      pg_catalog.has_function_privilege(
        (select oid from app_roles where rolname = 'service_role'),
        function_definition.oid, 'EXECUTE'
      ), false
    )
),
unsupported_default_acl_types as (
  select count(*)::integer as unsupported_count
  from pg_catalog.pg_default_acl
  where defaclobjtype not in ('r', 'S', 'f', 'T', 'n')
),
authorization_result as (
  select pg_catalog.jsonb_build_object(
    'server_version_num',
      current_setting('server_version_num')::integer,
    'fingerprint_sha256',
      pg_catalog.encode(
        pg_catalog.sha256(
          pg_catalog.convert_to(payload.payload_text, 'UTF8')
        ),
        'hex'
      ),
    'record_count', payload.record_count,
    'grant_tuple_count', payload.grant_tuple_count,
    'required_roles', required.role_names,
    'role_fingerprint_sha256',
      pg_catalog.encode(
        pg_catalog.sha256(
          pg_catalog.convert_to(role_payload.payload_text, 'UTF8')
        ),
        'hex'
      ),
    'role_record_count', role_payload.record_count,
    'database_container_fingerprint_sha256',
      pg_catalog.encode(
        pg_catalog.sha256(
          pg_catalog.convert_to(
            database_container.payload_text,
            'UTF8'
          )
        ),
        'hex'
      ),
    'database_container_record_count',
      database_container.record_count,
    'required_extensions', required_extension.descriptors,
    'extension_fingerprint_sha256',
      pg_catalog.encode(
        pg_catalog.sha256(
          pg_catalog.convert_to(
            extension_contract.payload_text,
            'UTF8'
          )
        ),
        'hex'
      ),
    'extension_record_count', extension_contract.record_count,
    'extension_contract_invariant_violation_count',
      extension_contract_invariants.violation_count,
    'extension_contract_unsupported_class_count',
      extension_contract_invariants.unsupported_class_count,
    'core_table_app_grant_tuple_count', core_grants.grant_count,
    'core_table_app_grant_option_count',
      core_grant_stats.grant_option_count,
    'core_table_app_grant_row_count', core_grant_stats.row_count,
    'core_workspace_hardened_valid', hardened_workspace.valid,
    'container_recovery_invariant_violation_count',
      container_invariants.violation_count,
    'extension_recovery_invariant_violation_count',
      extension_invariants.violation_count,
    'reviewed_recovery_cohort_count', reviewed_cohort.present_count,
    'whatsapp_function_count', whatsapp_functions.function_count,
    'whatsapp_foundation_match_count', whatsapp_functions.foundation_match_count,
    'whatsapp_link_match_count', whatsapp_functions.link_match_count,
    'whatsapp_trigger_count', whatsapp_functions.trigger_count,
    'whatsapp_trigger_match_count', whatsapp_functions.trigger_match_count,
    'account_workspace_function_count', account_workspace_functions.function_count,
    'account_workspace_match_count', account_workspace_functions.match_count,
    'workspace_member_function_count', workspace_member_functions.function_count,
    'workspace_member_match_count', workspace_member_functions.match_count,
    'capacity_function_count', capacity_functions.function_count,
    'capacity_stage_match_counts', capacity_functions.stage_match_counts,
    'capacity_trigger_count', capacity_functions.trigger_count,
    'capacity_trigger_match_counts', capacity_functions.trigger_match_counts,
    'account_deletion_function_count', deletion_functions.function_count,
    'account_deletion_match_count', deletion_functions.match_count,
    'account_deletion_trigger_count', deletion_functions.trigger_count,
    'account_deletion_trigger_match_count', deletion_functions.trigger_match_count,
    'reviewed_security_definer_function_count', reviewed_functions.installed_count,
    'reviewed_security_definer_contract_violation_count', reviewed_functions.violation_count,
    'public_security_definer_function_count',
      security_definer_totals.function_count,
    'restricted_security_definer_function_count',
      restricted_functions.function_count,
    'approved_additional_security_definer_function_count',
      additional_security_definers.installed_count,
    'additional_security_definer_contract_violation_count',
      additional_security_definers.violation_count,
    'exposed_security_definer_exception_count',
      exposed_exception.function_count,
    'hardened_security_definer_exception_count',
      hardened_exception.function_count,
    'unsupported_default_acl_type_count', unsupported.unsupported_count,
    'unresolved_role_oid_count', unresolved.unresolved_count
  ) as value
  from canonical_payload as payload
  cross join canonical_role_payload as role_payload
  cross join database_container_payload as database_container
  cross join extension_contract_payload as extension_contract
  cross join required_extensions as required_extension
  cross join extension_contract_invariants as extension_contract_invariants
  cross join required_roles as required
  cross join core_table_app_grants as core_grants
  cross join core_table_app_grant_stats as core_grant_stats
  cross join hardened_workspace_profile as hardened_workspace
  cross join container_recovery_invariants as container_invariants
  cross join extension_recovery_invariants as extension_invariants
  cross join reviewed_recovery_cohort as reviewed_cohort
  cross join reviewed_security_definer_contract as reviewed_functions
  cross join whatsapp_definer_contract as whatsapp_functions
  cross join account_deletion_definer_contract as deletion_functions
  cross join account_workspace_definer_contract as account_workspace_functions
  cross join workspace_member_definer_contract as workspace_member_functions
  cross join capacity_definer_contract as capacity_functions
  cross join public_security_definer_totals as security_definer_totals
  cross join restricted_security_definers as restricted_functions
  cross join additional_security_definer_contract as additional_security_definers
  cross join exposed_security_definer_exception as exposed_exception
  cross join hardened_security_definer_exception as hardened_exception
  cross join unsupported_default_acl_types as unsupported
  cross join unresolved_roles as unresolved
)
select 'FANMIND_AUTHORIZATION|' || pg_catalog.encode(
  pg_catalog.convert_to(value::text, 'UTF8'),
  'hex'
)
from authorization_result;
`;

function fixedError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function boundaryError(part) {
  const error = fixedError("authorization_security_definer_boundary_invalid");
  error.boundary = part;
  return error;
}

function isRecord(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function sha256Utf8(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

function assertNoDuplicateJsonMembers(text) {
  const stack = [];
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === "{") {
      stack.push({ type: "object", keys: new Set() });
      continue;
    }
    if (character === "[") {
      stack.push({ type: "array" });
      continue;
    }
    if (character === "}" || character === "]") {
      stack.pop();
      continue;
    }
    if (character !== '"') continue;
    const start = index;
    let escaped = false;
    for (index += 1; index < text.length; index += 1) {
      if (escaped) {
        escaped = false;
      } else if (text[index] === "\\") {
        escaped = true;
      } else if (text[index] === '"') {
        break;
      }
    }
    let lookahead = index + 1;
    while (/\s/u.test(text[lookahead] ?? "")) lookahead += 1;
    const frame = stack.at(-1);
    if (text[lookahead] !== ":" || frame?.type !== "object") continue;
    let key;
    try {
      key = JSON.parse(text.slice(start, index + 1));
    } catch {
      throw fixedError("authorization_receipt_json_invalid");
    }
    if (frame.keys.has(key)) {
      throw fixedError("authorization_receipt_duplicate_member");
    }
    frame.keys.add(key);
  }
}

function isIsoUtc(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/u.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

function receiptPositiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

async function readStablePrivateReceipt(path) {
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (error) {
    if (error?.code === "ELOOP") {
      throw fixedError("authorization_receipt_not_regular");
    }
    throw fixedError("authorization_receipt_read_failed");
  }

  try {
    const before = await handle.stat({ bigint: true });
    if (!before.isFile() || before.nlink !== 1n) {
      throw fixedError("authorization_receipt_not_regular");
    }
    if (
      typeof process.getuid !== "function" ||
      before.uid !== BigInt(process.getuid())
    ) {
      throw fixedError("authorization_receipt_owner_mismatch");
    }
    if ((before.mode & 0o777n) !== 0o600n) {
      throw fixedError("authorization_receipt_permissions_invalid");
    }
    if (before.size <= 0n || before.size > BigInt(MAX_RECEIPT_BYTES)) {
      throw fixedError("authorization_receipt_size_invalid");
    }
    const bytes = await handle.readFile();
    const after = await handle.stat({ bigint: true });
    if (
      after.dev !== before.dev ||
      after.ino !== before.ino ||
      after.size !== before.size ||
      after.mtimeNs !== before.mtimeNs ||
      after.ctimeNs !== before.ctimeNs ||
      BigInt(bytes.length) !== before.size
    ) {
      bytes.fill(0);
      throw fixedError("authorization_receipt_changed_during_read");
    }
    return bytes;
  } finally {
    await handle.close();
  }
}

function parseFullReceiptV2(bytes) {
  let receipt;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    assertNoDuplicateJsonMembers(text);
    receipt = JSON.parse(text);
  } catch (error) {
    if (error?.code === "authorization_receipt_duplicate_member") throw error;
    throw fixedError("authorization_receipt_json_invalid");
  }
  if (!isRecord(receipt)) {
    throw fixedError("authorization_receipt_record_invalid");
  }
  const keys = Object.keys(receipt).sort();
  if (
    keys.length !== FULL_RECEIPT_V2_KEYS.length ||
    keys.some((key, index) => key !== FULL_RECEIPT_V2_KEYS[index])
  ) {
    throw fixedError("authorization_receipt_keys_invalid");
  }
  if (receipt.schemaVersion !== 2) {
    throw fixedError("authorization_receipt_schema_invalid");
  }
  if (!isIsoUtc(receipt.createdAt)) {
    throw fixedError("authorization_receipt_timestamp_invalid");
  }
  if (!FULL_BACKUP_BASENAME.test(receipt.sourceArtifactBasename)) {
    throw fixedError("authorization_receipt_artifact_invalid");
  }
  if (
    !SHA256.test(receipt.outerSha256) ||
    !SHA256.test(receipt.databasePartEncryptedSha256) ||
    !SHA256.test(receipt.databaseDumpSha256)
  ) {
    throw fixedError("authorization_receipt_hash_invalid");
  }
  if (!COMMIT.test(receipt.productionCommit)) {
    throw fixedError("authorization_receipt_commit_invalid");
  }
  if (
    !receiptPositiveInteger(receipt.databaseAclTocEntryCount) ||
    !receiptPositiveInteger(receipt.databaseDefaultAclTocEntryCount) ||
    !SHA256.test(receipt.databaseAclTocSha256)
  ) {
    throw fixedError("authorization_receipt_toc_invalid");
  }
  if (
    receipt.databasePrivilegesArchived !== true ||
    receipt.databaseOwnershipArchived !== true
  ) {
    throw fixedError("authorization_receipt_archive_invalid");
  }
  if (receipt.verifier !== "passed") {
    throw fixedError("authorization_receipt_verifier_invalid");
  }
  validateAuthorizationContract(receipt);
  return receipt;
}

async function readReceiptAuthorizationContract(receiptPath) {
  const path = clean(receiptPath);
  if (!isAbsolute(path) || /[\u0000\r\n]/u.test(path)) {
    throw fixedError("authorization_receipt_path_invalid");
  }
  const bytes = await readStablePrivateReceipt(path);
  try {
    return validateAuthorizationContract(parseFullReceiptV2(bytes));
  } finally {
    bytes.fill(0);
  }
}

function validateConnectionOptions(options) {
  if (!isRecord(options)) throw fixedError("authorization_options_invalid");
  const psqlBin = clean(options.psqlBin);
  const host = clean(options.host);
  const port = clean(options.port);
  const username = clean(options.username);
  const database = clean(options.database);
  if (!isAbsolute(psqlBin)) throw fixedError("authorization_psql_bin_invalid");
  if (!host || host.length > 255 || /[\u0000\r\n]/u.test(host)) {
    throw fixedError("authorization_host_invalid");
  }
  if (!/^\d{1,5}$/u.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw fixedError("authorization_port_invalid");
  }
  for (const [value, code] of [
    [username, "authorization_username_invalid"],
    [database, "authorization_database_invalid"],
  ]) {
    if (!value || Buffer.byteLength(value, "utf8") > 63 || /[\u0000\r\n]/u.test(value)) {
      throw fixedError(code);
    }
  }
  if (options.env !== undefined && !isRecord(options.env)) {
    throw fixedError("authorization_environment_invalid");
  }
  return Object.freeze({
    psqlBin,
    host,
    port,
    username,
    database,
    env: options.env ?? {},
  });
}

function psqlArguments(options) {
  return [
    ...PSQL_ARGS,
    "--host",
    options.host,
    "--port",
    options.port,
    "--username",
    options.username,
    "--dbname",
    options.database,
  ];
}

function psqlEnvironment(environment, applicationName) {
  const safeEnvironment = Object.fromEntries(
    Object.entries(environment).filter(([name]) => !name.startsWith("PG")),
  );
  for (const name of ALLOWED_LIBPQ_ENVIRONMENT) {
    if (Object.hasOwn(environment, name)) {
      safeEnvironment[name] = environment[name];
    }
  }
  return {
    ...safeEnvironment,
    LANG: "C",
    LC_ALL: "C",
    PGAPPNAME: applicationName,
    PGOPTIONS:
      "-c default_transaction_read_only=on " +
      "-c search_path=pg_catalog,pg_temp",
  };
}

function decodeHexJson(value, code) {
  if (!/^(?:[0-9a-f]{2})+$/u.test(value) || value.length > MAX_PROCESS_OUTPUT_BYTES) {
    throw fixedError(code);
  }
  try {
    const bytes = Buffer.from(value, "hex");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return JSON.parse(text);
  } catch {
    throw fixedError(code);
  }
}

function normalizeContractSource(value) {
  if (!isRecord(value)) throw fixedError("authorization_contract_invalid");
  if (isRecord(value.authorization_contract)) return value.authorization_contract;
  if (isRecord(value.authorizationContract)) return value.authorizationContract;
  if (isRecord(value.database_authorization_contract)) {
    return value.database_authorization_contract;
  }
  if (isRecord(value.databaseAuthorizationContract)) {
    return value.databaseAuthorizationContract;
  }
  if (isRecord(value.manifest)) return normalizeContractSource(value.manifest);
  return value;
}

function camelOrSnake(value, camelName, snakeName) {
  return value[camelName] ?? value[snakeName];
}

function validateRoleList(value) {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > MAX_REQUIRED_ROLES
  ) {
    throw fixedError("authorization_contract_roles_invalid");
  }
  const roles = value.map((role) => {
    const roleBytes = typeof role === "string"
      ? Buffer.from(role, "utf8")
      : Buffer.alloc(0);
    if (
      typeof role !== "string" ||
      !SAFE_ROLE.test(role) ||
      roleBytes.length > MAX_ROLE_BYTES ||
      new TextDecoder("utf-8", { fatal: true }).decode(roleBytes) !== role
    ) {
      throw fixedError("authorization_contract_roles_invalid");
    }
    return role;
  });
  const sorted = [...roles].sort((left, right) =>
    Buffer.compare(Buffer.from(left, "utf8"), Buffer.from(right, "utf8")),
  );
  if (
    roles.some((role, index) => role !== sorted[index]) ||
    new Set(roles).size !== roles.length
  ) {
    throw fixedError("authorization_contract_roles_invalid");
  }
  return Object.freeze(roles);
}

function validateExtensionList(value) {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > MAX_REQUIRED_EXTENSIONS
  ) {
    throw fixedError("authorization_contract_extensions_invalid");
  }
  const descriptors = value.map((descriptor) => {
    if (!isRecord(descriptor)) {
      throw fixedError("authorization_contract_extensions_invalid");
    }
    const keys = Object.keys(descriptor).sort();
    const expectedKeys = [
      "name",
      "owner",
      "relocatable",
      "schema",
      "schemaDefinitionArchived",
      "schemaOwner",
      "version",
    ].sort();
    if (
      keys.length !== expectedKeys.length ||
      keys.some((key, index) => key !== expectedKeys[index]) ||
      !SAFE_TOC_IDENTIFIER.test(descriptor.name) ||
      !SAFE_TOC_IDENTIFIER.test(descriptor.schema) ||
      !SAFE_TOC_IDENTIFIER.test(descriptor.owner) ||
      !SAFE_TOC_IDENTIFIER.test(descriptor.schemaOwner) ||
      typeof descriptor.version !== "string" ||
      Buffer.byteLength(descriptor.version, "utf8") >
        MAX_EXTENSION_VERSION_BYTES ||
      !SAFE_EXTENSION_VERSION.test(descriptor.version) ||
      typeof descriptor.relocatable !== "boolean" ||
      typeof descriptor.schemaDefinitionArchived !== "boolean"
    ) {
      throw fixedError("authorization_contract_extensions_invalid");
    }
    return Object.freeze({
      name: descriptor.name,
      version: descriptor.version,
      schema: descriptor.schema,
      owner: descriptor.owner,
      relocatable: descriptor.relocatable,
      schemaOwner: descriptor.schemaOwner,
      schemaDefinitionArchived: descriptor.schemaDefinitionArchived,
    });
  });
  const sorted = [...descriptors].sort((left, right) =>
    Buffer.compare(Buffer.from(left.name, "utf8"), Buffer.from(right.name, "utf8")),
  );
  if (
    descriptors.some((descriptor, index) => descriptor.name !== sorted[index].name) ||
    new Set(descriptors.map((descriptor) => descriptor.name)).size !==
      descriptors.length
  ) {
    throw fixedError("authorization_contract_extensions_invalid");
  }
  return Object.freeze(descriptors);
}

function positiveInteger(value, maximum, code) {
  if (!Number.isSafeInteger(value) || value <= 0 || value > maximum) {
    throw fixedError(code);
  }
  return value;
}

export function validateAuthorizationContract(value) {
  const source = normalizeContractSource(value);
  const flatReceipt = source.databaseAuthorizationContractVersion !== undefined;
  const schemaVersion = flatReceipt
    ? source.databaseAuthorizationContractVersion
    : camelOrSnake(source, "schemaVersion", "schema_version");
  const canonicalization = flatReceipt
    ? CANONICALIZATION
    : camelOrSnake(source, "canonicalization", "canonicalization");
  const fingerprintSha256 = flatReceipt
    ? source.databaseAuthorizationFingerprintSha256
    : camelOrSnake(source, "fingerprintSha256", "fingerprint_sha256");
  const recordCount = flatReceipt
    ? source.databaseAuthorizationRecordCount
    : camelOrSnake(source, "recordCount", "record_count");
  const grantTupleCount = flatReceipt
    ? source.databaseAuthorizationGrantTupleCount
    : camelOrSnake(source, "grantTupleCount", "grant_tuple_count");
  const requiredRoles = validateRoleList(
    flatReceipt
      ? source.databaseAuthorizationRequiredRoles
      : camelOrSnake(source, "requiredRoles", "required_roles"),
  );
  const requiredRolesSha256 = flatReceipt
    ? source.databaseAuthorizationRequiredRolesSha256
    : camelOrSnake(source, "requiredRolesSha256", "required_roles_sha256");
  const roleFingerprintSha256 = flatReceipt
    ? source.databaseAuthorizationRoleFingerprintSha256
    : camelOrSnake(
      source,
      "roleFingerprintSha256",
      "role_fingerprint_sha256",
    );
  const roleRecordCount = flatReceipt
    ? source.databaseAuthorizationRoleRecordCount
    : camelOrSnake(source, "roleRecordCount", "role_record_count");
  const databaseContainerFingerprintSha256 = flatReceipt
    ? source.databaseAuthorizationContainerFingerprintSha256
    : camelOrSnake(
      source,
      "databaseContainerFingerprintSha256",
      "database_container_fingerprint_sha256",
    );
  const databaseContainerRecordCount = flatReceipt
    ? source.databaseAuthorizationContainerRecordCount
    : camelOrSnake(
      source,
      "databaseContainerRecordCount",
      "database_container_record_count",
    );
  const requiredExtensions = validateExtensionList(
    flatReceipt
      ? source.databaseAuthorizationRequiredExtensions
      : camelOrSnake(source, "requiredExtensions", "required_extensions"),
  );
  const requiredExtensionsSha256 = flatReceipt
    ? source.databaseAuthorizationRequiredExtensionsSha256
    : camelOrSnake(
      source,
      "requiredExtensionsSha256",
      "required_extensions_sha256",
    );
  const extensionFingerprintSha256 = flatReceipt
    ? source.databaseAuthorizationExtensionFingerprintSha256
    : camelOrSnake(
      source,
      "extensionFingerprintSha256",
      "extension_fingerprint_sha256",
    );
  const extensionRecordCount = flatReceipt
    ? source.databaseAuthorizationExtensionRecordCount
    : camelOrSnake(
      source,
      "extensionRecordCount",
      "extension_record_count",
    );
  const coreTableAppGrantTupleCount = flatReceipt
    ? source.databaseCoreTableAppGrantTupleCount
    : camelOrSnake(
      source,
      "coreTableAppGrantTupleCount",
      "core_table_app_grant_tuple_count",
    );
  const restrictedSecurityDefinerFunctionCount = flatReceipt
    ? source.databaseRestrictedSecurityDefinerFunctionCount
    : camelOrSnake(
      source,
      "restrictedSecurityDefinerFunctionCount",
      "restricted_security_definer_function_count",
    );

  if (schemaVersion !== SCHEMA_VERSION) {
    throw fixedError("authorization_contract_schema_invalid");
  }
  if (canonicalization !== CANONICALIZATION) {
    throw fixedError("authorization_contract_canonicalization_invalid");
  }
  if (typeof fingerprintSha256 !== "string" || !SHA256.test(fingerprintSha256)) {
    throw fixedError("authorization_contract_fingerprint_invalid");
  }
  positiveInteger(
    recordCount,
    MAX_RECORD_COUNT,
    "authorization_contract_record_count_invalid",
  );
  positiveInteger(
    grantTupleCount,
    MAX_GRANT_TUPLE_COUNT,
    "authorization_contract_grant_count_invalid",
  );
  if (
    typeof requiredRolesSha256 !== "string" ||
    !SHA256.test(requiredRolesSha256) ||
    requiredRolesSha256 !== sha256Utf8(JSON.stringify(requiredRoles))
  ) {
    throw fixedError("authorization_contract_roles_sha_invalid");
  }
  if (typeof roleFingerprintSha256 !== "string" || !SHA256.test(roleFingerprintSha256)) {
    throw fixedError("authorization_contract_role_fingerprint_invalid");
  }
  positiveInteger(
    roleRecordCount,
    MAX_ROLE_RECORD_COUNT,
    "authorization_contract_role_record_count_invalid",
  );
  if (
    typeof databaseContainerFingerprintSha256 !== "string" ||
    !SHA256.test(databaseContainerFingerprintSha256)
  ) {
    throw fixedError("authorization_contract_database_container_fingerprint_invalid");
  }
  positiveInteger(
    databaseContainerRecordCount,
    MAX_DATABASE_CONTAINER_RECORD_COUNT,
    "authorization_contract_database_container_record_count_invalid",
  );
  if (
    typeof requiredExtensionsSha256 !== "string" ||
    !SHA256.test(requiredExtensionsSha256) ||
    requiredExtensionsSha256 !== sha256Utf8(JSON.stringify(requiredExtensions))
  ) {
    throw fixedError("authorization_contract_extensions_sha_invalid");
  }
  if (
    typeof extensionFingerprintSha256 !== "string" ||
    !SHA256.test(extensionFingerprintSha256)
  ) {
    throw fixedError("authorization_contract_extension_fingerprint_invalid");
  }
  positiveInteger(
    extensionRecordCount,
    MAX_EXTENSION_RECORD_COUNT,
    "authorization_contract_extension_record_count_invalid",
  );
  if (!ACCEPTED_CORE_TABLE_APP_GRANT_TUPLE_COUNTS.has(coreTableAppGrantTupleCount)) {
    throw fixedError("authorization_contract_core_grants_invalid");
  }
  if (
    !RESTRICTED_SECURITY_DEFINER_FUNCTION_COUNTS.has(
      restrictedSecurityDefinerFunctionCount,
    )
  ) {
    throw fixedError("authorization_contract_security_definers_invalid");
  }

  return Object.freeze({
    schemaVersion,
    canonicalization,
    fingerprintSha256,
    recordCount,
    grantTupleCount,
    requiredRoles,
    requiredRolesSha256,
    roleFingerprintSha256,
    roleRecordCount,
    databaseContainerFingerprintSha256,
    databaseContainerRecordCount,
    requiredExtensions,
    requiredExtensionsSha256,
    extensionFingerprintSha256,
    extensionRecordCount,
    coreTableAppGrantTupleCount,
    restrictedSecurityDefinerFunctionCount,
  });
}

function contractFromDatabasePayload(value) {
  if (!isRecord(value)) throw fixedError("authorization_query_result_invalid");
  if (
    !Number.isSafeInteger(value.server_version_num) ||
    value.server_version_num < 170000 ||
    value.server_version_num >= 180000
  ) {
    throw fixedError("authorization_server_version_invalid");
  }
  if (value.unsupported_default_acl_type_count !== 0) {
    throw fixedError("authorization_default_acl_type_unsupported");
  }
  if (value.unresolved_role_oid_count !== 0) {
    throw fixedError("authorization_role_oid_unresolved");
  }
  if (value.core_table_app_grant_option_count !== 0) {
    throw fixedError("authorization_core_grant_option_unsupported");
  }
  const legacyCoreGrantProfile =
    value.core_table_app_grant_tuple_count === CORE_TABLE_APP_GRANT_TUPLE_COUNT &&
    value.core_table_app_grant_row_count === CORE_TABLE_APP_GRANT_TUPLE_COUNT &&
    value.core_workspace_hardened_valid === false;
  const hardenedCoreGrantProfile =
    value.core_table_app_grant_tuple_count === HARDENED_CORE_TABLE_APP_GRANT_TUPLE_COUNT &&
    value.core_table_app_grant_row_count === HARDENED_CORE_TABLE_APP_GRANT_TUPLE_COUNT &&
    value.core_workspace_hardened_valid === true;
  if (!legacyCoreGrantProfile && !hardenedCoreGrantProfile) {
    throw fixedError("authorization_core_grant_matrix_invalid");
  }
  if (value.container_recovery_invariant_violation_count !== 0) {
    throw fixedError("authorization_container_recovery_invariant_invalid");
  }
  if (value.extension_recovery_invariant_violation_count !== 0) {
    throw fixedError("authorization_extension_recovery_invariant_invalid");
  }
  if (value.extension_contract_unsupported_class_count !== 0) {
    throw fixedError("authorization_extension_class_unsupported");
  }
  if (value.extension_contract_invariant_violation_count !== 0) {
    throw fixedError("authorization_extension_contract_invariant_invalid");
  }
  // Exactly three WhatsApp states exist: absent, foundation, foundation plus
  // link. A partial, drifted or overloaded set is rejected. The remaining
  // functions must still match one of the unchanged base generations.
  const whatsappTotal = value.whatsapp_function_count ?? 0;
  const whatsappCohort = [
    { total: 0, foundation: 0, link: 0, triggers: 0, restricted: 0 },
    { total: 5, foundation: 5, link: 0, triggers: 1, restricted: 4 },
    { total: 6, foundation: 5, link: 1, triggers: 1, restricted: 5 },
  ].find((cohort) =>
    cohort.total === whatsappTotal &&
    cohort.foundation === (value.whatsapp_foundation_match_count ?? 0) &&
    cohort.link === (value.whatsapp_link_match_count ?? 0) &&
    cohort.triggers === (value.whatsapp_trigger_count ?? 0) &&
    cohort.triggers === (value.whatsapp_trigger_match_count ?? 0));
  if (!whatsappCohort) {
    throw boundaryError("whatsapp");
  }
  // Account deletion inventory: absent, or all four functions with their
  // three enabled triggers.
  const deletionTotal = value.account_deletion_function_count ?? 0;
  const deletionCohort = [
    { total: 0, match: 0, triggers: 0, restricted: 0 },
    { total: 4, match: 4, triggers: 3, restricted: 1 },
  ].find((cohort) =>
    cohort.total === deletionTotal &&
    cohort.match === (value.account_deletion_match_count ?? 0) &&
    cohort.triggers === (value.account_deletion_trigger_count ?? 0) &&
    cohort.triggers === (value.account_deletion_trigger_match_count ?? 0));
  if (!deletionCohort) {
    throw boundaryError("account_deletion");
  }
  // Account workspace provisioning: absent, or both functions. Only the Admin
  // handover function is restricted to service_role.
  const workspaceTotal = value.account_workspace_function_count ?? 0;
  const workspaceCohort = [
    { total: 0, match: 0, restricted: 0 },
    { total: 2, match: 2, restricted: 1 },
  ].find((cohort) =>
    cohort.total === workspaceTotal &&
    cohort.match === (value.account_workspace_match_count ?? 0));
  if (!workspaceCohort) {
    throw boundaryError("account_workspace");
  }
  // Workspace member boundary: absent, or its one function. It is executable by
  // authenticated and therefore not part of the restricted count.
  const memberTotal = value.workspace_member_function_count ?? 0;
  if (![0, 1].includes(memberTotal) ||
      (value.workspace_member_match_count ?? 0) !== memberTotal) {
    throw boundaryError("workspace_member");
  }
  // Billing ledger, AI credit and purchase: nothing, or complete up to one stage.
  const capacityTotal = value.capacity_function_count ?? 0;
  const noStages = CAPACITY_DEFINER_STATES[0].stages;
  const capacityStages = value.capacity_stage_match_counts ?? noStages;
  const capacityTriggers = value.capacity_trigger_match_counts ?? noStages;
  const capacityTriggerTotal = value.capacity_trigger_count ?? 0;
  const capacityState = CAPACITY_DEFINER_STATES.find((state) =>
    state.total === capacityTotal &&
    state.triggers.reduce((sum, count) => sum + count, 0) === capacityTriggerTotal &&
    JSON.stringify(state.stages) === JSON.stringify(capacityStages) &&
    JSON.stringify(state.triggers) === JSON.stringify(capacityTriggers));
  if (!capacityState) {
    const complete = CAPACITY_DEFINER_STATES.at(-1);
    const first = CAPACITY_DEFINER_STAGES.findIndex((_, index) =>
      capacityStages?.[index] !== complete.stages[index] ||
      capacityTriggers?.[index] !== complete.triggers[index]);
    throw boundaryError(`capacity_${CAPACITY_DEFINER_STAGES.at(first)}`);
  }
  const withoutCohorts = (count, delta) =>
    delta === 0 ? count : Number.isInteger(count) ? count - delta : Number.NaN;
  const publicBaseCount = withoutCohorts(
    value.public_security_definer_function_count,
    whatsappCohort.total + deletionCohort.total + workspaceCohort.total +
      memberTotal + capacityState.total);
  const restrictedBaseCount = withoutCohorts(
    value.restricted_security_definer_function_count,
    whatsappCohort.restricted + deletionCohort.restricted +
      workspaceCohort.restricted + capacityState.restricted);
  const legacySecurityDefinerContract =
    value.reviewed_recovery_cohort_count === 0 &&
    publicBaseCount === 13 &&
    restrictedBaseCount === 12 &&
    value.approved_additional_security_definer_function_count === 0;
  const currentSecurityDefinerContract =
    value.reviewed_recovery_cohort_count === 0 &&
    publicBaseCount === 20 &&
    restrictedBaseCount === 13 &&
    value.approved_additional_security_definer_function_count === 7 &&
    value.additional_security_definer_contract_violation_count === 0;
  const reviewedSecurityDefinerContract =
    publicBaseCount === 39 &&
    restrictedBaseCount === 29 &&
    value.approved_additional_security_definer_function_count === 7 &&
    value.additional_security_definer_contract_violation_count === 0 &&
    value.reviewed_recovery_cohort_count === 19 &&
    value.reviewed_security_definer_function_count === 39 &&
    value.reviewed_security_definer_contract_violation_count === 0 &&
    value.exposed_security_definer_exception_count === 0 &&
    value.hardened_security_definer_exception_count === 1;
  if (
    !(legacySecurityDefinerContract || currentSecurityDefinerContract || reviewedSecurityDefinerContract) ||
    !(
      (value.exposed_security_definer_exception_count === 1 &&
        value.hardened_security_definer_exception_count === 0) ||
      (value.exposed_security_definer_exception_count === 0 &&
        value.hardened_security_definer_exception_count === 1)
    )
  ) {
    throw boundaryError("base");
  }
  const requiredRoles = value.required_roles;
  if (!Array.isArray(requiredRoles)) {
    throw fixedError("authorization_query_result_invalid");
  }
  return validateAuthorizationContract({
    schemaVersion: SCHEMA_VERSION,
    canonicalization: CANONICALIZATION,
    fingerprintSha256: value.fingerprint_sha256,
    recordCount: Number(value.record_count),
    grantTupleCount: Number(value.grant_tuple_count),
    requiredRoles,
    requiredRolesSha256: sha256Utf8(JSON.stringify(requiredRoles)),
    roleFingerprintSha256: value.role_fingerprint_sha256,
    roleRecordCount: Number(value.role_record_count),
    databaseContainerFingerprintSha256:
      value.database_container_fingerprint_sha256,
    databaseContainerRecordCount:
      Number(value.database_container_record_count),
    requiredExtensions: value.required_extensions,
    requiredExtensionsSha256: sha256Utf8(
      JSON.stringify(validateExtensionList(value.required_extensions)),
    ),
    extensionFingerprintSha256: value.extension_fingerprint_sha256,
    extensionRecordCount: Number(value.extension_record_count),
    coreTableAppGrantTupleCount: value.core_table_app_grant_tuple_count,
    restrictedSecurityDefinerFunctionCount:
      value.restricted_security_definer_function_count,
  });
}

function transactionPrefix() {
  return String.raw`begin isolation level repeatable read, read only;
set local search_path = pg_catalog, pg_temp;
set local standard_conforming_strings = on;
`;
}

function initialSnapshotSql() {
  return `${transactionPrefix()}select 'FANMIND_SNAPSHOT|' || pg_catalog.pg_export_snapshot();
-- FANMIND_AUTHORIZATION_FRAME
${DATABASE_AUTHORIZATION_CONTRACT_SQL}
select 'FANMIND_READY';
`;
}

function oneShotAuthorizationSql(
  authorizationSql = DATABASE_AUTHORIZATION_CONTRACT_SQL,
) {
  return `${transactionPrefix()}-- FANMIND_AUTHORIZATION_FRAME
${authorizationSql}
rollback;
`;
}

export function authorizationContractSqlExcludingTargetLogin(targetLoginRole) {
  const role = clean(targetLoginRole);
  if (
    !role ||
    Buffer.byteLength(role, "utf8") > 63 ||
    /[\u0000\r\n]/u.test(role)
  ) {
    throw fixedError("authorization_target_projection_role_invalid");
  }
  const loginSeed = `  select login_role.oid
  from pg_catalog.pg_roles as login_role
  where login_role.rolcanlogin`;
  const projectedLoginSeed = `${loginSeed}
    and login_role.rolname <> ${encodedRoleSql(role)}`;
  const segments = DATABASE_AUTHORIZATION_CONTRACT_SQL.split(loginSeed);
  if (segments.length !== 2) {
    throw fixedError("authorization_target_projection_sql_invalid");
  }
  return segments.join(projectedLoginSeed);
}

function spawnPsql(options, applicationName) {
  let child;
  try {
    child = spawn(options.psqlBin, psqlArguments(options), {
      shell: false,
      stdio: ["pipe", "pipe", "pipe"],
      env: psqlEnvironment(options.env, applicationName),
    });
  } catch {
    throw fixedError("authorization_psql_start_failed");
  }
  return child;
}

function collectProcess(child, input, expectedFrame) {
  return new Promise((resolvePromise, reject) => {
    let stdout = Buffer.alloc(0);
    let stderrBytes = 0;
    let settled = false;
    const timeout = setTimeout(() => {
      finish(fixedError("authorization_query_timeout"));
      child.kill("SIGTERM");
    }, INITIAL_QUERY_TIMEOUT_MS);

    function finish(error, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (error) reject(error);
      else resolvePromise(value);
    }

    child.once("error", () => {
      finish(fixedError("authorization_psql_start_failed"));
    });
    child.stdin.once("error", () => {
      finish(fixedError("authorization_query_failed"));
    });
    child.stdout.on("data", (chunk) => {
      if (stdout.length + chunk.length > MAX_PROCESS_OUTPUT_BYTES) {
        finish(fixedError("authorization_query_output_invalid"));
        child.kill("SIGTERM");
        return;
      }
      stdout = Buffer.concat([stdout, chunk]);
    });
    child.stderr.on("data", (chunk) => {
      stderrBytes += chunk.length;
      if (stderrBytes > MAX_PROCESS_OUTPUT_BYTES) {
        finish(fixedError("authorization_query_output_invalid"));
        child.kill("SIGTERM");
      }
    });
    child.once("close", (code) => {
      if (settled) return;
      if (code !== 0) {
        finish(fixedError("authorization_query_failed"));
        return;
      }
      let text;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(stdout);
      } catch {
        finish(fixedError("authorization_query_output_invalid"));
        return;
      }
      const lines = text.split(/\r?\n/u).filter(Boolean);
      if (lines.length !== 1 || !lines[0].startsWith(`${expectedFrame}|`)) {
        finish(fixedError("authorization_query_output_invalid"));
        return;
      }
      finish(null, lines[0].slice(expectedFrame.length + 1));
    });

    child.stdin.end(input);
  });
}

export async function captureDatabaseAuthorizationContract(options) {
  const connection = validateConnectionOptions(options);
  const child = spawnPsql(connection, "fanmind-authorization-target-snapshot");
  const frame = await collectProcess(
    child,
    oneShotAuthorizationSql(),
    "FANMIND_AUTHORIZATION",
  );
  return contractFromDatabasePayload(
    decodeHexJson(frame, "authorization_query_output_invalid"),
  );
}

export async function captureProjectedTargetAuthorizationContract(options) {
  const connection = validateConnectionOptions(options);
  const child = spawnPsql(
    connection,
    "fanmind-authorization-target-projected-snapshot",
  );
  const frame = await collectProcess(
    child,
    oneShotAuthorizationSql(
      authorizationContractSqlExcludingTargetLogin(connection.username),
    ),
    "FANMIND_AUTHORIZATION",
  );
  return contractFromDatabasePayload(
    decodeHexJson(frame, "authorization_query_output_invalid"),
  );
}

function waitForSnapshotFrames(child) {
  return new Promise((resolvePromise, reject) => {
    let pending = Buffer.alloc(0);
    let outputBytes = 0;
    let stderrBytes = 0;
    let snapshotId;
    let contract;
    let settled = false;
    const timeout = setTimeout(() => {
      fail(fixedError("authorization_query_timeout"));
    }, INITIAL_QUERY_TIMEOUT_MS);

    function fail(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      child.kill("SIGTERM");
      reject(error);
    }

    function succeed() {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolvePromise({ snapshotId, contract });
    }

    function processLine(lineBytes) {
      let line;
      try {
        line = new TextDecoder("utf-8", { fatal: true }).decode(lineBytes);
      } catch {
        fail(fixedError("authorization_query_output_invalid"));
        return;
      }
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (!line) return;
      if (line.startsWith("FANMIND_SNAPSHOT|")) {
        if (snapshotId !== undefined) {
          fail(fixedError("authorization_query_output_invalid"));
          return;
        }
        const candidate = line.slice("FANMIND_SNAPSHOT|".length);
        if (!SNAPSHOT_ID.test(candidate)) {
          fail(fixedError("authorization_snapshot_id_invalid"));
          return;
        }
        snapshotId = candidate;
        return;
      }
      if (line.startsWith("FANMIND_AUTHORIZATION|")) {
        if (contract !== undefined) {
          fail(fixedError("authorization_query_output_invalid"));
          return;
        }
        try {
          contract = contractFromDatabasePayload(
            decodeHexJson(
              line.slice("FANMIND_AUTHORIZATION|".length),
              "authorization_query_output_invalid",
            ),
          );
        } catch (error) {
          fail(error);
        }
        return;
      }
      if (line === "FANMIND_READY") {
        if (!snapshotId || !contract) {
          fail(fixedError("authorization_query_output_invalid"));
          return;
        }
        succeed();
        return;
      }
      fail(fixedError("authorization_query_output_invalid"));
    }

    child.once("error", () => {
      fail(fixedError("authorization_psql_start_failed"));
    });
    child.stdin.once("error", () => {
      fail(fixedError("authorization_query_failed"));
    });
    child.stdout.on("data", (chunk) => {
      outputBytes += chunk.length;
      if (outputBytes > MAX_PROCESS_OUTPUT_BYTES) {
        fail(fixedError("authorization_query_output_invalid"));
        return;
      }
      pending = Buffer.concat([pending, chunk]);
      let newline;
      while ((newline = pending.indexOf(0x0a)) >= 0) {
        const line = pending.subarray(0, newline);
        pending = pending.subarray(newline + 1);
        processLine(line);
        if (settled) return;
      }
    });
    child.stderr.on("data", (chunk) => {
      stderrBytes += chunk.length;
      if (stderrBytes > MAX_PROCESS_OUTPUT_BYTES) {
        fail(fixedError("authorization_query_output_invalid"));
      }
    });
    child.once("close", () => {
      if (!settled) fail(fixedError("authorization_snapshot_closed"));
    });
  });
}

function closeSnapshotProcess(child) {
  return new Promise((resolvePromise, reject) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      if (child.exitCode === 0) resolvePromise();
      else reject(fixedError("authorization_snapshot_close_failed"));
      return;
    }
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGTERM");
      reject(fixedError("authorization_snapshot_close_failed"));
    }, CLOSE_TIMEOUT_MS);
    child.once("error", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(fixedError("authorization_snapshot_close_failed"));
    });
    child.once("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (code === 0) resolvePromise();
      else reject(fixedError("authorization_snapshot_close_failed"));
    });
    child.stdin.end("rollback;\n\\q\n");
  });
}

export async function openDatabaseAuthorizationSnapshot(options) {
  const connection = validateConnectionOptions(options);
  const child = spawnPsql(connection, "fanmind-authorization-source-snapshot");
  const framesPromise = waitForSnapshotFrames(child);
  child.stdin.write(initialSnapshotSql());
  const frames = await framesPromise;
  let closed = false;
  return Object.freeze({
    snapshotId: frames.snapshotId,
    contract: frames.contract,
    close: async () => {
      if (closed) return;
      closed = true;
      await closeSnapshotProcess(child);
    },
  });
}

function encodedRoleSql(role) {
  const hex = Buffer.from(role, "utf8").toString("hex");
  return "pg_catalog.convert_from(" +
    `pg_catalog.decode('${hex}', 'hex'), ` +
    "'UTF8')";
}

function targetRoleQuery(requiredRoles) {
  const rows = requiredRoles
    .map((role) => `(${encodedRoleSql(role)})`)
    .join(",\n");
  return String.raw`${transactionPrefix()}with recursive required_roles(role_name) as (
  values ${rows}
), present_roles as (
  select role_definition.oid, role_definition.rolname
  from required_roles as required
  join pg_catalog.pg_roles as role_definition
    on role_definition.rolname = required.role_name
),
${DATABASE_CONTAINER_CTES_SQL},
${EXTENSION_CONTRACT_CTES_SQL},
role_component(role_oid) as (
  select present.oid from present_roles as present

  union

  select membership_endpoint.role_oid
  from pg_catalog.pg_auth_members as membership
  join role_component as connected_role
    on connected_role.role_oid in (
      membership.member,
      membership.roleid,
      membership.grantor
    )
  cross join lateral (
    values
      (membership.member),
      (membership.roleid),
      (membership.grantor)
  ) as membership_endpoint(role_oid)
), canonical_role_records as (
  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        '${CANONICALIZATION}',
        'role',
        '',
        role_definition.rolname,
        '',
        null,
        'attributes',
        pg_catalog.jsonb_build_array(
          role_definition.rolsuper,
          role_definition.rolinherit,
          role_definition.rolcreaterole,
          role_definition.rolcreatedb,
          role_definition.rolcanlogin,
          role_definition.rolreplication,
          role_definition.rolbypassrls,
          role_definition.rolconnlimit,
          case
            when role_definition.rolvaliduntil is null then null
            when role_definition.rolvaliduntil =
                 'infinity'::pg_catalog.timestamptz
              then 'infinity'
            when role_definition.rolvaliduntil =
                 '-infinity'::pg_catalog.timestamptz
              then '-infinity'
            else pg_catalog.to_char(
              role_definition.rolvaliduntil at time zone 'UTC',
              'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
            )
          end,
          coalesce((
            select pg_catalog.jsonb_agg(
              role_setting.setting
              order by role_setting.setting collate "C"
            )
            from pg_catalog.unnest(role_definition.rolconfig)
              as role_setting(setting)
          ), '[]'::pg_catalog.jsonb)
        )
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex
  from role_component as connected_role
  join pg_catalog.pg_roles as role_definition
    on role_definition.oid = connected_role.role_oid

  union all

  select pg_catalog.encode(
    pg_catalog.convert_to(
      pg_catalog.jsonb_build_array(
        '${CANONICALIZATION}',
        'role_membership',
        '',
        member_role.rolname,
        parent_role.rolname,
        null,
        'membership',
        pg_catalog.jsonb_build_array(
          grantor_role.rolname,
          membership.admin_option,
          membership.inherit_option,
          membership.set_option
        )
      )::text,
      'UTF8'
    ),
    'hex'
  ) as record_hex
  from pg_catalog.pg_auth_members as membership
  join role_component as connected_member
    on connected_member.role_oid = membership.member
  join pg_catalog.pg_roles as member_role
    on member_role.oid = membership.member
  join pg_catalog.pg_roles as parent_role
    on parent_role.oid = membership.roleid
  join pg_catalog.pg_roles as grantor_role
    on grantor_role.oid = membership.grantor
), role_payload as (
  select
    count(*)::integer as record_count,
    pg_catalog.encode(
      pg_catalog.sha256(
        pg_catalog.convert_to(
          coalesce(
            pg_catalog.string_agg(
              record_hex,
              E'\n'
              order by record_hex collate "C"
            ) || E'\n',
            ''
          ),
          'UTF8'
        )
      ),
      'hex'
    ) as fingerprint_sha256
  from canonical_role_records
), component_roles as (
  select coalesce(
    pg_catalog.jsonb_agg(
      role_definition.rolname
      order by role_definition.rolname collate "C"
    ),
    '[]'::pg_catalog.jsonb
  ) as role_names
  from role_component as connected_role
  join pg_catalog.pg_roles as role_definition
    on role_definition.oid = connected_role.role_oid
), role_result as (
  select pg_catalog.jsonb_build_object(
    'server_version_num', current_setting('server_version_num')::integer,
    'required_role_count', (select count(*) from required_roles),
    'present_role_count', (
      select count(*)
      from present_roles
    ),
    'component_roles', component.role_names,
    'role_fingerprint_sha256', role_payload.fingerprint_sha256,
    'role_record_count', role_payload.record_count,
    'database_container_fingerprint_sha256',
      pg_catalog.encode(
        pg_catalog.sha256(
          pg_catalog.convert_to(
            database_container.payload_text,
            'UTF8'
          )
        ),
        'hex'
      ),
    'database_container_record_count',
      database_container.record_count,
    'database_container_invariant_violation_count',
      database_container_invariants.violation_count,
    'extension_fingerprint_sha256',
      pg_catalog.encode(
        pg_catalog.sha256(
          pg_catalog.convert_to(
            extension_contract.payload_text,
            'UTF8'
          )
        ),
        'hex'
      ),
    'extension_record_count', extension_contract.record_count,
    'required_extensions', required_extension.descriptors,
    'extension_contract_invariant_violation_count',
      extension_contract_invariants.violation_count,
    'extension_contract_unsupported_class_count',
      extension_contract_invariants.unsupported_class_count,
    'restore_user_superuser', coalesce((
      select role_definition.rolsuper
      from pg_catalog.pg_roles as role_definition
      where role_definition.rolname = current_user
    ), false),
    'restore_user_login', coalesce((
      select role_definition.rolcanlogin
      from pg_catalog.pg_roles as role_definition
      where role_definition.rolname = current_user
    ), false),
    'restore_user_outside_component', not exists (
      select 1
      from role_component as connected_role
      join pg_catalog.pg_roles as role_definition
        on role_definition.oid = connected_role.role_oid
      where role_definition.rolname = current_user
    ),
    'outside_component_login_role_count', (
      select count(*)
      from pg_catalog.pg_roles as role_definition
      where role_definition.rolcanlogin
        and not exists (
          select 1
          from role_component as connected_role
          where connected_role.role_oid = role_definition.oid
        )
    ),
    'outside_component_superuser_role_count', (
      select count(*)
      from pg_catalog.pg_roles as role_definition
      where role_definition.rolsuper
        and not exists (
          select 1
          from role_component as connected_role
          where connected_role.role_oid = role_definition.oid
        )
    )
  ) as value
  from role_payload
  cross join component_roles as component
  cross join database_container_payload as database_container
  cross join database_container_invariants as database_container_invariants
  cross join extension_contract_payload as extension_contract
  cross join required_extensions as required_extension
  cross join extension_contract_invariants as extension_contract_invariants
)
select 'FANMIND_ROLE_CHECK|' || pg_catalog.encode(
  pg_catalog.convert_to(value::text, 'UTF8'),
  'hex'
)
from role_result;
rollback;
`;
}

export async function assertDatabaseAuthorizationRoles(options) {
  if (!isRecord(options)) {
    throw fixedError("authorization_receipt_path_invalid");
  }
  const contract = await readReceiptAuthorizationContract(options.receiptPath);
  const connection = validateConnectionOptions(options);
  const child = spawnPsql(connection, "fanmind-authorization-role-preflight");
  const frame = await collectProcess(
    child,
    targetRoleQuery(contract.requiredRoles),
    "FANMIND_ROLE_CHECK",
  );
  const result = decodeHexJson(frame, "authorization_role_query_output_invalid");
  if (
    !isRecord(result) ||
    !Number.isSafeInteger(result.server_version_num) ||
    result.server_version_num < 170000 ||
    result.server_version_num >= 180000
  ) {
    throw fixedError("authorization_server_version_invalid");
  }
  if (
    result.required_role_count !== contract.requiredRoles.length ||
    result.present_role_count !== contract.requiredRoles.length
  ) {
    throw fixedError("authorization_required_roles_missing");
  }
  if (
    !Array.isArray(result.component_roles) ||
    result.component_roles.length !== contract.requiredRoles.length ||
    result.component_roles.some(
      (role, index) => role !== contract.requiredRoles[index],
    ) ||
    result.role_fingerprint_sha256 !== contract.roleFingerprintSha256 ||
    result.role_record_count !== contract.roleRecordCount
  ) {
    throw fixedError("authorization_role_contract_mismatch");
  }
  if (
    result.database_container_fingerprint_sha256 !==
      contract.databaseContainerFingerprintSha256 ||
    result.database_container_record_count !==
      contract.databaseContainerRecordCount
  ) {
    throw fixedError("authorization_database_container_contract_mismatch");
  }
  if (result.database_container_invariant_violation_count !== 0) {
    throw fixedError("authorization_database_container_invariant_invalid");
  }
  let targetExtensions;
  try {
    targetExtensions = validateExtensionList(result.required_extensions);
  } catch {
    throw fixedError("authorization_extension_contract_mismatch");
  }
  if (
    result.extension_contract_unsupported_class_count !== 0
  ) {
    throw fixedError("authorization_extension_class_unsupported");
  }
  if (
    result.extension_contract_invariant_violation_count !== 0 ||
    result.extension_fingerprint_sha256 !==
      contract.extensionFingerprintSha256 ||
    result.extension_record_count !== contract.extensionRecordCount ||
    JSON.stringify(targetExtensions) !== JSON.stringify(contract.requiredExtensions)
  ) {
    throw fixedError("authorization_extension_contract_mismatch");
  }
  if (result.restore_user_superuser !== true) {
    throw fixedError("authorization_restore_user_not_superuser");
  }
  if (
    result.restore_user_login !== true ||
    result.restore_user_outside_component !== true ||
    result.outside_component_login_role_count !== 1 ||
    result.outside_component_superuser_role_count !== 1
  ) {
    throw fixedError("authorization_target_principal_boundary_invalid");
  }
  return Object.freeze({
    requiredRoleCount: contract.requiredRoles.length,
    verified: true,
  });
}

export function analyzeAuthorizationToc(text) {
  if (
    typeof text !== "string" ||
    text.length === 0 ||
    Buffer.byteLength(text, "utf8") > 32 * 1024 * 1024 ||
    text.includes("\u0000")
  ) {
    throw fixedError("authorization_toc_invalid");
  }
  const activeAuthorizationLines = [];
  const seenDumpIds = new Set();
  let aclEntryCount = 0;
  let defaultAclEntryCount = 0;
  for (const rawLine of text.split(/\n/u)) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (!line || line.startsWith(";")) continue;
    const match = line.match(
      /^([1-9]\d*); [0-9]+ [0-9]+ (DEFAULT ACL|ACL) .+$/u,
    );
    if (!match) {
      if (
        /^[1-9]\d*;\s+\d+\s+\d+\s+(?:DEFAULT ACL|ACL)(?:\s|$)/u.test(line)
      ) {
        throw fixedError("authorization_toc_invalid");
      }
      continue;
    }
    if (seenDumpIds.has(match[1])) {
      throw fixedError("authorization_toc_duplicate_entry");
    }
    seenDumpIds.add(match[1]);
    activeAuthorizationLines.push(line);
    if (match[2] === "DEFAULT ACL") defaultAclEntryCount += 1;
    else aclEntryCount += 1;
  }
  const canonical = activeAuthorizationLines.length > 0
    ? `${activeAuthorizationLines.join("\n")}\n`
    : "";
  return Object.freeze({
    aclEntryCount,
    defaultAclEntryCount,
    sha256: sha256Utf8(canonical),
  });
}

function parseCli(argv) {
  const command = argv[2];
  if (!new Set(["verify-target-roles", "snapshot-target"]).has(command)) {
    throw fixedError("authorization_cli_invalid");
  }
  const values = {};
  const allowed = new Map([
    ["--receipt", "receiptPath"],
    ["--psql-bin", "psqlBin"],
    ["--host", "host"],
    ["--port", "port"],
    ["--username", "username"],
    ["--dbname", "database"],
  ]);
  for (let index = 3; index < argv.length; index += 2) {
    const name = argv[index];
    const key = allowed.get(name);
    const value = argv[index + 1];
    if (!key || value === undefined || values[key] !== undefined) {
      throw fixedError("authorization_cli_invalid");
    }
    values[key] = value;
  }
  const required = [
    "receiptPath",
    "psqlBin",
    "host",
    "port",
    "username",
    "database",
  ];
  if (required.some((key) => values[key] === undefined)) {
    throw fixedError("authorization_cli_invalid");
  }
  return Object.freeze({ command, values });
}

function authorizationDatabaseStateEqual(left, right) {
  return (
    left.schemaVersion === right.schemaVersion &&
    left.canonicalization === right.canonicalization &&
    left.fingerprintSha256 === right.fingerprintSha256 &&
    left.recordCount === right.recordCount &&
    left.grantTupleCount === right.grantTupleCount &&
    left.databaseContainerFingerprintSha256 ===
      right.databaseContainerFingerprintSha256 &&
    left.databaseContainerRecordCount === right.databaseContainerRecordCount &&
    left.requiredExtensionsSha256 === right.requiredExtensionsSha256 &&
    left.extensionFingerprintSha256 === right.extensionFingerprintSha256 &&
    left.extensionRecordCount === right.extensionRecordCount &&
    left.coreTableAppGrantTupleCount === right.coreTableAppGrantTupleCount &&
    left.restrictedSecurityDefinerFunctionCount ===
      right.restrictedSecurityDefinerFunctionCount
  );
}

export async function snapshotTargetDatabaseAuthorization(options) {
  if (!isRecord(options)) {
    throw fixedError("authorization_receipt_path_invalid");
  }
  const expectedContract = await readReceiptAuthorizationContract(
    options.receiptPath,
  );
  await assertDatabaseAuthorizationRoles(options);
  const contract = await captureDatabaseAuthorizationContract(options);
  if (!authorizationDatabaseStateEqual(contract, expectedContract)) {
    throw fixedError("authorization_target_contract_mismatch");
  }
  return contract;
}

async function main() {
  const cli = parseCli(process.argv);
  if (cli.command === "verify-target-roles") {
    await assertDatabaseAuthorizationRoles({ ...cli.values, env: process.env });
    process.stdout.write("AUTHORIZATION_TARGET_ROLES=PASS\n");
    return;
  }
  const contract = await snapshotTargetDatabaseAuthorization({
    ...cli.values,
    env: process.env,
  });
  process.stdout.write(
    `authorization|${contract.fingerprintSha256}|${contract.recordCount}|` +
    `${contract.grantTupleCount}|${contract.coreTableAppGrantTupleCount}|` +
    `${contract.restrictedSecurityDefinerFunctionCount}|` +
    `${contract.requiredExtensionsSha256}|` +
    `${contract.requiredExtensions.length}|` +
    `${contract.extensionFingerprintSha256}|` +
    `${contract.extensionRecordCount}\n`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch(() => {
    process.stderr.write("AUTHORIZATION=ERROR\n");
    process.exitCode = 1;
  });
}
