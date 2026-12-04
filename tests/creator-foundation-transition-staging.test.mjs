import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  buildAtomicCreatorTransitionSql,
  buildCreatorRpcAdmissionCloseSql,
  buildCreatorRpcAdmissionRestoreSql,
  buildCreatorTargetSafetySql,
  buildTrustedCreatorTransitionReference,
  CREATOR_TARGET_TRANSITION_REFERENCE,
  describeCreatorProviderDrift,
  evaluateCreatorTargetEnvironment,
  formatCreatorTransitionVerification,
} from "../scripts/operations/creator-foundation-transition-staging-runner.mjs";
import * as creatorTransitionRunner from "../scripts/operations/creator-foundation-transition-staging-runner.mjs";
import { CREATOR_REFERENCE_ARTIFACT } from "../scripts/operations/load-creator-reference.mjs";
import {creatorFoundationHostedPg17RoleProfile} from "../scripts/operations/creator-foundation-reconciliation-provider.mjs";

const baseEnvironment = {
  GITHUB_REF: "refs/heads/main",
  GITHUB_SHA: "a".repeat(40),
  FANMIND_CREATOR_TRANSITION_REVIEWED_COMMIT: "a".repeat(40),
  FANMIND_RUNTIME_ENVIRONMENT: "staging",
  NEXT_PUBLIC_APP_URL: "https://staging.fanmind.ch",
  FANMIND_PRODUCTION_API_ORIGIN: "https://fanmind.ch",
  FANMIND_TARGET_SUPABASE_PROJECT_REF: "vshyhvgcmrlagvfnvomc",
  FANMIND_PRODUCTION_SUPABASE_PROJECT_REF: "drqkpdvtbbrrdwmtrodz",
  FANMIND_ENABLE_NON_PRODUCTION_WRITES: "true",
  FANMIND_NON_PRODUCTION_WRITE_ACK: "I_UNDERSTAND_NON_PRODUCTION_ONLY",
  FANMIND_CREATOR_TRANSITION_CONFIRM: "apply-creator-foundation-transition",
  FANMIND_TARGET_DB_HOST: "aws-0-eu-west-3.pooler.supabase.com",
  FANMIND_PRODUCTION_DB_HOST: "db.drqkpdvtbbrrdwmtrodz.supabase.co",
  PGHOST: "aws-0-eu-west-3.pooler.supabase.com",
  PGPORT: "5432",
  PGDATABASE: "postgres",
  PGUSER: "postgres.vshyhvgcmrlagvfnvomc",
  PGSSLMODE: "verify-full",
  PGSSLROOTCERT: "/tmp/supabase-root.crt",
  PGPASSFILE: "/tmp/private.pgpass",
};

test("Creator target transition is bound to the accepted private reference", () => {
  assert.deepEqual(CREATOR_TARGET_TRANSITION_REFERENCE, {
    artifactId: CREATOR_REFERENCE_ARTIFACT.id,
    runId: CREATOR_REFERENCE_ARTIFACT.runId,
    sourceHead: CREATOR_REFERENCE_ARTIFACT.sourceHead,
    referenceSha256: "0543eacab3872c71ec289100d62204fb2fd1660be242b14ae55bf007701b456c",
  });
});

test("Creator Hosted comparison pins the Realtime role and its exact grants", () => {
  const {roles, memberships} = creatorTransitionRunner.expectedHostedCatalog({catalog: {}});
  const role = roles.find(row => row.name === "supabase_realtime_admin");
  assert.deepEqual(role, {
    name: "supabase_realtime_admin", superuser: false, inherit: false, createRole: false,
    createDb: false, canLogin: false, replication: false, bypassRls: false,
    connectionLimit: -1, validUntil: null, config: ["search_path=public, extensions, realtime"],
  });
  assert.deepEqual(memberships.filter(edge => edge.member === role.name), ["anon", "authenticated", "service_role"].map(apiRole => ({
    role: apiRole, member: role.name, grantor: "supabase_admin",
    adminOption: false, inheritOption: false, setOption: true,
  })));
});

