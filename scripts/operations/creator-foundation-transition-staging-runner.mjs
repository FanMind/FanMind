#!/usr/bin/env node
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { buildCreatorFoundationCatalogSql } from "./creator-foundation-reconciliation-catalog.mjs";
import {
  buildCreatorFoundationReference,
  classifyCreatorFoundationSnapshot,
  compareCreatorFoundationCatalogs,
} from "./creator-foundation-reconciliation-preflight.mjs";
import { creatorFoundationHostedPg17RoleProfile } from "./creator-foundation-reconciliation-provider.mjs";
import { CREATOR_REFERENCE_ARTIFACT } from "./load-creator-reference.mjs";
import {
  buildCreatorFoundationTransitionSource,
  CREATOR_FOUNDATION_TRANSITION_ACCEPTED_INPUTS,
  CREATOR_FOUNDATION_TRANSITION_QUERY_SHA256,
} from "./creator-foundation-transition-generator.mjs";

const TABLES = Object.freeze([
  "creators",
  "creator_voice_profiles",
  "creator_sales_playbooks",
  "creator_commercial_events",
]);
const EXPECTED_PROJECT = "vshyhvgcmrlagvfnvomc";
const EXPECTED_PRODUCTION_PROJECT = "drqkpdvtbbrrdwmtrodz";
const MAX_REFERENCE_BYTES = 2 * 1024 * 1024;
const sha256 = value => createHash("sha256").update(value).digest("hex");
const fail = code => { throw new Error(`CREATOR_TARGET_TRANSITION_ERROR=${code}`); };
const clean = value => typeof value === "string" ? value.trim() : "";
const normalizedHost = value => clean(value).toLowerCase().replace(/\.$/u, "");

export const CREATOR_TARGET_TRANSITION_REFERENCE = Object.freeze({
  artifactId: CREATOR_REFERENCE_ARTIFACT.id,
  runId: CREATOR_REFERENCE_ARTIFACT.runId,
  sourceHead: CREATOR_REFERENCE_ARTIFACT.sourceHead,
  referenceSha256: CREATOR_FOUNDATION_TRANSITION_ACCEPTED_INPUTS.referenceSha256,
});