test("Creator target transition rejects a symlinked private reference", () => {
  const directory = mkdtempSync(join(tmpdir(), "fanmind-creator-reference-"));
  const sourceDirectory = join(directory, "source");
  const referenceDirectory = join(directory, "reference");
  mkdirSync(sourceDirectory);
  mkdirSync(referenceDirectory);
  writeFileSync(join(sourceDirectory, "legacy.json"), "{}", {mode: 0o600});
  writeFileSync(join(referenceDirectory, "current.json"), "{}", {mode: 0o600});
  symlinkSync(join(sourceDirectory, "legacy.json"), join(referenceDirectory, "legacy.json"));

  try {
    assert.throws(
      () => buildTrustedCreatorTransitionReference(referenceDirectory),
      /CREATOR_TARGET_TRANSITION_ERROR=reference_file_invalid/u,
    );
  } finally {
    rmSync(directory, {recursive: true, force: true});
  }
});

test("Creator target environment rejects Production, stale heads and missing write gates", () => {
  assert.equal(evaluateCreatorTargetEnvironment(baseEnvironment, {mode: "apply"}).ok, true);
  assert.equal(evaluateCreatorTargetEnvironment({...baseEnvironment, FANMIND_TARGET_SUPABASE_PROJECT_REF: "drqkpdvtbbrrdwmtrodz"}, {mode: "apply"}).ok, false);
  assert.equal(evaluateCreatorTargetEnvironment({...baseEnvironment, FANMIND_CREATOR_TRANSITION_REVIEWED_COMMIT: "b".repeat(40)}, {mode: "apply"}).ok, false);
  assert.equal(evaluateCreatorTargetEnvironment({...baseEnvironment, FANMIND_ENABLE_NON_PRODUCTION_WRITES: "false"}, {mode: "apply"}).ok, false);
  assert.equal(evaluateCreatorTargetEnvironment({...baseEnvironment, PGSSLMODE: "require"}, {mode: "apply"}).ok, false);
  assert.equal(evaluateCreatorTargetEnvironment({...baseEnvironment, FANMIND_CREATOR_TRANSITION_CONFIRM: "verify-creator-foundation-transition"}, {mode: "apply"}).ok, false);
  assert.equal(evaluateCreatorTargetEnvironment({...baseEnvironment, FANMIND_ENABLE_NON_PRODUCTION_WRITES: "false"}, {mode: "verify"}).ok, true);
  const recoveryHead = "b".repeat(40);
  const automaticRecovery = {
    ...baseEnvironment,
    FANMIND_CREATOR_TRANSITION_REVIEWED_COMMIT: recoveryHead,
    FANMIND_CREATOR_TRANSITION_RECOVERY_HEAD: recoveryHead,
    FANMIND_CREATOR_TRANSITION_CONFIRM: "restore-creator-target-admission",
  };
  assert.equal(evaluateCreatorTargetEnvironment(automaticRecovery, {mode: "restore"}).ok, true);
  assert.equal(evaluateCreatorTargetEnvironment({...automaticRecovery, FANMIND_CREATOR_TRANSITION_RECOVERY_HEAD: "c".repeat(40)}, {mode: "restore"}).ok, false);
  assert.equal(evaluateCreatorTargetEnvironment(automaticRecovery, {mode: "apply"}).ok, false);
});

test("Creator target transition binds the actual PostgreSQL connection to Staging", () => {
  assert.equal(evaluateCreatorTargetEnvironment(baseEnvironment, {mode: "apply"}).ok, true);
  for (const override of [
    {PGHOST: "db.other-project.supabase.co"},
    {FANMIND_TARGET_DB_HOST: "db.other-project.supabase.co"},
    {PGHOST: baseEnvironment.FANMIND_PRODUCTION_DB_HOST},
    {PGDATABASE: "other"},
    {PGUSER: "postgres.other-project"},
    {PGHOSTADDR: "203.0.113.8"},
    {PGSERVICE: "unsafe"},
  ]) {
    assert.equal(evaluateCreatorTargetEnvironment({...baseEnvironment, ...override}, {mode: "apply"}).ok, false);
  }
});

test("Creator target transition classifies every failed APPLY response as indeterminate", () => {
  assert.equal(typeof creatorTransitionRunner.requireCreatorTransitionPsqlSuccess, "function");
  assert.throws(
    () => creatorTransitionRunner.requireCreatorTransitionPsqlSuccess(
      {error: new Error("connection lost"), status: null, stdout: ""},
      "apply_indeterminate_verify_before_retry",
    ),
    /CREATOR_TARGET_TRANSITION_ERROR=apply_indeterminate_verify_before_retry/u,
  );
  assert.throws(
    () => creatorTransitionRunner.requireCreatorTransitionPsqlSuccess(
      {error: null, status: 1, stdout: ""},
      "apply_indeterminate_verify_before_retry",
    ),
    /CREATOR_TARGET_TRANSITION_ERROR=apply_indeterminate_verify_before_retry/u,
  );
});

test("Creator target verification reports only bounded drift metadata", () => {
  const parentPoliciesSha256 = "a".repeat(64);
  const rolesSha256 = "b".repeat(64);
  const classification = {
    status: "DRIFT",
    differingSections: ["parentPolicies", "roles"],
    sectionStates: {parentPolicies: "LEGACY_EXACT", roles: "DRIFT"},
    differingSectionSha256: {parentPolicies: parentPoliciesSha256, roles: rolesSha256},
    blockers: ["catalog_differs_from_pinned_reference"],
  };
  assert.equal(
    formatCreatorTransitionVerification(classification),
    [
      "CREATOR_TARGET_TRANSITION_STATE=DRIFT",
      "CREATOR_TARGET_TRANSITION_DIFFERING_SECTIONS=parentPolicies,roles",
      "CREATOR_TARGET_TRANSITION_SECTION_STATES=parentPolicies:LEGACY_EXACT,roles:DRIFT",
      `CREATOR_TARGET_TRANSITION_SECTION_SHA256=parentPolicies:${parentPoliciesSha256},roles:${rolesSha256}`,
      "CREATOR_TARGET_TRANSITION_BLOCKERS=catalog_differs_from_pinned_reference",
      "CREATOR_TARGET_TRANSITION_APPLY=not_requested",
      "CREATOR_TARGET_TRANSITION_RUNTIME_ACTIVATED=false",
    ].join("\n"),
  );
  for (const invalid of [
    {...classification, differingSections: null},
    {...classification, differingSections: {}},
    {...classification, sectionStates: null},
    {...classification, sectionStates: []},
    {...classification, differingSectionSha256: null},
    {...classification, differingSectionSha256: []},
  ]) {
    assert.throws(
      () => formatCreatorTransitionVerification(invalid),
      /CREATOR_TARGET_TRANSITION_ERROR=diagnostic_invalid/u,
    );
  }
  assert.throws(
    () => formatCreatorTransitionVerification({...classification, differingSectionSha256: {roles: rolesSha256}}),
    /CREATOR_TARGET_TRANSITION_ERROR=diagnostic_invalid/u,
  );
  assert.throws(
    () => formatCreatorTransitionVerification({
      ...classification,
      sectionStates: {...classification.sectionStates, roles: "DRIFT\nSECRET"},
    }),
    /CREATOR_TARGET_TRANSITION_ERROR=diagnostic_invalid/u,
  );
});