function readJson(path) {
  let descriptor;
  try {
    descriptor = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const opened = fstatSync(descriptor);
    if (!opened.isFile() || opened.nlink !== 1 || opened.size < 2 || opened.size > MAX_REFERENCE_BYTES) {
      fail("reference_file_invalid");
    }
    const buffer = Buffer.alloc(opened.size);
    let offset = 0;
    while (offset < buffer.length) {
      const bytesRead = readSync(descriptor, buffer, offset, buffer.length - offset, offset);
      if (bytesRead === 0) fail("reference_file_invalid");
      offset += bytesRead;
    }
    const settled = fstatSync(descriptor);
    if (
      settled.dev !== opened.dev ||
      settled.ino !== opened.ino ||
      settled.size !== opened.size ||
      settled.mtimeMs !== opened.mtimeMs ||
      settled.ctimeMs !== opened.ctimeMs
    ) {
      fail("reference_file_changed");
    }
    return JSON.parse(buffer.toString("utf8"));
  } catch (error) {
    if (error instanceof Error && /^CREATOR_TARGET_TRANSITION_ERROR=/u.test(error.message)) throw error;
    if (error && typeof error === "object" && "code" in error && error.code === "ELOOP") fail("reference_file_invalid");
    fail("reference_file_invalid");
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

export function buildTrustedCreatorTransitionReference(referenceDirectory) {
  const legacy = readJson(resolve(referenceDirectory, "legacy.json"));
  const current = readJson(resolve(referenceDirectory, "current.json"));
  const reference = buildCreatorFoundationReference({
    legacy,
    current,
    roleProfile: creatorFoundationHostedPg17RoleProfile(),
    querySha256: CREATOR_FOUNDATION_TRANSITION_QUERY_SHA256,
  });
  const referenceJson = JSON.stringify(reference);
  if (sha256(referenceJson) !== CREATOR_FOUNDATION_TRANSITION_ACCEPTED_INPUTS.referenceSha256) fail("reference_contract");
  return {legacy, current, reference, referenceJson};
}

// Hosted supplement only. The independently pinned base reference and its
// checksum are verified before this tenant role is included in the comparison.
// Source: supabase/realtime@d9a1eccd22b720fd008bb969f46fa353942ca55a
// priv/repo/tenant_db_dump_17.sql (role bootstrap).
const REALTIME_ROLE = "supabase_realtime_admin";
const REALTIME_ROLE_ATTRIBUTES = {
  name: REALTIME_ROLE, superuser: false, inherit: false, createRole: false,
  createDb: false, canLogin: false, replication: false, bypassRls: false,
  connectionLimit: -1, validUntil: null, config: ["search_path=public, extensions, realtime"],
};
const REALTIME_MEMBERSHIPS = ["anon", "authenticated", "service_role"].map(role => ({
  role, member: REALTIME_ROLE, grantor: "supabase_admin",
  adminOption: false, inheritOption: false, setOption: true,
}));

export function expectedHostedCatalog(snapshot) {
  const profile = creatorFoundationHostedPg17RoleProfile();
  return {
    ...structuredClone(snapshot.catalog),
    namespaces: structuredClone(profile.providerContract.namespaces),
    authUidFunctions: structuredClone(profile.providerContract.authUidFunctions),
    roles: structuredClone([...profile.roles, REALTIME_ROLE_ATTRIBUTES]),
    memberships: structuredClone([...profile.memberships, ...REALTIME_MEMBERSHIPS]),
  };
}

function catalogQueryBody() {
  const sql = buildCreatorFoundationCatalogSql();
  const start = sql.indexOf("WITH RECURSIVE");
  const rollback = sql.lastIndexOf("ROLLBACK;");
  if (start < 0 || rollback < 0) fail("catalog_query_contract");
  return sql.slice(start, rollback).trim().replace(/;\s*$/u, "");
}

function dollarJson(value, tag) {
  const json = JSON.stringify(value);
  const marker = `$${tag}$`;
  if (json.includes(marker)) fail("reference_delimiter");
  return `${marker}${json}${marker}::jsonb`;
}

function admissionClosedCatalog(snapshot) {
  const catalog = expectedHostedCatalog(snapshot);
  const identities = new Set([
    "save_creator_bundle(uuid,uuid,integer,jsonb,jsonb,jsonb,boolean)",
    "record_creator_fan_review(uuid,uuid,jsonb,jsonb)",
  ]);
  for (const fn of catalog.functions) {
    if (!identities.has(fn.identity)) continue;
    fn.directAcl = fn.directAcl.filter(grant =>
      !(grant.grantee === "authenticated" && grant.privilege === "EXECUTE"));
    fn.effectiveAcl = fn.effectiveAcl.map(grant =>
      grant.role === "authenticated" && grant.privilege === "EXECUTE"
        ? {...grant, allowed: false, grantable: false}
        : grant);
  }
  return catalog;
}

const HOSTED_API_ROLES = "'anon', 'authenticated', 'service_role', 'authenticator'";
const HOSTED_MEMBERSHIP_SCOPES = [
  ["api_role_memberships", HOSTED_API_ROLES, HOSTED_API_ROLES],
  ["auth_schema_owner_memberships", "'supabase_admin'"],
  ["auth_uid_owner_memberships", "'supabase_auth_admin'"],
  ["auth_create_grantee_memberships", "'dashboard_user'"],
  ["realtime_admin_memberships", `'${REALTIME_ROLE}'`, `'${REALTIME_ROLE}'`],
];
const HOSTED_CATALOG_SECTIONS = [
  ["namespace_grants", "namespaces"],
  ["auth_uid_contract", "authUidFunctions"],
  ["protected_role_attributes", "roles"],
];
const HOSTED_DRIFT_DIMENSIONS = [
  ...HOSTED_CATALOG_SECTIONS.map(([name]) => name),
  ...HOSTED_MEMBERSHIP_SCOPES.map(([name]) => name),
  "fanmind_catalog",
];

function hostedMembershipsSql(catalog, roots, outgoing) {
  return `(
        WITH RECURSIVE protected_members(name) AS (
          SELECT item->>'name' FROM pg_catalog.jsonb_array_elements(${catalog}->'roles') AS entry(item)
          WHERE item->>'name' IN (${roots})
          UNION
          SELECT membership.item->>'member'
          FROM protected_members
          JOIN pg_catalog.jsonb_array_elements(${catalog}->'memberships') AS membership(item)
            ON membership.item->>'role' = protected_members.name
        )
        SELECT pg_catalog.jsonb_agg(edge ORDER BY edge::text COLLATE "C")
        FROM (SELECT DISTINCT CASE WHEN item->>'member' = '${REALTIME_ROLE}' THEN item ELSE item - 'grantor' END AS edge
          FROM pg_catalog.jsonb_array_elements(${catalog}->'memberships') AS entry(item)
          WHERE item->>'role' IN (SELECT name FROM protected_members)${outgoing ? " OR item->>'member' IN (" + outgoing + ")" : ""}) AS distinct_edges
      )`;
}

// Keep the full FanMind, parent and namespace contracts. For auth.uid(),
// retain its definition, owner and effective ACL, including grant options.
// Check what API roles can assume and who can assume or inherit API roles
// or roles with ownership or CREATE authority in the pinned Supabase auth contract.
function hostedCatalogProjection(catalog) {
  const protectedRoles = HOSTED_MEMBERSHIP_SCOPES.map(([, roots]) => roots).join(", ");
  const outgoingRoles = HOSTED_MEMBERSHIP_SCOPES.flatMap(([, , roles]) => roles ? [roles] : []).join(", ");
  return `(${catalog} - ARRAY['namespaces', 'authUidFunctions', 'roles', 'memberships'])
    || pg_catalog.jsonb_build_object(
      'namespaces', (SELECT pg_catalog.jsonb_agg(item ORDER BY item->>'schema' COLLATE "C")
        FROM pg_catalog.jsonb_array_elements(${catalog}->'namespaces') AS entry(item)),
      'authUidFunctions', (SELECT pg_catalog.jsonb_agg(item - 'directAcl' ORDER BY (item - 'directAcl')::text COLLATE "C")
        FROM pg_catalog.jsonb_array_elements(${catalog}->'authUidFunctions') AS entry(item)),
      'roles', (SELECT pg_catalog.jsonb_agg(item ORDER BY item->>'name' COLLATE "C")
        FROM pg_catalog.jsonb_array_elements(${catalog}->'roles') AS entry(item)
        WHERE item->>'name' IN (${protectedRoles})),
      'memberships', ${hostedMembershipsSql(catalog, protectedRoles, outgoingRoles)}
    )`;
}

function hostedReferencesSql(expectedCatalogs, tag) {
  if (!Array.isArray(expectedCatalogs) || expectedCatalogs.length === 0) fail("catalog_guard_contract");
  return `pg_catalog.jsonb_array_elements(${dollarJson(expectedCatalogs, `${tag}_catalogs`)})
      WITH ORDINALITY AS reference(catalog, ordinality)`;
}

function hostedCatalogMatchesSql(expectedCatalogs, tag) {
  return `SELECT reference.ordinality
    FROM (${catalogQueryBody()}) AS snapshot
    CROSS JOIN ${hostedReferencesSql(expectedCatalogs, tag)}
    WHERE (${hostedCatalogProjection("(snapshot.jsonb_build_object->'catalog')")})
      = (${hostedCatalogProjection("reference.catalog")})`;
}

function hostedCatalogGuard(expectedCatalogs, tag, errorCode) {
  return `DO $${tag}$
BEGIN
  IF NOT EXISTS (
    ${hostedCatalogMatchesSql(expectedCatalogs, tag)}
  ) THEN
    RAISE EXCEPTION '${errorCode}';
  END IF;
END
$${tag}$;`;
}

export function buildHostedCreatorCatalogVerificationSql(expectedCatalogs) {
  return `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SELECT COALESCE(pg_catalog.jsonb_agg(matches.ordinality ORDER BY matches.ordinality), '[]'::jsonb)
FROM (${hostedCatalogMatchesSql(expectedCatalogs, "fm_verify")}) AS matches;
ROLLBACK;
`;
}

export function buildHostedCreatorDriftSql(expectedCatalogs) {
  const providerKeys = "ARRAY['namespaces', 'authUidFunctions', 'roles', 'memberships']";
  const dimensions = [
    ...HOSTED_CATALOG_SECTIONS.map(([name, section]) =>
      `('${name}', (actual->'${section}') IS DISTINCT FROM (expected->'${section}'))`),
    ...HOSTED_MEMBERSHIP_SCOPES.map(([name, roots, outgoing]) =>
      `('${name}', ${hostedMembershipsSql("actual_catalog", roots, outgoing)} IS DISTINCT FROM ${hostedMembershipsSql("expected_catalog", roots, outgoing)})`),
    `('fanmind_catalog', (actual - ${providerKeys}) IS DISTINCT FROM (expected - ${providerKeys}))`,
  ];
  return `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
WITH catalogs AS (
  SELECT snapshot.jsonb_build_object->'catalog' AS actual_catalog,
    reference.catalog AS expected_catalog, reference.ordinality
  FROM (${catalogQueryBody()}) AS snapshot
  CROSS JOIN ${hostedReferencesSql(expectedCatalogs, "fm_hosted_drift")}
), projected AS MATERIALIZED (
  SELECT *, ${hostedCatalogProjection("actual_catalog")} AS actual,
    ${hostedCatalogProjection("expected_catalog")} AS expected
  FROM catalogs
)
SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'matches', actual = expected,
  'dimensions', COALESCE((
    SELECT pg_catalog.jsonb_agg(name ORDER BY name COLLATE "C")
    FROM (VALUES ${dimensions.join(",\n      ")}) AS differences(name, changed)
    WHERE changed
  ), '[]'::jsonb)
) ORDER BY ordinality)
FROM projected;
ROLLBACK;
`;
}

export function formatHostedCreatorDrift(output) {
  let variants;
  try { variants = JSON.parse(output); } catch { fail("hosted_diagnostic_invalid"); }
  if (!Array.isArray(variants) || variants.length !== 2 ||
    variants.some(variant => typeof variant?.matches !== "boolean" ||
      !Array.isArray(variant.dimensions) ||
      variant.dimensions.some(dimension => !HOSTED_DRIFT_DIMENSIONS.includes(dimension)) ||
      [...new Set(variant.dimensions)].sort().join(",") !== variant.dimensions.join(",") ||
      variant.matches !== (variant.dimensions.length === 0)) ||
    variants.every(variant => variant.matches)) fail("hosted_diagnostic_invalid");
  const [legacy, current] = variants;
  const state = legacy.matches ? "LEGACY_EXACT" : current.matches ? "CURRENT_EXACT" : "DRIFT";
  return [
    `CREATOR_HOSTED_TRANSITION_CONTRACT=${state}`,
    `CREATOR_HOSTED_LEGACY_DRIFT=${legacy.dimensions.join(",") || "none"}`,
    `CREATOR_HOSTED_CURRENT_DRIFT=${current.dimensions.join(",") || "none"}`,
  ].join("\n");
}

export function buildAtomicCreatorTransitionSql({legacy, current}) {
  const legacyCatalog = admissionClosedCatalog(legacy);
  const currentCatalog = admissionClosedCatalog(current);
  const artifact = buildCreatorFoundationTransitionSource();
  const tableList = TABLES.map(table => `public.${table}`).join(", ");
  return `BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';
SET LOCAL idle_in_transaction_session_timeout = '60s';
SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('fanmind_creator_foundation_transition_v1', 0));
LOCK TABLE ${tableList} IN SHARE ROW EXCLUSIVE MODE;
DO $fm_guard$
BEGIN
  IF EXISTS (SELECT 1 FROM public.creators LIMIT 1)
     OR EXISTS (SELECT 1 FROM public.creator_voice_profiles LIMIT 1)
     OR EXISTS (SELECT 1 FROM public.creator_sales_playbooks LIMIT 1)
     OR EXISTS (SELECT 1 FROM public.creator_commercial_events LIMIT 1) THEN
    RAISE EXCEPTION 'CREATOR_TARGET_TRANSITION_DATA_PRESENT';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_stat_activity
    WHERE pid <> pg_catalog.pg_backend_pid()
      AND state <> 'idle'
      AND query ~* '(save_creator_bundle|record_creator_fan_review|creator_workspace_access_allowed)'
  ) THEN
    RAISE EXCEPTION 'CREATOR_TARGET_TRANSITION_RPC_ACTIVE';
  END IF;
END
$fm_guard$;
${hostedCatalogGuard([legacyCatalog], "fm_legacy", "CREATOR_TARGET_TRANSITION_PRECONDITION_DRIFT")}
${artifact.sql}
${hostedCatalogGuard([currentCatalog], "fm_current", "CREATOR_TARGET_TRANSITION_POSTFLIGHT_DRIFT")}
COMMIT;
SELECT 'CREATOR_TARGET_TRANSITION_APPLY=COMMITTED';
SELECT 'CREATOR_TARGET_TRANSITION_POSTFLIGHT=CURRENT_EXACT';
SELECT 'CREATOR_TARGET_TRANSITION_ADMISSION=CLOSED';
`;
}

function creatorTargetGuardBody() {
  return `IF EXISTS (SELECT 1 FROM public.creators LIMIT 1)
     OR EXISTS (SELECT 1 FROM public.creator_voice_profiles LIMIT 1)
     OR EXISTS (SELECT 1 FROM public.creator_sales_playbooks LIMIT 1)
     OR EXISTS (SELECT 1 FROM public.creator_commercial_events LIMIT 1) THEN
    RAISE EXCEPTION 'CREATOR_TARGET_TRANSITION_DATA_PRESENT';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_stat_activity
    WHERE pid <> pg_catalog.pg_backend_pid()
      AND state <> 'idle'
      AND query ~* '(save_creator_bundle|record_creator_fan_review|creator_workspace_access_allowed)'
  ) THEN
    RAISE EXCEPTION 'CREATOR_TARGET_TRANSITION_RPC_ACTIVE';
  END IF;`;
}

export function buildCreatorTargetSafetySql() {
  const tableList = TABLES.map(table => `public.${table}`).join(", ");
  return `BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';
LOCK TABLE ${tableList} IN SHARE ROW EXCLUSIVE MODE;
DO $fm_guard$
BEGIN
  ${creatorTargetGuardBody()}
END
$fm_guard$;
COMMIT;
SELECT 'CREATOR_TARGET_TRANSITION_SAFETY=PASS';
`;
}

export function buildCreatorRpcAdmissionCloseSql({legacy, current}) {
  const snapshot = current ?? legacy;
  if (!snapshot) fail("admission_reference_missing");
  const expected = expectedHostedCatalog(snapshot);
  return `BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';
SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('fanmind_creator_foundation_transition_v1', 0));
LOCK TABLE public.creators, public.creator_voice_profiles, public.creator_sales_playbooks, public.creator_commercial_events IN SHARE ROW EXCLUSIVE MODE;
${hostedCatalogGuard([expected], "fm_admission_source", "CREATOR_TARGET_TRANSITION_ADMISSION_SOURCE_DRIFT")}
REVOKE EXECUTE ON FUNCTION public.save_creator_bundle(uuid,uuid,integer,jsonb,jsonb,jsonb,boolean) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.record_creator_fan_review(uuid,uuid,jsonb,jsonb) FROM authenticated;
COMMIT;
DO $fm_drain$
DECLARE
  deadline timestamptz := pg_catalog.clock_timestamp() + interval '30 seconds';
BEGIN
  LOOP
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_stat_activity
      WHERE pid <> pg_catalog.pg_backend_pid()
        AND state <> 'idle'
        AND query ~* '(save_creator_bundle|record_creator_fan_review)'
    );
    IF pg_catalog.clock_timestamp() >= deadline THEN
      RAISE EXCEPTION 'CREATOR_TARGET_TRANSITION_RPC_DRAIN_TIMEOUT';
    END IF;
    PERFORM pg_catalog.pg_sleep(0.1);
  END LOOP;
END
$fm_drain$;
SELECT 'CREATOR_TARGET_TRANSITION_ADMISSION=CLOSED';
`;
}

export function buildCreatorRpcAdmissionRestoreSql({legacy, current}) {
  const variants = [legacy, current].filter(Boolean);
  if (variants.length === 0) fail("admission_reference_missing");
  const openCatalogs = variants.map(expectedHostedCatalog);
  const closedCatalogs = variants.map(admissionClosedCatalog);
  return `BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '60s';
SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('fanmind_creator_foundation_transition_v1', 0));
LOCK TABLE public.creators, public.creator_voice_profiles, public.creator_sales_playbooks, public.creator_commercial_events IN SHARE ROW EXCLUSIVE MODE;
${hostedCatalogGuard([...openCatalogs, ...closedCatalogs], "fm_admission_restore_source", "CREATOR_TARGET_TRANSITION_ADMISSION_RESTORE_SOURCE_DRIFT")}
GRANT EXECUTE ON FUNCTION public.save_creator_bundle(uuid,uuid,integer,jsonb,jsonb,jsonb,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_creator_fan_review(uuid,uuid,jsonb,jsonb) TO authenticated;
${hostedCatalogGuard(openCatalogs, "fm_admission_restore_postflight", "CREATOR_TARGET_TRANSITION_ADMISSION_RESTORE_POSTFLIGHT_DRIFT")}
COMMIT;
SELECT 'CREATOR_TARGET_TRANSITION_ADMISSION=OPEN';
`;
}

export function evaluateCreatorTargetEnvironment(environment, {mode}) {
  const write = mode === "apply" || mode === "restore";
  const target = clean(environment.FANMIND_TARGET_SUPABASE_PROJECT_REF);
  const production = clean(environment.FANMIND_PRODUCTION_SUPABASE_PROJECT_REF);
  const reviewed = clean(environment.FANMIND_CREATOR_TRANSITION_REVIEWED_COMMIT);
  const recoveryHead = clean(environment.FANMIND_CREATOR_TRANSITION_RECOVERY_HEAD);
  const automaticRecovery = mode === "restore" && recoveryHead.length > 0;
  const reviewedHeadMatches = /^[0-9a-f]{40}$/u.test(reviewed) && (
    automaticRecovery
      ? reviewed === recoveryHead
      : recoveryHead.length === 0 && reviewed === environment.GITHUB_SHA
  );
  const pgHost = normalizedHost(environment.PGHOST);
  const targetDbHost = normalizedHost(environment.FANMIND_TARGET_DB_HOST);
  const productionDbHost = normalizedHost(environment.FANMIND_PRODUCTION_DB_HOST);
  const directTargetHost = `db.${target}.supabase.co`;
  const expectedPgUser = pgHost === directTargetHost ? "postgres" : `postgres.${target}`;
  const hiddenLibpqOverride = [
    "DATABASE_URL",
    "POSTGRES_URL",
    "SUPABASE_DB_URL",
    "PGHOSTADDR",
    "PGPASSWORD",
    "PGSERVICE",
    "PGSERVICEFILE",
    "PGSYSCONFDIR",
  ].some(name => clean(environment[name]).length > 0);
  const ok =
    environment.GITHUB_REF === "refs/heads/main" &&
    /^[0-9a-f]{40}$/u.test(environment.GITHUB_SHA ?? "") &&
    reviewedHeadMatches &&
    environment.FANMIND_RUNTIME_ENVIRONMENT === "staging" &&
    environment.NEXT_PUBLIC_APP_URL === "https://staging.fanmind.ch" &&
    environment.FANMIND_PRODUCTION_API_ORIGIN === "https://fanmind.ch" &&
    target === EXPECTED_PROJECT &&
    production === EXPECTED_PRODUCTION_PROJECT &&
    target !== production &&
    pgHost.length > 0 &&
    pgHost === targetDbHost &&
    pgHost !== productionDbHost &&
    productionDbHost === `db.${production}.supabase.co` &&
    (pgHost === directTargetHost || /(?:^|\.)pooler\.supabase\.com$/u.test(pgHost)) &&
    clean(environment.PGPORT) === "5432" &&
    clean(environment.PGDATABASE) === "postgres" &&
    clean(environment.PGUSER) === expectedPgUser &&
    environment.PGSSLMODE === "verify-full" &&
    isAbsolute(clean(environment.PGSSLROOTCERT)) &&
    clean(environment.PGPASSFILE).length > 0 &&
    !hiddenLibpqOverride &&
    (!write || (
      environment.FANMIND_ENABLE_NON_PRODUCTION_WRITES === "true" &&
      environment.FANMIND_NON_PRODUCTION_WRITE_ACK === "I_UNDERSTAND_NON_PRODUCTION_ONLY" &&
      environment.FANMIND_CREATOR_TRANSITION_CONFIRM === (mode === "restore"
        ? "restore-creator-target-admission"
        : "apply-creator-foundation-transition")
    ));
  return {ok, target, production, reviewed};
}

function psqlEnvironment(environment) {
  const safe = Object.fromEntries([
    "PATH","LANG","LC_ALL","PGHOST","PGPORT","PGDATABASE","PGUSER","PGSSLMODE","PGSSLROOTCERT","PGPASSFILE",
  ].filter(key => typeof environment[key] === "string").map(key => [key, environment[key]]));
  safe.PGCONNECT_TIMEOUT = "10";
  safe.PGOPTIONS = "-c statement_timeout=60000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=60000";
  return safe;
}

export function requireCreatorTransitionPsqlSuccess(result, failureCode = "psql_failed") {
  if (result.error || result.status !== 0) fail(failureCode);
  return clean(result.stdout);
}

function runPsql(sql, environment, failureCode = "psql_failed") {
  const result = spawnSync("psql", [
    "--no-password","--no-psqlrc","--quiet","--tuples-only","--no-align","--set=ON_ERROR_STOP=1",
  ], {
    env: psqlEnvironment(environment),
    input: sql,
    encoding: "utf8",
    timeout: 180000,
    maxBuffer: 4 * 1024 * 1024,
    stdio: ["pipe","pipe","pipe"],
  });
  return requireCreatorTransitionPsqlSuccess(result, failureCode);
}

export function classifyCreatorTargetSnapshot(snapshot, referenceJson) {
  return classifyCreatorFoundationSnapshot(snapshot, {
    referenceJson,
    trustedReferenceSha256: CREATOR_FOUNDATION_TRANSITION_ACCEPTED_INPUTS.referenceSha256,
    expectedQuerySha256: CREATOR_FOUNDATION_TRANSITION_QUERY_SHA256,
  });
}

const providerDimensionGroups = {
  authUidFunctions: {
    auth_uid_identity: ["schema", "name", "identity"],
    auth_uid_owner: ["owner"],
    auth_uid_body: ["bodySha256", "language", "binary", "sqlBodyPresent"],
    auth_uid_direct_acl: ["directAcl"],
    auth_uid_effective_acl: ["effectiveAcl"],
    auth_uid_configuration: ["config"],
    auth_uid_metadata: ["kind", "securityDefiner", "leakproof", "strict", "returnsSet", "volatility", "parallel", "cost", "rows", "inputCount", "defaultCount", "returnType", "argTypes", "allArgTypes", "argModes", "argNames", "defaults", "variadicType", "support", "transformTypes"],
  },
  roles: {
    roles_flags: ["superuser", "inherit", "createRole", "createDb", "canLogin", "replication", "bypassRls"],
    roles_limits: ["connectionLimit", "validUntil"],
    roles_configuration: ["config"],
  },
  memberships: {
    memberships_admin: ["adminOption"],
    memberships_inherit: ["inheritOption"],
    memberships_set: ["setOption"],
  },
};
const providerDimensionNames = new Set([
  ...Object.values(providerDimensionGroups).flatMap(Object.keys),
  "roles_inventory", "roles_metadata", "memberships_edges", "memberships_grantors", "memberships_metadata",
]);

export function describeCreatorProviderDrift(classification, catalog, profile) {
  if (classification.status !== "DRIFT") return [];
  const expected = {authUidFunctions: profile.providerContract.authUidFunctions, roles: profile.roles, memberships: profile.memberships};
  const dimensions = new Set();
  const keys = (rows, fields) => new Set(rows.map(row => JSON.stringify(fields.map(field => row[field]))));
  const sameKeys = (left, right) => left.size === right.size && [...left].every(key => right.has(key));
  const sharedRows = (rows, others, fields) => {
    const shared = keys(others, fields);
    return rows.filter(row => shared.has(JSON.stringify(fields.map(field => row[field]))));
  };
  for (const [section, groups] of Object.entries(providerDimensionGroups)) {
    if (classification.sectionStates[section] !== "DRIFT") continue;
    const initialSize = dimensions.size;
    const observed = catalog[section], approved = expected[section];
    const identity = section === "roles" ? ["name"] : section === "memberships" ? ["role", "member", "grantor"] : [];
    if (section === "roles" && !sameKeys(keys(observed, identity), keys(approved, identity))) dimensions.add("roles_inventory");
    if (section === "memberships") {
      const edge = ["role", "member"];
      if (!sameKeys(keys(observed, edge), keys(approved, edge))) dimensions.add("memberships_edges");
      if (!sameKeys(keys(sharedRows(observed, approved, edge), identity), keys(sharedRows(approved, observed, edge), identity))) dimensions.add("memberships_grantors");
    }
    for (const [code, fields] of Object.entries(groups)) {
      const select = (rows, other) => sharedRows(rows, other, identity)
        .map(row => Object.fromEntries([...identity, ...fields].map(field => [field, row[field]])));
      if (compareCreatorFoundationCatalogs({[section]: select(observed, approved)}, {[section]: select(approved, observed)}).includes(section)) dimensions.add(code);
    }
    if (dimensions.size === initialSize) dimensions.add(section === "authUidFunctions" ? "auth_uid_metadata" : `${section}_metadata`);
  }
  return [...dimensions].sort();
}

export function formatCreatorTransitionVerification(classification, providerDimensions) {
  const status = clean(classification?.status);
  const differingSections = classification?.differingSections;
  const sectionStates = classification?.sectionStates;
  const differingSectionSha256 = classification?.differingSectionSha256;
  const blockers = classification?.blockers ?? [];
  const safeToken = value => typeof value === "string" && /^[A-Za-z0-9_]+$/u.test(value);
  const plainObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const sectionStateValues = new Set(["LEGACY_EXACT", "CURRENT_EXACT", "SHARED_EXACT", "DRIFT"]);
  if (!safeToken(status) || !Array.isArray(differingSections) || !plainObject(sectionStates) ||
      !plainObject(differingSectionSha256) || !Array.isArray(blockers)) {
    fail("diagnostic_invalid");
  }
  const sortedSections = [...differingSections].sort();
  const fingerprintKeys = Object.keys(differingSectionSha256).sort();
  if (differingSections.some(value => !safeToken(value)) || blockers.some(value => !safeToken(value)) ||
      new Set(differingSections).size !== differingSections.length ||
      sortedSections.join(",") !== differingSections.join(",") ||
      fingerprintKeys.join(",") !== differingSections.join(",") ||
      differingSections.some(key => !sectionStateValues.has(sectionStates[key]) ||
        !/^[a-f0-9]{64}$/u.test(differingSectionSha256[key] ?? ""))) {
    fail("diagnostic_invalid");
  }
  const lines = [
    `CREATOR_TARGET_TRANSITION_STATE=${status}`,
    `CREATOR_TARGET_TRANSITION_DIFFERING_SECTIONS=${differingSections.join(",") || "none"}`,
    `CREATOR_TARGET_TRANSITION_SECTION_STATES=${differingSections.map(key => `${key}:${sectionStates[key]}`).join(",") || "none"}`,
    `CREATOR_TARGET_TRANSITION_SECTION_SHA256=${differingSections.map(key => `${key}:${differingSectionSha256[key]}`).join(",") || "none"}`,
    `CREATOR_TARGET_TRANSITION_BLOCKERS=${blockers.join(",") || "none"}`,
    "CREATOR_TARGET_TRANSITION_APPLY=not_requested",
    "CREATOR_TARGET_TRANSITION_RUNTIME_ACTIVATED=false",
  ];
  if (providerDimensions !== undefined) {
    if (!Array.isArray(providerDimensions) || providerDimensions.some(value => !providerDimensionNames.has(value)) ||
        (providerDimensions.length > 0 && status !== "DRIFT") ||
        [...new Set(providerDimensions)].sort().join(",") !== providerDimensions.join(",")) fail("diagnostic_invalid");
    lines.push(`CREATOR_TARGET_TRANSITION_PROVIDER_DIMENSIONS=${providerDimensions.join(",") || "none"}`);
  }
  return lines.join("\n");
}

function verifyAdmissionClosedTarget(environment, trusted, variant = "current") {
  const output = runPsql(buildHostedCreatorCatalogVerificationSql([admissionClosedCatalog(trusted[variant])]), environment);
  if (output !== "[1]") fail(`${variant}_admission_closed_drift`);
}

function verifyTarget(environment, trusted) {
  const output = runPsql(buildCreatorFoundationCatalogSql(), environment);
  let snapshot;
  try { snapshot = JSON.parse(output); } catch { fail("snapshot_invalid"); }
  const classification = classifyCreatorTargetSnapshot(snapshot, trusted.referenceJson);
  return {snapshot, classification};
}

export async function main(args = process.argv.slice(2), environment = process.env) {
  const mode = args[0] ?? "--check";
  const includeProviderDimensions = mode === "--verify" && args.length === 2 && args[1] === "--provider-dimensions";
  const includeHostedDimensions = mode === "--verify" && args.length === 2 && args[1] === "--hosted-dimensions";
  if (args.length > 1 && !includeProviderDimensions && !includeHostedDimensions) fail("mode_invalid");
  const referenceDirectory = clean(environment.FANMIND_CREATOR_TRANSITION_REFERENCE_DIR);
  if (mode === "--check") {
    buildCreatorFoundationTransitionSource();
    return {
      exitCode: 0,
      output: `CREATOR_TARGET_TRANSITION_SOURCE=VERIFIED\nCREATOR_TARGET_TRANSITION_REFERENCE_ARTIFACT=${CREATOR_TARGET_TRANSITION_REFERENCE.artifactId}\nCREATOR_TARGET_TRANSITION_TRANSPORT=PROTECTED_STAGING_ONLY`,
    };
  }
  if (mode === "--restore-admission") {
    if (!referenceDirectory || !evaluateCreatorTargetEnvironment(environment, {mode: "restore"}).ok) fail("environment_invalid");
    const trusted = buildTrustedCreatorTransitionReference(referenceDirectory);
    const safety = runPsql(buildCreatorTargetSafetySql(), environment, "target_safety_failed");
    if (!safety.includes("CREATOR_TARGET_TRANSITION_SAFETY=PASS")) fail("target_safety_failed");
    const restored = runPsql(
      buildCreatorRpcAdmissionRestoreSql(trusted),
      environment,
      "admission_restore_failed",
    );
    if (!restored.includes("CREATOR_TARGET_TRANSITION_ADMISSION=OPEN")) fail("admission_restore_failed");
    return {exitCode: 0, output: "CREATOR_TARGET_TRANSITION_ADMISSION=OPEN"};
  }
  if (mode === "--verify-closed") {
    if (!referenceDirectory || !evaluateCreatorTargetEnvironment(environment, {mode: "verify"}).ok) fail("environment_invalid");
    const trusted = buildTrustedCreatorTransitionReference(referenceDirectory);
    const safety = runPsql(buildCreatorTargetSafetySql(), environment, "target_safety_failed");
    if (!safety.includes("CREATOR_TARGET_TRANSITION_SAFETY=PASS")) fail("target_safety_failed");
    verifyAdmissionClosedTarget(environment, trusted, "current");
    return {exitCode: 0, output: "CREATOR_TARGET_TRANSITION_SAFETY=PASS\nCREATOR_TARGET_TRANSITION_ADMISSION=CLOSED"};
  }
  if (!["--verify","--apply"].includes(mode) || !referenceDirectory) fail("mode_invalid");
  const requested = mode.slice(2);
  if (!evaluateCreatorTargetEnvironment(environment, {mode: requested}).ok) fail("environment_invalid");
  const trusted = buildTrustedCreatorTransitionReference(referenceDirectory);
  if (includeProviderDimensions) {
    const before = verifyTarget(environment, trusted);
    const dimensions = describeCreatorProviderDrift(before.classification, before.snapshot.catalog, trusted.reference.roleProfile);
    return {exitCode: before.classification.status.endsWith("_EXACT") ? 0 : 2,
      output: formatCreatorTransitionVerification(before.classification, dimensions)};
  }
  const expected = [trusted.legacy, trusted.current].map(expectedHostedCatalog);
  if (includeHostedDimensions) {
    return {exitCode: 0, output: formatHostedCreatorDrift(runPsql(buildHostedCreatorDriftSql(expected), environment))};
  }
  const matches = runPsql(buildHostedCreatorCatalogVerificationSql(expected), environment);
  if (matches !== "[1]" && matches !== "[2]") fail("hosted_contract_drift");
  if (mode === "--verify") {
    const state = matches === "[1]" ? "LEGACY_EXACT" : "CURRENT_EXACT";
    return {exitCode: 0, output: [
      `CREATOR_TARGET_TRANSITION_STATE=${state}`,
      "CREATOR_TARGET_TRANSITION_PROVIDER_CONTRACT=EFFECTIVE",
      "CREATOR_TARGET_TRANSITION_APPLY=not_requested",
      "CREATOR_TARGET_TRANSITION_RUNTIME_ACTIVATED=false",
    ].join("\n")};
  }
  if (matches === "[2]") {
    const gated = runPsql(buildCreatorRpcAdmissionCloseSql({current: trusted.current}), environment, "admission_gate_failed");
    if (!gated.includes("CREATOR_TARGET_TRANSITION_ADMISSION=CLOSED")) fail("admission_gate_failed");
    verifyAdmissionClosedTarget(environment, trusted, "current");
    const safety = runPsql(buildCreatorTargetSafetySql(), environment, "target_safety_failed");
    if (!safety.includes("CREATOR_TARGET_TRANSITION_SAFETY=PASS")) fail("target_safety_failed");
    return {exitCode: 0, output: "CREATOR_TARGET_TRANSITION_STATE=CURRENT_EXACT\nCREATOR_TARGET_TRANSITION_APPLY=not_requested\nCREATOR_TARGET_TRANSITION_POSTFLIGHT=CURRENT_EXACT\nCREATOR_TARGET_TRANSITION_ADMISSION=CLOSED"};
  }
  const gated = runPsql(buildCreatorRpcAdmissionCloseSql({legacy: trusted.legacy}), environment, "admission_gate_failed");
  if (!gated.includes("CREATOR_TARGET_TRANSITION_ADMISSION=CLOSED")) fail("admission_gate_failed");
  verifyAdmissionClosedTarget(environment, trusted, "legacy");
  const applied = runPsql(
    buildAtomicCreatorTransitionSql(trusted),
    environment,
    "apply_indeterminate_verify_before_retry",
  );
  if (!applied.includes("CREATOR_TARGET_TRANSITION_APPLY=COMMITTED") ||
      !applied.includes("CREATOR_TARGET_TRANSITION_POSTFLIGHT=CURRENT_EXACT") ||
      !applied.includes("CREATOR_TARGET_TRANSITION_ADMISSION=CLOSED")) fail("apply_indeterminate_verify_before_retry");
  verifyAdmissionClosedTarget(environment, trusted, "current");
  return {exitCode: 0, output: "CREATOR_TARGET_TRANSITION_STATE=CURRENT_EXACT\nCREATOR_TARGET_TRANSITION_APPLY=committed\nCREATOR_TARGET_TRANSITION_POSTFLIGHT=CURRENT_EXACT\nCREATOR_TARGET_TRANSITION_ADMISSION=CLOSED"};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(({output, exitCode}) => {
    console.log(output); process.exitCode = exitCode;
  }).catch(error => {
    const message = error instanceof Error && /^CREATOR_TARGET_TRANSITION_ERROR=[a-z_]+$/u.test(error.message)
      ? error.message : "CREATOR_TARGET_TRANSITION_ERROR=operation_failed";
    console.error(message); process.exitCode = 1;
  });
}