test("Creator provider drift quarantines values and distinguishes ACL, role and membership dimensions", () => {
  const profile = creatorFoundationHostedPg17RoleProfile();
  const catalog = structuredClone({authUidFunctions: profile.providerContract.authUidFunctions, roles: profile.roles, memberships: profile.memberships});
  const sections = ["authUidFunctions", "memberships", "roles"];
  const classification = {
    status: "DRIFT", differingSections: sections,
    sectionStates: Object.fromEntries(sections.map(name => [name, "DRIFT"])),
    differingSectionSha256: Object.fromEntries(sections.map(name => [name, "a".repeat(64)])),
    blockers: ["catalog_differs_from_pinned_reference"],
  };
  const auth = catalog.authUidFunctions[0];
  auth.directAcl = auth.directAcl.filter(grant => grant.grantee !== "postgres");
  catalog.roles[0].config = ["private_value=hidden_config"];
  catalog.roles[0].superuser = true;
  catalog.roles.push({...catalog.roles[0], name: "secret_additional_role"});
  catalog.memberships[0].adminOption = true;
  catalog.memberships[1].inheritOption = true;
  catalog.memberships[2].setOption = false;
  catalog.memberships[3].grantor = "secret_grantor";
  catalog.memberships.push({...catalog.memberships[4], member: "secret_additional_role"});

  const dimensions = describeCreatorProviderDrift(classification, catalog, profile);
  assert.deepEqual(dimensions, ["auth_uid_direct_acl", "memberships_admin", "memberships_edges", "memberships_grantors", "memberships_inherit", "memberships_set", "roles_configuration", "roles_flags", "roles_inventory"]);
  const result = formatCreatorTransitionVerification(classification, dimensions);
  assert.match(result, /CREATOR_TARGET_TRANSITION_PROVIDER_DIMENSIONS=auth_uid_direct_acl,memberships_admin/mu);
  assert.doesNotMatch(result, /hidden_config|secret_grantor|secret_additional_role|postgres/u);
  assert.deepEqual(describeCreatorProviderDrift({...classification, status: "INCOMPLETE"}, {}, profile), []);
  assert.throws(() => formatCreatorTransitionVerification(classification, ["roles_secret_grantor"]), /diagnostic_invalid/u);
  assert.throws(() => formatCreatorTransitionVerification(classification, ["roles_flags", "roles_flags"]), /diagnostic_invalid/u);
  assert.throws(() => formatCreatorTransitionVerification({...classification, status: "CURRENT_EXACT"}, ["roles_flags"]), /diagnostic_invalid/u);
});

test("Creator provider dimensions cannot enter an apply or admission recovery mode", async () => {
  for (const mode of ["--apply", "--restore-admission", "--verify-closed"]) {
    await assert.rejects(creatorTransitionRunner.main([mode, "--provider-dimensions"], {}), /mode_invalid/u);
    await assert.rejects(creatorTransitionRunner.main([mode, "--hosted-dimensions"], {}), /mode_invalid/u);
  }
});

test("Hosted diagnostics reject unbounded or inconsistent database output", () => {
  const {formatHostedCreatorDrift} = creatorTransitionRunner;
  for (const variants of [
    [{matches: false, dimensions: ["private_role"]}, {matches: true, dimensions: []}],
    [{matches: false, dimensions: []}, {matches: false, dimensions: ["fanmind_catalog"]}],
    [{matches: true, dimensions: []}, {matches: true, dimensions: []}],
    [{matches: false, dimensions: ["fanmind_catalog", "fanmind_catalog"]}, {matches: true, dimensions: []}],
  ]) assert.throws(() => formatHostedCreatorDrift(JSON.stringify(variants)), /hosted_diagnostic_invalid/u);
});

test("Atomic Creator target SQL rechecks Legacy under lock and Current before commit", () => {
  const legacy = {catalog: {tables: [], columns: [], constraints: [], indexes: [], policies: [], triggers: [], functions: []}};
  const current = {catalog: {tables: [], columns: [], constraints: [], indexes: [], policies: [], triggers: [], functions: []}};
  const sql = buildAtomicCreatorTransitionSql({legacy, current});

  assert.match(sql, /^BEGIN;/u);
  assert.match(sql, /pg_advisory_xact_lock/u);
  assert.match(sql, /LOCK TABLE public\.creators, public\.creator_voice_profiles, public\.creator_sales_playbooks, public\.creator_commercial_events IN SHARE ROW EXCLUSIVE MODE/u);
  assert.match(sql, /CREATOR_TARGET_TRANSITION_DATA_PRESENT/u);
  assert.match(sql, /CREATOR_TARGET_TRANSITION_RPC_ACTIVE/u);
  assert.match(sql, /CREATOR_TARGET_TRANSITION_PRECONDITION_DRIFT/u);
  assert.match(sql, /create or replace function public\.creator_workspace_access_allowed\([^)]*uuid[^)]*\)/iu);
  assert.match(sql, /alter policy creators_member_read on public\.creators/iu);
  assert.match(sql, /CREATOR_TARGET_TRANSITION_POSTFLIGHT_DRIFT/u);
  assert.match(sql, /COMMIT;/u);
  assert.match(sql, /CREATOR_TARGET_TRANSITION_APPLY=COMMITTED/u);
  assert.doesNotMatch(sql, /(?:^|\n)(?:drop table|truncate table|delete from public\.creators)/iu);

  const preconditionIndex = sql.indexOf("CREATOR_TARGET_TRANSITION_PRECONDITION_DRIFT");
  const helperIndex = sql.toLowerCase().indexOf("create or replace function public.creator_workspace_access_allowed");
  const postflightIndex = sql.indexOf("CREATOR_TARGET_TRANSITION_POSTFLIGHT_DRIFT");
  const commitIndex = sql.indexOf("COMMIT;");
  assert.ok(preconditionIndex < helperIndex);
  assert.ok(helperIndex < postflightIndex);
  assert.ok(postflightIndex < commitIndex);
  assert.match(sql, /CREATOR_TARGET_TRANSITION_ADMISSION=CLOSED/u);
  assert.doesNotMatch(sql, /(?:grant|revoke) execute on function public\.(?:save_creator_bundle|record_creator_fan_review)/iu);
});

test("Creator target safety is enforced even when Current is already exact", () => {
  const sql = buildCreatorTargetSafetySql();
  assert.match(sql, /LOCK TABLE public\.creators, public\.creator_voice_profiles, public\.creator_sales_playbooks, public\.creator_commercial_events IN SHARE ROW EXCLUSIVE MODE/u);
  assert.match(sql, /CREATOR_TARGET_TRANSITION_DATA_PRESENT/u);
  assert.match(sql, /CREATOR_TARGET_TRANSITION_RPC_ACTIVE/u);
  assert.match(sql, /CREATOR_TARGET_TRANSITION_SAFETY=PASS/u);
  assert.doesNotMatch(sql, /(?:insert|update|delete|truncate|alter|grant|revoke)\s/iu);
});

test("Creator RPC admission closes only after exact catalog proof and restores idempotently", () => {
  const current = {catalog: {tables: [], columns: [], constraints: [], indexes: [], policies: [], triggers: [], functions: []}};
  const close = buildCreatorRpcAdmissionCloseSql({current});
  const restore = buildCreatorRpcAdmissionRestoreSql({current});
  assert.match(close, /pg_advisory_xact_lock/u);
  assert.match(close, /CREATOR_TARGET_TRANSITION_ADMISSION_SOURCE_DRIFT/u);
  assert.match(close, /revoke execute on function public\.save_creator_bundle\(uuid,uuid,integer,jsonb,jsonb,jsonb,boolean\) from authenticated/iu);
  assert.match(close, /revoke execute on function public\.record_creator_fan_review\(uuid,uuid,jsonb,jsonb\) from authenticated/iu);
  assert.ok(close.indexOf("CREATOR_TARGET_TRANSITION_ADMISSION_SOURCE_DRIFT") < close.toLowerCase().indexOf("revoke execute"));
  assert.match(close, /CREATOR_TARGET_TRANSITION_ADMISSION=CLOSED/u);
  assert.match(restore, /grant execute on function public\.save_creator_bundle\(uuid,uuid,integer,jsonb,jsonb,jsonb,boolean\) to authenticated/iu);
  assert.match(restore, /grant execute on function public\.record_creator_fan_review\(uuid,uuid,jsonb,jsonb\) to authenticated/iu);
  assert.match(restore, /CREATOR_TARGET_TRANSITION_ADMISSION_RESTORE_SOURCE_DRIFT/u);
  assert.match(restore, /CREATOR_TARGET_TRANSITION_ADMISSION_RESTORE_POSTFLIGHT_DRIFT/u);
  assert.ok(restore.indexOf("CREATOR_TARGET_TRANSITION_ADMISSION_RESTORE_SOURCE_DRIFT") < restore.toLowerCase().indexOf("grant execute"));
  assert.match(restore, /CREATOR_TARGET_TRANSITION_ADMISSION=OPEN/u);
});
