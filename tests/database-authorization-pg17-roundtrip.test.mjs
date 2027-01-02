import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { BACKUP_ACTIVE_JOBS_SQL } from "../scripts/operations/backup-worker-install-policy.mjs";
import { createDatabase } from "../scripts/operations/backup-worker.mjs";
import {
  analyzeAuthorizationToc,
  DATABASE_AUTHORIZATION_CONTRACT_SQL,
  assertDatabaseAuthorizationRoles,
  captureDatabaseAuthorizationContract,
  AUTHORIZATION_COUNT_PAIR_PATTERN,
  snapshotTargetDatabaseAuthorization,
  validateAuthorizationContract,
} from "../scripts/operations/database-authorization-contract.mjs";
import { parseFullBackupRestoreReceipt } from "../scripts/operations/verify-full-backup-restore-receipt.mjs";

const POSTGRES_BIN = "/usr/lib/postgresql/17/bin";
const SOURCE_CONTAINER_ENV = "FANMIND_PG17_SOURCE_CONTAINER_ID";
const TARGET_CONTAINER_ENV = "FANMIND_PG17_TARGET_CONTAINER_ID";
const REQUIRE_CONTAINERS_ENV =
  "FANMIND_PG17_REQUIRE_SERVICE_CONTAINERS";
const CONTAINER_ID = /^[0-9a-f]{12,64}$/u;
const SOURCE_CONTAINER_ID = process.env[SOURCE_CONTAINER_ENV]?.trim() ?? "";
const TARGET_CONTAINER_ID = process.env[TARGET_CONTAINER_ENV]?.trim() ?? "";
const HAS_SERVICE_CONTAINERS =
  CONTAINER_ID.test(SOURCE_CONTAINER_ID) &&
  CONTAINER_ID.test(TARGET_CONTAINER_ID);
const REQUIRE_SERVICE_CONTAINERS =
  process.env[REQUIRE_CONTAINERS_ENV] === "true";
const MAX_COMMAND_OUTPUT_BYTES = 64 * 1024 * 1024;
const COMMAND_TIMEOUT_MS = 60_000;
const RESTORE_OPERATOR_ROLE = "ci_restore_operator";
const RESTORE_OPERATOR_PASSWORD = "fanmind-ci-restore-operator";
const FIXTURE_EXTENSION_NAME = "fanmind_ci_fixture";
const FIXTURE_EXTENSION_DIRECTORY = "/usr/share/postgresql/17/extension";
const FIXTURE_EXTENSION_CONTROL = `
comment = 'FanMind PostgreSQL 17 dependency-closure fixture'
default_version = '1.1'
relocatable = true
trusted = true
`.trimStart();
const FIXTURE_EXTENSION_SQL = `
create table fanmind_ci_fixture_records (
  id bigint generated always as identity,
  payload text not null,
  constraint fanmind_ci_fixture_records_pkey primary key (id)
);

create index fanmind_ci_fixture_payload_idx
  on fanmind_ci_fixture_records (payload);

create function fanmind_ci_fixture_echo(value text)
returns text
language sql
immutable
strict
parallel safe
as 'select $1';
`.trimStart();

const CORE_TABLES = Object.freeze([
  "contacts",
  "followups",
  "memories",
  "workspace_members",
  "workspaces",
]);

const ROLE_AND_CONTAINER_BASELINE_SQL = String.raw`
begin;

create role anon
  nosuperuser noinherit nocreaterole nocreatedb nologin noreplication
  nobypassrls;
create role authenticated
  nosuperuser noinherit nocreaterole nocreatedb nologin noreplication
  nobypassrls;
create role service_role
  nosuperuser noinherit nocreaterole nocreatedb nologin noreplication
  bypassrls;
create role dashboard_user
  nosuperuser inherit nocreaterole nocreatedb nologin noreplication
  nobypassrls;
create role supabase_etl_admin
  nosuperuser inherit nocreaterole nocreatedb nologin noreplication
  nobypassrls;
create role supabase_storage_admin
  nosuperuser inherit nocreaterole nocreatedb nologin noreplication
  nobypassrls;
create role ci_owner
  nosuperuser inherit nocreaterole nocreatedb nologin noreplication
  nobypassrls;
create role ci_auditor
  nosuperuser inherit nocreaterole nocreatedb nologin noreplication
  nobypassrls;
create role ci_late
  nosuperuser inherit nocreaterole nocreatedb nologin noreplication
  nobypassrls;

revoke all privileges on database postgres from public;
revoke all privileges on database postgres
  from postgres, dashboard_user, supabase_etl_admin, supabase_storage_admin;
grant connect, temporary on database postgres to public;
grant connect, create, temporary on database postgres to postgres;
grant connect, create, temporary on database postgres to dashboard_user;
grant create on database postgres to supabase_etl_admin;
grant create on database postgres to supabase_storage_admin;
alter database postgres set app.settings.jwt_exp to '3600';

set role pg_database_owner;
revoke all privileges on schema public from public;
revoke all privileges on schema public
  from postgres, anon, authenticated, service_role, dashboard_user;
grant all privileges on schema public to pg_database_owner;
grant usage on schema public
  to public, postgres, anon, authenticated, service_role;
reset role;

create schema extensions authorization postgres;
revoke all privileges on schema extensions from public;
revoke all privileges on schema extensions
  from postgres, anon, authenticated, service_role, dashboard_user;
grant all privileges on schema extensions to postgres;
grant usage on schema extensions to anon, authenticated, service_role;
grant usage, create on schema extensions to dashboard_user;
create extension pgcrypto with schema extensions version '1.3';

-- Install the trusted CI extension as a non-bootstrap owner, then return the
-- database and host-schema ACLs to the production-compatible baseline.
grant create on database postgres to ci_owner;
grant usage, create on schema extensions to ci_owner;
set role ci_owner;
create extension fanmind_ci_fixture
  with schema extensions version '1.1';
reset role;
revoke usage, create on schema extensions from ci_owner;
revoke create on database postgres from ci_owner;

commit;
`;

const TARGET_BOOTSTRAP_SQL = String.raw`
create role ci_restore_operator
  superuser inherit createrole createdb login noreplication bypassrls
  connection limit -1
  password 'fanmind-ci-restore-operator';
`;

const RESTRICTED_SECURITY_DEFINERS = Array.from(
  { length: 12 },
  (_, index) => `restricted_sd_${String(index + 1).padStart(2, "0")}`,
);

const RESTRICTED_SECURITY_DEFINER_SQL = RESTRICTED_SECURITY_DEFINERS.map(
  (functionName) => String.raw`
create function public.${functionName}()
returns integer
language sql
security definer
set search_path = pg_catalog
as 'select 1';
revoke all privileges on function public.${functionName}()
  from public, anon, authenticated;
grant execute on function public.${functionName}() to service_role;
`,
).join("\n");

const SOURCE_AUTHORIZATION_SQL = String.raw`
begin;

create table public.contacts (id bigint primary key);
create table public.followups (id bigint primary key);
create table public.memories (id bigint primary key);
create table public.workspace_members (id bigint primary key);
create table public.workspaces (id bigint primary key);

alter table public.contacts enable row level security;
alter table public.followups enable row level security;
alter table public.memories enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspaces enable row level security;

grant select, insert, update, delete, truncate, references, trigger, maintain
  on table
    public.contacts,
    public.followups,
    public.memories,
    public.workspace_members,
    public.workspaces
  to anon, authenticated, service_role;

create schema app_acl authorization ci_owner;
set role ci_owner;
grant usage on schema app_acl to ci_auditor;

create table app_acl.explicit_default_acl (
  id bigint primary key,
  payload text
);
-- Materialize an explicit ACL without rebuilding PostgreSQL 17's complete
-- owner-default privilege set (which includes MAINTAIN).
revoke select on table app_acl.explicit_default_acl from ci_owner;
grant select on table app_acl.explicit_default_acl to ci_owner;

create table app_acl.column_acl (
  id bigint primary key,
  visible text,
  editable text
);
grant select (visible), update (editable)
  on table app_acl.column_acl
  to ci_auditor;

alter default privileges for role ci_owner in schema app_acl
  grant select on tables to ci_auditor;
create table app_acl.defaulted_table (
  id bigint primary key,
  payload text
);
reset role;

${RESTRICTED_SECURITY_DEFINER_SQL}

create function public.trim_conversation_messages_to_latest_50()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as 'begin return new; end';

create table public.conversation_messages (
  id bigint primary key,
  body text
);
alter table public.conversation_messages enable row level security;
create trigger trim_conversation_messages
before insert on public.conversation_messages
for each row
execute function public.trim_conversation_messages_to_latest_50();

commit;
`;

const TARGET_BASELINE_FINGERPRINT_SQL = String.raw`
with recursive extension_object_closure(classid, objid, objsubid) as (
  select dependency.classid, dependency.objid, dependency.objsubid
  from pg_catalog.pg_depend as dependency
  where dependency.refclassid =
        'pg_catalog.pg_extension'::pg_catalog.regclass
    and dependency.deptype = 'e'

  union

  select dependency.classid, dependency.objid, dependency.objsubid
  from extension_object_closure as parent
  join pg_catalog.pg_depend as dependency
    on dependency.refclassid = parent.classid
   and dependency.refobjid = parent.objid
   and (
     parent.objsubid = 0
     or dependency.refobjsubid = parent.objsubid
   )
   and dependency.deptype in ('i', 'a', 'P', 'S')
)
select pg_catalog.jsonb_build_object(
  'extensions', (
    select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_array(
        extension.extname,
        extension.extversion,
        namespace.nspname,
        owner_role.rolname
      )
      order by extension.extname collate "C"
    )
    from pg_catalog.pg_extension as extension
    join pg_catalog.pg_namespace as namespace
      on namespace.oid = extension.extnamespace
    join pg_catalog.pg_roles as owner_role
      on owner_role.oid = extension.extowner
  ),
  'container_schemas', (
    select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_array(
        namespace.nspname,
        owner_role.rolname,
        namespace.nspacl::text
      )
      order by namespace.nspname collate "C"
    )
    from pg_catalog.pg_namespace as namespace
    join pg_catalog.pg_roles as owner_role
      on owner_role.oid = namespace.nspowner
    where namespace.nspname in ('extensions', 'public')
  ),
  'application_schema_count', (
    select count(*)
    from pg_catalog.pg_namespace as namespace
    where namespace.nspname !~ '^pg_'
      and namespace.nspname not in (
        'extensions',
        'information_schema',
        'public'
      )
  ),
  'application_relation_count', (
    select count(*)
    from pg_catalog.pg_class as relation
    join pg_catalog.pg_namespace as namespace
      on namespace.oid = relation.relnamespace
    where namespace.nspname in ('extensions', 'public')
      and not exists (
        select 1
        from extension_object_closure as extension_object
        where extension_object.classid =
              'pg_catalog.pg_class'::pg_catalog.regclass
          and extension_object.objid = relation.oid
          and extension_object.objsubid = 0
      )
  ),
  'application_function_count', (
    select count(*)
    from pg_catalog.pg_proc as function_definition
    join pg_catalog.pg_namespace as namespace
      on namespace.oid = function_definition.pronamespace
    where namespace.nspname in ('extensions', 'public')
      and not exists (
        select 1
        from extension_object_closure as extension_object
        where extension_object.classid =
              'pg_catalog.pg_proc'::pg_catalog.regclass
          and extension_object.objid = function_definition.oid
          and extension_object.objsubid = 0
      )
  ),
  'default_acl_count', (
    select count(*) from pg_catalog.pg_default_acl
  )
)::text;
`;

const DATABASE_COLLATION_PROFILE_SQL = String.raw`
select pg_catalog.jsonb_build_object(
  'provider', database_definition.datlocprovider::text,
  'stored_collversion', database_definition.datcollversion,
  'actual_collversion',
    pg_catalog.pg_database_collation_actual_version(
      database_definition.oid
    ),
  'stored_matches_actual',
    database_definition.datcollversion is not distinct from
      pg_catalog.pg_database_collation_actual_version(
        database_definition.oid
      )
)::text
from pg_catalog.pg_database as database_definition
where database_definition.datname = pg_catalog.current_database();
`;

const FIXTURE_FUNCTION_OWNER_SQL = String.raw`
select owner_role.rolname
from pg_catalog.pg_proc as function_definition
join pg_catalog.pg_namespace as namespace
  on namespace.oid = function_definition.pronamespace
join pg_catalog.pg_roles as owner_role
  on owner_role.oid = function_definition.proowner
where namespace.nspname = 'extensions'
  and function_definition.proname = 'fanmind_ci_fixture_echo'
  and function_definition.oid =
      pg_catalog.to_regprocedure(
        'extensions.fanmind_ci_fixture_echo(text)'
      );
`;

const FIXTURE_EXTENSION_INVENTORY_SQL = String.raw`
with recursive selected_extension as (
  select
    extension.oid,
    extension.extname,
    extension.extversion,
    extension.extrelocatable,
    namespace.nspname as schema_name,
    owner_role.rolname as owner_name
  from pg_catalog.pg_extension as extension
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = extension.extnamespace
  join pg_catalog.pg_roles as owner_role
    on owner_role.oid = extension.extowner
  where extension.extname = 'fanmind_ci_fixture'
), direct_members(classid, objid, objsubid) as (
  select dependency.classid, dependency.objid, dependency.objsubid
  from selected_extension as extension
  join pg_catalog.pg_depend as dependency
    on dependency.refclassid =
       'pg_catalog.pg_extension'::pg_catalog.regclass
   and dependency.refobjid = extension.oid
   and dependency.deptype = 'e'
), dependency_closure(classid, objid, objsubid) as (
  select member.classid, member.objid, member.objsubid
  from direct_members as member

  union

  select dependency.classid, dependency.objid, dependency.objsubid
  from dependency_closure as parent
  join pg_catalog.pg_depend as dependency
    on dependency.refclassid = parent.classid
   and dependency.refobjid = parent.objid
   and (
     parent.objsubid = 0
     or dependency.refobjsubid = parent.objsubid
   )
   and dependency.deptype in ('i', 'a', 'P', 'S')
), closure_inventory as (
  select
    member.classid,
    member.objid,
    member.objsubid,
    identified.type,
    case
      when toast_parent.oid is not null then toast_parent_namespace.nspname
      when toast_index_parent.oid is not null
        then toast_index_parent_namespace.nspname
      else identified.schema
    end as schema,
    case
      when toast_parent.oid is not null then '<toast-table>'
      when toast_index_parent.oid is not null then '<toast-index>'
      else identified.name
    end as name,
    case
      when toast_parent.oid is not null then
        'toast table for ' ||
        pg_catalog.quote_ident(toast_parent_namespace.nspname) || '.' ||
        pg_catalog.quote_ident(toast_parent.relname)
      when toast_index_parent.oid is not null then
        'toast index for ' ||
        pg_catalog.quote_ident(toast_index_parent_namespace.nspname) || '.' ||
        pg_catalog.quote_ident(toast_index_parent.relname)
      else identified.identity
    end as identity,
    case
      when member.classid =
           'pg_catalog.pg_class'::pg_catalog.regclass then (
        select pg_catalog.pg_get_userbyid(object.relowner)
        from pg_catalog.pg_class as object
        where object.oid = member.objid
      )
      when member.classid =
           'pg_catalog.pg_proc'::pg_catalog.regclass then (
        select pg_catalog.pg_get_userbyid(object.proowner)
        from pg_catalog.pg_proc as object
        where object.oid = member.objid
      )
      when member.classid =
           'pg_catalog.pg_type'::pg_catalog.regclass then (
        select pg_catalog.pg_get_userbyid(object.typowner)
        from pg_catalog.pg_type as object
        where object.oid = member.objid
      )
      when member.classid =
           'pg_catalog.pg_language'::pg_catalog.regclass then (
        select pg_catalog.pg_get_userbyid(object.lanowner)
        from pg_catalog.pg_language as object
        where object.oid = member.objid
      )
      else null
    end as owner_name
  from dependency_closure as member
  left join pg_catalog.pg_class as member_relation
    on member.classid = 'pg_catalog.pg_class'::pg_catalog.regclass
   and member_relation.oid = member.objid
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
  cross join lateral pg_catalog.pg_identify_object(
    member.classid,
    member.objid,
    member.objsubid
  ) as identified
), canonical_members as (
  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_array(
        member.classid::pg_catalog.regclass::text,
        member.type,
        member.schema,
        member.name,
        member.identity,
        member.owner_name
      )
      order by
        member.classid::pg_catalog.regclass::text collate "C",
        member.type collate "C",
        member.schema collate "C" nulls first,
        member.name collate "C" nulls first,
        member.identity collate "C",
        member.owner_name collate "C" nulls first
    ),
    '[]'::pg_catalog.jsonb
  ) as value
  from closure_inventory as member
), fixture_relations as (
  select
    count(*) filter (where relation.relkind = 'r')::integer as table_count,
    count(*) filter (where relation.relkind = 'S')::integer
      as sequence_count,
    count(*) filter (where relation.relkind = 'i')::integer as index_count
  from pg_catalog.pg_class as relation
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = relation.relnamespace
  where namespace.nspname = 'extensions'
    and relation.relname in (
      'fanmind_ci_fixture_records',
      'fanmind_ci_fixture_records_id_seq',
      'fanmind_ci_fixture_records_pkey',
      'fanmind_ci_fixture_payload_idx'
    )
), fixture_functions as (
  select count(*)::integer as function_count
  from pg_catalog.pg_proc as function_definition
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = function_definition.pronamespace
  where namespace.nspname = 'extensions'
    and function_definition.proname = 'fanmind_ci_fixture_echo'
)
select pg_catalog.jsonb_build_object(
  'extension', pg_catalog.jsonb_build_array(
    extension.extname,
    extension.extversion,
    extension.extrelocatable,
    extension.schema_name,
    extension.owner_name
  ),
  'members', members.value,
  'direct_member_count', (select count(*) from direct_members),
  'closure_member_count', (select count(*) from dependency_closure),
  'derived_member_count', (
    select count(*)
    from dependency_closure as member
    where not exists (
      select 1
      from direct_members as direct
      where direct.classid = member.classid
        and direct.objid = member.objid
        and direct.objsubid = member.objsubid
    )
  ),
  'table_count', relation.table_count,
  'sequence_count', relation.sequence_count,
  'index_count', relation.index_count,
  'function_count', function_definition.function_count
)::text
from selected_extension as extension
cross join canonical_members as members
cross join fixture_relations as relation
cross join fixture_functions as function_definition;
`;

const EXPLICIT_DEFAULT_ACL_SQL = String.raw`
with relation as (
  select definition.relowner, definition.relacl
  from pg_catalog.pg_class as definition
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = definition.relnamespace
  where namespace.nspname = 'app_acl'
    and definition.relname = 'explicit_default_acl'
    and definition.relkind = 'r'
), current_acl as (
  select privilege.*
  from relation
  cross join lateral pg_catalog.aclexplode(
    coalesce(
      relation.relacl,
      pg_catalog.acldefault('r'::"char", relation.relowner)
    )
  ) as privilege
), hard_default_acl as (
  select privilege.*
  from relation
  cross join lateral pg_catalog.aclexplode(
    pg_catalog.acldefault('r'::"char", relation.relowner)
  ) as privilege
)
select pg_catalog.jsonb_build_object(
  'raw_acl_is_explicit', (select relacl is not null from relation),
  'raw_acl', (select relacl::text from relation),
  'hard_default_acl', (
    select pg_catalog.acldefault('r'::"char", relowner)::text
    from relation
  ),
  'semantically_default',
    not exists (
      select * from current_acl
      except
      select * from hard_default_acl
    )
    and not exists (
      select * from hard_default_acl
      except
      select * from current_acl
    )
)::text;
`;

const COLUMN_ACL_SQL = String.raw`
select coalesce(
  pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_array(
      attribute.attname,
      grantee_role.rolname,
      grantor_role.rolname,
      privilege.privilege_type,
      privilege.is_grantable
    )
    order by
      attribute.attname collate "C",
      privilege.privilege_type collate "C"
  ),
  '[]'::pg_catalog.jsonb
)::text
from pg_catalog.pg_attribute as attribute
join pg_catalog.pg_class as relation on relation.oid = attribute.attrelid
join pg_catalog.pg_namespace as namespace
  on namespace.oid = relation.relnamespace
cross join lateral pg_catalog.aclexplode(attribute.attacl) as privilege
join pg_catalog.pg_roles as grantee_role
  on grantee_role.oid = privilege.grantee
join pg_catalog.pg_roles as grantor_role
  on grantor_role.oid = privilege.grantor
where namespace.nspname = 'app_acl'
  and relation.relname = 'column_acl';
`;

const DEFAULT_ACL_SQL = String.raw`
select coalesce(
  pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_array(
      owner_role.rolname,
      namespace.nspname,
      default_acl.defaclobjtype,
      grantee_role.rolname,
      grantor_role.rolname,
      privilege.privilege_type,
      privilege.is_grantable
    )
    order by
      owner_role.rolname collate "C",
      namespace.nspname collate "C",
      default_acl.defaclobjtype,
      grantee_role.rolname collate "C",
      privilege.privilege_type collate "C"
  ),
  '[]'::pg_catalog.jsonb
)::text
from pg_catalog.pg_default_acl as default_acl
join pg_catalog.pg_roles as owner_role
  on owner_role.oid = default_acl.defaclrole
join pg_catalog.pg_namespace as namespace
  on namespace.oid = default_acl.defaclnamespace
cross join lateral pg_catalog.aclexplode(default_acl.defaclacl) as privilege
join pg_catalog.pg_roles as grantee_role
  on grantee_role.oid = privilege.grantee
join pg_catalog.pg_roles as grantor_role
  on grantor_role.oid = privilege.grantor
where owner_role.rolname = 'ci_owner'
  and namespace.nspname = 'app_acl';
`;

function runCommand(command, args, { input, env } = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      env: { ...process.env, ...env },
      shell: false,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const stdout = [];
    const stderr = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let settled = false;
    let timeout;

    function finish(error, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (error) reject(error);
      else resolvePromise(value);
    }

    timeout = setTimeout(() => {
      child.kill("SIGTERM");
      finish(new Error(`pg17_roundtrip_command_timeout:${command}`));
    }, COMMAND_TIMEOUT_MS);

    child.stdout.on("data", (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > MAX_COMMAND_OUTPUT_BYTES) {
        child.kill("SIGTERM");
        finish(new Error("pg17_roundtrip_stdout_too_large"));
        return;
      }
      stdout.push(Buffer.from(chunk));
    });
    child.stderr.on("data", (chunk) => {
      stderrBytes += chunk.length;
      if (stderrBytes > MAX_COMMAND_OUTPUT_BYTES) {
        child.kill("SIGTERM");
        finish(new Error("pg17_roundtrip_stderr_too_large"));
        return;
      }
      stderr.push(Buffer.from(chunk));
    });
    child.once("error", finish);
    child.once("close", (code) => {
      if (settled) return;
      const output = Buffer.concat(stdout, stdoutBytes).toString("utf8");
      const diagnostic = Buffer.concat(stderr, stderrBytes).toString("utf8");
      if (code !== 0) {
        finish(
          new Error(
            `pg17_roundtrip_command_failed:${command}:${code}:` +
              diagnostic.slice(0, 4096),
          ),
        );
        return;
      }
      finish(null, { stdout: output, stderr: diagnostic });
    });

    child.stdin.end(input);
  });
}

const CAPACITY_STAGES = ["ledger", "credit", "checkout", "purchase", "repurchase"];
const TEST_DATABASES = ["postgres", "fanmind_current_restore", "fanmind_reviewed39_restore", "fanmind_workspace116_restore",
  ...CAPACITY_STAGES.map((stage) => `fanmind_capacity_${stage}_restore`)];

async function dockerPsql(containerId, password, sql, database = "postgres") {
  assert.ok(TEST_DATABASES.includes(database));
  await runCommand(
    "docker",
    [
      "exec",
      "-i",
      "--user",
      "0",
      "-e",
      `PGPASSWORD=${password}`,
      containerId,
      `${POSTGRES_BIN}/psql`,
      "--no-psqlrc",
      "--no-password",
      "--set",
      "ON_ERROR_STOP=1",
      "--username",
      "postgres",
      "--dbname",
      database,
    ],
    { input: sql },
  );
}

async function dockerPsqlScalar(
  containerId,
  password,
  sql,
  { readOnly = false, database = "postgres" } = {},
) {
  assert.ok(TEST_DATABASES.includes(database));
  const result = await runCommand(
    "docker",
    [
      "exec",
      "-i",
      "--user",
      "0",
      "-e",
      `PGPASSWORD=${password}`,
      ...(readOnly
        ? [
            "-e",
            "PGOPTIONS=-c default_transaction_read_only=on " +
              "-c search_path=pg_catalog,pg_temp",
          ]
        : []),
      containerId,
      `${POSTGRES_BIN}/psql`,
      "--no-psqlrc",
      "--no-password",
      "--no-align",
      "--tuples-only",
      "--quiet",
      "--set",
      "ON_ERROR_STOP=1",
      "--username",
      "postgres",
      "--dbname",
      database,
    ],
    { input: sql },
  );
  return result.stdout.trim();
}

async function writeExecutable(path, lines) {
  await writeFile(path, `${lines.join("\n")}\n`, {
    flag: "wx",
    mode: 0o700,
  });
}

function psqlWrapperLines(containerId, password) {
  return [
    "#!/usr/bin/env bash",
    "set -Eeuo pipefail",
    `container_id=\"${containerId}\"`,
    `password=\"${password}\"`,
    "exec docker exec -i --user 0 " +
      '-e "PGPASSWORD=$password" ' +
      '-e "PGOPTIONS=${PGOPTIONS:-} -c jit=off" ' +
      '-e "PGAPPNAME=${PGAPPNAME:-}" ' +
      `\"$container_id\" ${POSTGRES_BIN}/psql \"$@\"`,
  ];
}

function pgDumpWrapperLines({
  containerId,
  password,
  noPrivileges,
  injectLateGrant,
}) {
  const lines = [
    "#!/usr/bin/env bash",
    "set -Eeuo pipefail",
    `source_id=\"${containerId}\"`,
    `password=\"${password}\"`,
    'output=""',
    "args=()",
    "while (($# > 0)); do",
    '  case "$1" in',
    "    --file)",
    "      (($# >= 2)) || exit 64",
    '      output="$2"',
    "      shift 2",
    "      ;;",
    "    --file=*)",
    '      output="${1#--file=}"',
    "      shift",
    "      ;;",
    "    *)",
    '      args+=("$1")',
    "      shift",
    "      ;;",
    "  esac",
    "done",
    '[[ -n "$output" && "$output" == /* ]] || exit 64',
    '[[ "${#args[@]}" -eq 10 ]] || exit 64',
    '[[ "${args[0]}" == "--format=custom" ]] || exit 64',
    '[[ "${args[1]}" =~ ^--snapshot=[0-9A-F]{8}-[0-9A-F]{8}-[1-9][0-9]*$ ]] || exit 64',
    '[[ "${args[2]}" == "--no-password" ]] || exit 64',
    '[[ "${args[3]}" == "--host" ]] || exit 64',
    '[[ "${args[4]}" == "127.0.0.1" ]] || exit 64',
    '[[ "${args[5]}" == "--port" ]] || exit 64',
    '[[ "${args[6]}" == "5432" ]] || exit 64',
    '[[ "${args[7]}" == "--username" ]] || exit 64',
    '[[ "${args[8]}" == "postgres" ]] || exit 64',
    '[[ "${args[9]}" == "postgres" ]] || exit 64',
    'container_dump="/tmp/fanmind-pg17-dump-$$.dump"',
    "cleanup() {",
    '  docker exec --user 0 "$source_id" rm -f -- "$container_dump"',
    "}",
    "trap cleanup EXIT",
  ];
  if (injectLateGrant) {
    lines.push(
      "docker exec --user 0 " +
        '-e "PGPASSWORD=$password" ' +
        `\"$source_id\" ${POSTGRES_BIN}/psql ` +
        "--no-psqlrc --no-password --set ON_ERROR_STOP=1 " +
        "--username postgres --dbname postgres " +
        ' --command "grant select on table ' +
        'app_acl.explicit_default_acl to ci_late;"',
    );
  }
  if (noPrivileges) lines.push('args=("-x" "${args[@]}")');
  lines.push(
    "docker exec --user 0 " +
      '-e "PGPASSWORD=$password" ' +
      `\"$source_id\" ${POSTGRES_BIN}/pg_dump ` +
      '"${args[@]}" --file "$container_dump"',
    'docker cp "${source_id}:${container_dump}" "$output"',
    'chmod 0600 "$output"',
  );
  return lines;
}

function pgRestoreListWrapperLines(containerId) {
  return [
    "#!/usr/bin/env bash",
    "set -Eeuo pipefail",
    `source_id=\"${containerId}\"`,
    '[[ "$#" -eq 2 && "$1" == "--list" ]] || exit 64',
    'archive="$2"',
    '[[ -f "$archive" ]] || exit 66',
    'container_archive="/tmp/fanmind-pg17-list-$$.dump"',
    "cleanup() {",
    '  docker exec --user 0 "$source_id" rm -f -- "$container_archive"',
    "}",
    "trap cleanup EXIT",
    'docker cp "$archive" "${source_id}:${container_archive}"',
    "docker exec --user 0 " +
      `\"$source_id\" ${POSTGRES_BIN}/pg_restore ` +
      '--list "$container_archive"',
  ];
}

function fakeAgeWrapperLines() {
  return [
    "#!/usr/bin/env bash",
    "set -Eeuo pipefail",
    '[[ "${FANMIND_PG17_FORBID_AGE:-false}" != "true" ]] || exit 90',
    'output=""',
    'input=""',
    "while (($# > 0)); do",
    '  case "$1" in',
    "    -R)",
    "      (($# >= 2)) || exit 64",
    "      shift 2",
    "      ;;",
    "    -o)",
    "      (($# >= 2)) || exit 64",
    '      output="$2"',
    "      shift 2",
    "      ;;",
    "    *)",
    '      input="$1"',
    "      shift",
    "      ;;",
    "  esac",
    "done",
    '[[ -n "$input" && -n "$output" ]] || exit 64',
    'install -m 0600 -- "$input" "$output"',
  ];
}

function filterExtensionsSchemaToc(toc) {
  const schemaEntry =
    /^[1-9][0-9]*; 2615 [1-9][0-9]* SCHEMA - extensions postgres$/u;
  const lines = toc.split("\n");
  const matches = lines.filter((line) => schemaEntry.test(line));
  assert.equal(matches.length, 1, "one exact extensions schema TOC entry");
  let changed = 0;
  const filtered = lines.map((line) => {
    if (line !== matches[0]) return line;
    changed += 1;
    return `;${line}`;
  }).join("\n");
  assert.equal(changed, 1, "only the extensions schema entry is filtered");
  return filtered;
}

function authorizationReceipt(result) {
  const contract = result.manifest.authorization_contract;
  return {
    schemaVersion: 2,
    createdAt: new Date().toISOString(),
    sourceArtifactBasename: "fanmind-full-1720000000000.tar.gz.age",
    outerSha256: "a".repeat(64),
    productionCommit: "b".repeat(40),
    databasePartEncryptedSha256: result.sha256,
    databaseDumpSha256: result.sha256,
    databaseAuthorizationContractVersion: contract.schema_version,
    databaseAuthorizationFingerprintSha256: contract.fingerprint_sha256,
    databaseAuthorizationRecordCount: contract.record_count,
    databaseAuthorizationGrantTupleCount: contract.grant_tuple_count,
    databaseAuthorizationRequiredRoles: contract.required_roles,
    databaseAuthorizationRequiredRolesSha256:
      contract.required_roles_sha256,
    databaseAuthorizationRoleFingerprintSha256:
      contract.role_fingerprint_sha256,
    databaseAuthorizationRoleRecordCount: contract.role_record_count,
    databaseAuthorizationContainerFingerprintSha256:
      contract.database_container_fingerprint_sha256,
    databaseAuthorizationContainerRecordCount:
      contract.database_container_record_count,
    databaseAuthorizationRequiredExtensions: contract.required_extensions,
    databaseAuthorizationRequiredExtensionsSha256:
      contract.required_extensions_sha256,
    databaseAuthorizationExtensionFingerprintSha256:
      contract.extension_fingerprint_sha256,
    databaseAuthorizationExtensionRecordCount:
      contract.extension_record_count,
    databaseCoreTableAppGrantTupleCount:
      contract.core_table_app_grant_tuple_count,
    databaseRestrictedSecurityDefinerFunctionCount:
      contract.restricted_security_definer_function_count,
    databaseAclTocEntryCount: contract.archive_acl_toc_entry_count,
    databaseDefaultAclTocEntryCount:
      contract.archive_default_acl_toc_entry_count,
    databaseAclTocSha256: contract.archive_acl_toc_sha256,
    databasePrivilegesArchived: true,
    databaseOwnershipArchived: true,
    verifier: "passed",
  };
}

function setEnvironment(values) {
  const previous = new Map();
  for (const [name, value] of Object.entries(values)) {
    previous.set(name, process.env[name]);
    process.env[name] = value;
  }
  return () => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}

async function captureContract(psqlBin, pgpassFile, username = "postgres") {
  return captureDatabaseAuthorizationContract({
    psqlBin,
    host: "127.0.0.1",
    port: "5432",
    username,
    database: "postgres",
    env: {
      PATH: process.env.PATH ?? "/usr/bin:/bin",
      PGPASSFILE: pgpassFile,
    },
  });
}

function fixtureExtensionCreateSql(ownerName, version) {
  assert.match(ownerName, /^(?:ci_owner|postgres)$/u);
  assert.match(version, /^1\.[01]$/u);
  if (ownerName === "postgres") {
    return String.raw`
begin;
drop extension if exists fanmind_ci_fixture;
create extension fanmind_ci_fixture
  with schema extensions version '${version}';
commit;
`;
  }
  return String.raw`
begin;
drop extension if exists fanmind_ci_fixture;
grant create on database postgres to ci_owner;
grant usage, create on schema extensions to ci_owner;
set role ci_owner;
create extension fanmind_ci_fixture
  with schema extensions version '${version}';
reset role;
revoke usage, create on schema extensions from ci_owner;
revoke create on database postgres from ci_owner;
commit;
`;
}

function alterFixtureFunctionOwnerSql(ownerName) {
  assert.match(ownerName, /^(?:ci_owner|postgres)$/u);
  if (ownerName === "postgres") {
    return "alter function extensions.fanmind_ci_fixture_echo(text) " +
      "owner to postgres;";
  }
  return String.raw`
begin;
grant usage, create on schema extensions to ci_owner;
alter function extensions.fanmind_ci_fixture_echo(text) owner to ci_owner;
revoke usage, create on schema extensions from ci_owner;
commit;
`;
}

async function fixtureExtensionInventory(containerId, password) {
  return JSON.parse(
    await dockerPsqlScalar(
      containerId,
      password,
      FIXTURE_EXTENSION_INVENTORY_SQL,
    ),
  );
}

async function productionEmptyTargetSql() {
  const runner = await readFile(
    new URL(
      "../scripts/operations/run-database-restore-drill.sh",
      import.meta.url,
    ),
    "utf8",
  );
  const match = runner.match(
    /empty_target_sql="\n([\s\S]*?)\n"\n\nif ! empty_target_result=/u,
  );
  assert.ok(match, "extract the exact production empty-target SQL");
  return match[1].replaceAll("\\$", "$");
}

async function assertAuthorizationPreflightRejectsWithoutWrite({
  containerId,
  password,
  receiptPath,
  targetPsql,
  pgpassFile,
}) {
  const [beforeExtensionInventory, beforeTargetBaseline] = await Promise.all([
    dockerPsqlScalar(
      containerId,
      password,
      FIXTURE_EXTENSION_INVENTORY_SQL,
    ),
    dockerPsqlScalar(
      containerId,
      password,
      TARGET_BASELINE_FINGERPRINT_SQL,
    ),
  ]);
  await assert.rejects(
    assertDatabaseAuthorizationRoles({
      receiptPath,
      psqlBin: targetPsql,
      host: "127.0.0.1",
      port: "5432",
      username: RESTORE_OPERATOR_ROLE,
      database: "postgres",
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        PGPASSFILE: pgpassFile,
      },
    }),
    (error) => error?.message === "authorization_extension_contract_mismatch",
  );
  const [afterExtensionInventory, afterTargetBaseline] = await Promise.all([
    dockerPsqlScalar(
      containerId,
      password,
      FIXTURE_EXTENSION_INVENTORY_SQL,
    ),
    dockerPsqlScalar(
      containerId,
      password,
      TARGET_BASELINE_FINGERPRINT_SQL,
    ),
  ]);
  assert.equal(
    afterExtensionInventory,
    beforeExtensionInventory,
    "authorization preflight rejects extension drift without a target write",
  );
  assert.equal(afterTargetBaseline, beforeTargetBaseline);
}

test("PostgreSQL 17 Docker tool shims are valid Bash", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "fanmind-pg17-shims-"));
  context.after(async () => {
    await rm(directory, { force: true, recursive: true });
  });
  const placeholderContainer = "0".repeat(64);
  const placeholderPassword = "synthetic-ci-password";
  const fixtures = [
    ["source-psql", psqlWrapperLines(placeholderContainer, placeholderPassword)],
    ["target-psql", psqlWrapperLines(placeholderContainer, placeholderPassword)],
    [
      "pg-dump-no-privileges",
      pgDumpWrapperLines({
        containerId: placeholderContainer,
        password: placeholderPassword,
        noPrivileges: true,
        injectLateGrant: false,
      }),
    ],
    [
      "pg-dump-snapshot",
      pgDumpWrapperLines({
        containerId: placeholderContainer,
        password: placeholderPassword,
        noPrivileges: false,
        injectLateGrant: true,
      }),
    ],
    ["source-pg-restore", pgRestoreListWrapperLines(placeholderContainer)],
    ["fake-age", fakeAgeWrapperLines()],
  ];

  await Promise.all(fixtures.map(async ([name, lines]) => {
    const path = join(directory, name);
    await writeExecutable(path, lines);
    await runCommand("bash", ["-n", path]);
  }));

  const emptyTargetSql = await productionEmptyTargetSql();
  assert.match(emptyTargetSql, /select count\(\*\)::text from user_objects;/iu);
});

test(
  "PostgreSQL 17 preserves the FanMind ownership and ACL contract",
  {
    skip:
      HAS_SERVICE_CONTAINERS || REQUIRE_SERVICE_CONTAINERS
        ? false
        : `set ${SOURCE_CONTAINER_ENV} and ${TARGET_CONTAINER_ENV}`,
    // Three complete generations; CI disables repeated JIT compilation only.
    // Every command remains bounded and authorization assertions are unchanged.
    timeout: 600_000,
  },
  async (context) => {
    assert.match(SOURCE_CONTAINER_ID, CONTAINER_ID, SOURCE_CONTAINER_ENV);
    assert.match(TARGET_CONTAINER_ID, CONTAINER_ID, TARGET_CONTAINER_ENV);
    assert.notEqual(
      SOURCE_CONTAINER_ID,
      TARGET_CONTAINER_ID,
      "source and target must be independent disposable clusters",
    );
    const password = process.env.FANMIND_PG17_PASSWORD?.trim() ?? "";
    assert.match(password, /^[A-Za-z0-9_-]{16,128}$/u);

    const temporaryRoot = await mkdtemp(
      join(tmpdir(), "fanmind-pg17-authorization-"),
    );
    context.after(async () => {
      await rm(temporaryRoot, { force: true, recursive: true });
    });

    const toolsDirectory = join(temporaryRoot, "tools");
    const legacyDirectory = join(temporaryRoot, "legacy");
    const goodDirectory = join(temporaryRoot, "good");
    await Promise.all([
      mkdir(toolsDirectory, { mode: 0o700 }),
      mkdir(legacyDirectory, { mode: 0o700 }),
      mkdir(goodDirectory, { mode: 0o700 }),
    ]);

    const sourcePsql = join(toolsDirectory, "source-psql");
    const targetPsql = join(toolsDirectory, "target-psql");
    const legacyPgDump = join(toolsDirectory, "pg-dump-no-privileges");
    const snapshotPgDump = join(toolsDirectory, "pg-dump-snapshot");
    const sourcePgRestore = join(toolsDirectory, "source-pg-restore");
    const fakeAge = join(toolsDirectory, "fake-age");
    const pgpassFile = join(temporaryRoot, "pgpass");
    const caCertificate = join(temporaryRoot, "database-ca.pem");
    const recipientFile = join(temporaryRoot, "recipient.txt");
    const fixtureControlFile = join(
      temporaryRoot,
      `${FIXTURE_EXTENSION_NAME}.control`,
    );
    const fixtureSqlV10File = join(
      temporaryRoot,
      `${FIXTURE_EXTENSION_NAME}--1.0.sql`,
    );
    const fixtureSqlV11File = join(
      temporaryRoot,
      `${FIXTURE_EXTENSION_NAME}--1.1.sql`,
    );
    await Promise.all([
      writeExecutable(
        sourcePsql,
        psqlWrapperLines(SOURCE_CONTAINER_ID, password),
      ),
      writeExecutable(
        targetPsql,
        psqlWrapperLines(TARGET_CONTAINER_ID, RESTORE_OPERATOR_PASSWORD),
      ),
      writeExecutable(
        legacyPgDump,
        pgDumpWrapperLines({
          containerId: SOURCE_CONTAINER_ID,
          password,
          noPrivileges: true,
          injectLateGrant: false,
        }),
      ),
      writeExecutable(
        snapshotPgDump,
        pgDumpWrapperLines({
          containerId: SOURCE_CONTAINER_ID,
          password,
          noPrivileges: false,
          injectLateGrant: true,
        }),
      ),
      writeExecutable(
        sourcePgRestore,
        pgRestoreListWrapperLines(SOURCE_CONTAINER_ID),
      ),
      writeExecutable(fakeAge, fakeAgeWrapperLines()),
      writeFile(
        pgpassFile,
        `127.0.0.1:5432:postgres:postgres:${password}\n`,
        { flag: "wx", mode: 0o600 },
      ),
      writeFile(caCertificate, "synthetic-ci-ca-certificate\n", {
        flag: "wx",
        mode: 0o644,
      }),
      writeFile(recipientFile, "synthetic-ci-recipient\n", {
        flag: "wx",
        mode: 0o600,
      }),
      writeFile(fixtureControlFile, FIXTURE_EXTENSION_CONTROL, {
        flag: "wx",
        mode: 0o644,
      }),
      writeFile(fixtureSqlV10File, FIXTURE_EXTENSION_SQL, {
        flag: "wx",
        mode: 0o644,
      }),
      writeFile(fixtureSqlV11File, FIXTURE_EXTENSION_SQL, {
        flag: "wx",
        mode: 0o644,
      }),
    ]);

    const fixtureContainerFiles = [
      `${FIXTURE_EXTENSION_DIRECTORY}/${FIXTURE_EXTENSION_NAME}.control`,
      `${FIXTURE_EXTENSION_DIRECTORY}/${FIXTURE_EXTENSION_NAME}--1.0.sql`,
      `${FIXTURE_EXTENSION_DIRECTORY}/${FIXTURE_EXTENSION_NAME}--1.1.sql`,
    ];
    const fixtureLocalFiles = [
      fixtureControlFile,
      fixtureSqlV10File,
      fixtureSqlV11File,
    ];
    await Promise.all(
      [SOURCE_CONTAINER_ID, TARGET_CONTAINER_ID].flatMap((containerId) =>
        fixtureLocalFiles.map((file, index) =>
          runCommand("docker", [
            "cp",
            file,
            `${containerId}:${fixtureContainerFiles[index]}`,
          ]),
        ),
      ),
    );
    await Promise.all(
      [SOURCE_CONTAINER_ID, TARGET_CONTAINER_ID].map((containerId) =>
        runCommand("docker", [
          "exec",
          "--user",
          "0",
          containerId,
          "chmod",
          "0644",
          "--",
          ...fixtureContainerFiles,
        ]),
      ),
    );
    context.after(async () => {
      await Promise.all(
        [SOURCE_CONTAINER_ID, TARGET_CONTAINER_ID].map((containerId) =>
          runCommand("docker", [
            "exec",
            "--user",
            "0",
            containerId,
            "rm",
            "-f",
            "--",
            ...fixtureContainerFiles,
          ]).catch(() => {}),
        ),
      );
    });

    const restoreEnvironment = setEnvironment({
      FANMIND_BACKUP_PGPASSFILE: pgpassFile,
      FANMIND_BACKUP_DB_CA_CERT_PATH: caCertificate,
      FANMIND_BACKUP_DB_HOST: "127.0.0.1",
      FANMIND_BACKUP_DB_PORT: "5432",
      FANMIND_BACKUP_DB_USER: "postgres",
      FANMIND_BACKUP_DB_NAME: "postgres",
      FANMIND_PSQL_BIN: sourcePsql,
      FANMIND_PG_DUMP_BIN: legacyPgDump,
      FANMIND_PG_RESTORE_BIN: sourcePgRestore,
      FANMIND_AGE_BIN: fakeAge,
      FANMIND_BACKUP_PUBLIC_KEY_FILE: recipientFile,
      FANMIND_PG17_PASSWORD: password,
      FANMIND_PG17_FORBID_AGE: "true",
    });
    context.after(restoreEnvironment);

    await Promise.all([
      dockerPsql(
        SOURCE_CONTAINER_ID,
        password,
        ROLE_AND_CONTAINER_BASELINE_SQL + SOURCE_AUTHORIZATION_SQL,
      ),
      dockerPsql(
        TARGET_CONTAINER_ID,
        password,
        ROLE_AND_CONTAINER_BASELINE_SQL + TARGET_BOOTSTRAP_SQL,
      ),
    ]);

    const [sourceCollationProfileText, targetCollationProfileText] =
      await Promise.all([
        dockerPsqlScalar(
          SOURCE_CONTAINER_ID,
          password,
          DATABASE_COLLATION_PROFILE_SQL,
        ),
        dockerPsqlScalar(
          TARGET_CONTAINER_ID,
          password,
          DATABASE_COLLATION_PROFILE_SQL,
        ),
      ]);
    const sourceCollationProfile = JSON.parse(sourceCollationProfileText);
    const targetCollationProfile = JSON.parse(targetCollationProfileText);
    assert.deepEqual(targetCollationProfile, sourceCollationProfile);
    assert.equal(sourceCollationProfile.provider, "i");
    assert.equal(sourceCollationProfile.stored_matches_actual, true);
    assert.equal(
      sourceCollationProfile.stored_collversion,
      sourceCollationProfile.actual_collversion,
    );
    assert.equal(
      await dockerPsqlScalar(
        SOURCE_CONTAINER_ID,
        password,
        `select count(*) from pg_catalog.pg_roles where rolname = '${RESTORE_OPERATOR_ROLE}';`,
      ),
      "0",
    );
    assert.deepEqual(
      JSON.parse(
        await dockerPsqlScalar(
          TARGET_CONTAINER_ID,
          password,
          `select pg_catalog.jsonb_build_array(rolcanlogin, rolsuper)::text
             from pg_catalog.pg_roles
            where rolname = '${RESTORE_OPERATOR_ROLE}';`,
        ),
      ),
      [true, true],
    );

    const [sourceFixtureInventory, targetFixtureInventory] =
      await Promise.all([
        fixtureExtensionInventory(SOURCE_CONTAINER_ID, password),
        fixtureExtensionInventory(TARGET_CONTAINER_ID, password),
      ]);
    assert.deepEqual(targetFixtureInventory, sourceFixtureInventory);
    assert.deepEqual(sourceFixtureInventory.extension, [
      FIXTURE_EXTENSION_NAME,
      "1.1",
      true,
      "extensions",
      "ci_owner",
    ]);
    assert.ok(
      sourceFixtureInventory.members.length > 0,
      "the fixture exposes a non-empty dependency-closure inventory",
    );
    const fixtureMemberOwners = new Set(
      sourceFixtureInventory.members
        .map((member) => member[5])
        .filter((ownerName) => ownerName !== null),
    );
    assert.ok(fixtureMemberOwners.size > 0);
    assert.equal(
      fixtureMemberOwners.has(RESTORE_OPERATOR_ROLE),
      false,
      "the restore bootstrap never owns source extension members",
    );
    const sourceFixtureFunctionOwner = await dockerPsqlScalar(
      SOURCE_CONTAINER_ID,
      password,
      FIXTURE_FUNCTION_OWNER_SQL,
    );
    assert.match(sourceFixtureFunctionOwner, /^(?:ci_owner|postgres)$/u);
    assert.deepEqual(
      {
        table_count: sourceFixtureInventory.table_count,
        sequence_count: sourceFixtureInventory.sequence_count,
        index_count: sourceFixtureInventory.index_count,
        function_count: sourceFixtureInventory.function_count,
      },
      {
        table_count: 1,
        sequence_count: 1,
        index_count: 2,
        function_count: 1,
      },
    );
    assert.ok(
      sourceFixtureInventory.closure_member_count >
        sourceFixtureInventory.direct_member_count,
      "the fixture has internally derived objects beyond direct extension members",
    );
    assert.ok(sourceFixtureInventory.derived_member_count > 0);

    const emptyTargetBeforeLegacy = await dockerPsqlScalar(
      TARGET_CONTAINER_ID,
      password,
      TARGET_BASELINE_FINGERPRINT_SQL,
    );
    const parsedEmptyTarget = JSON.parse(emptyTargetBeforeLegacy);
    assert.equal(parsedEmptyTarget.application_schema_count, 0);
    assert.equal(parsedEmptyTarget.application_relation_count, 0);
    assert.equal(parsedEmptyTarget.application_function_count, 0);
    assert.equal(parsedEmptyTarget.default_acl_count, 0);
    const emptyTargetSql = await productionEmptyTargetSql();
    assert.equal(
      await dockerPsqlScalar(
        TARGET_CONTAINER_ID,
        password,
        emptyTargetSql,
        { readOnly: true },
      ),
      "0",
      "the production empty-target query accepts extension dependency closure",
    );

    await dockerPsql(
      TARGET_CONTAINER_ID,
      password,
      String.raw`
create table extensions.fanmind_ci_unexpected (id bigint not null);
create index fanmind_ci_unexpected_idx
  on extensions.fanmind_ci_unexpected (id);
`,
    );
    assert.notEqual(
      await dockerPsqlScalar(
        TARGET_CONTAINER_ID,
        password,
        emptyTargetSql,
        { readOnly: true },
      ),
      "0",
      "the production empty-target query rejects post-install objects",
    );
    await dockerPsql(
      TARGET_CONTAINER_ID,
      password,
      "drop table extensions.fanmind_ci_unexpected;",
    );
    assert.equal(
      await dockerPsqlScalar(
        TARGET_CONTAINER_ID,
        password,
        emptyTargetSql,
        { readOnly: true },
      ),
      "0",
      "removing the out-of-contract objects restores the empty baseline",
    );

    await assert.rejects(
      createDatabase(legacyDirectory),
      (error) => error?.message === "database_authorization_toc_missing",
    );
    const legacyFiles = await readdir(legacyDirectory);
    const legacyDumps = legacyFiles.filter((file) => file.endsWith(".dump"));
    assert.equal(legacyDumps.length, 1);
    assert.equal(legacyFiles.some((file) => file.endsWith(".age")), false);
    const legacyTocResult = await runCommand(sourcePgRestore, [
      "--list",
      join(legacyDirectory, legacyDumps[0]),
    ]);
    const legacyAuthorizationToc = analyzeAuthorizationToc(
      legacyTocResult.stdout,
    );
    assert.equal(legacyAuthorizationToc.aclEntryCount, 0);
    assert.equal(legacyAuthorizationToc.defaultAclEntryCount, 0);
    assert.equal(
      await dockerPsqlScalar(
        TARGET_CONTAINER_ID,
        password,
        TARGET_BASELINE_FINGERPRINT_SQL,
      ),
      emptyTargetBeforeLegacy,
      "the -x archive is rejected before the first target write",
    );

    process.env.FANMIND_PG17_FORBID_AGE = "false";
    process.env.FANMIND_PG_DUMP_BIN = snapshotPgDump;
    const result = await createDatabase(goodDirectory);
    assert.equal(result.manifest.privileges_archived, true);
    assert.equal(result.manifest.ownership_archived, true);
    assert.equal(result.manifest.format_version, 2);
    const expectedContract = validateAuthorizationContract(
      result.manifest.authorization_contract,
    );
    assert.match(expectedContract.extensionFingerprintSha256, /^[0-9a-f]{64}$/u);
    assert.ok(expectedContract.extensionRecordCount > 0);
    assert.deepEqual(
      expectedContract.requiredExtensions.find(
        (extension) => extension.name === FIXTURE_EXTENSION_NAME,
      ),
      {
        name: FIXTURE_EXTENSION_NAME,
        version: "1.1",
        schema: "extensions",
        schemaOwner: "postgres",
        schemaDefinitionArchived: true,
        owner: "ci_owner",
        relocatable: true,
      },
    );
    assert.equal(expectedContract.requiredRoles.includes("ci_late"), false);
    assert.equal(
      expectedContract.requiredRoles.includes(RESTORE_OPERATOR_ROLE),
      false,
    );

    const currentSourceContract = await captureContract(
      sourcePsql,
      pgpassFile,
    );
    assert.notEqual(
      currentSourceContract.fingerprintSha256,
      expectedContract.fingerprintSha256,
      "the exported snapshot excludes the grant committed after export",
    );
    assert.notEqual(
      currentSourceContract.roleFingerprintSha256,
      expectedContract.roleFingerprintSha256,
    );
    assert.equal(
      currentSourceContract.databaseContainerFingerprintSha256,
      expectedContract.databaseContainerFingerprintSha256,
    );
    assert.equal(
      currentSourceContract.extensionFingerprintSha256,
      expectedContract.extensionFingerprintSha256,
      "the late ACL write does not change the extension inventory",
    );
    assert.equal(
      currentSourceContract.extensionRecordCount,
      expectedContract.extensionRecordCount,
    );
    assert.equal(currentSourceContract.requiredRoles.includes("ci_late"), true);

    const archiveTocResult = await runCommand(sourcePgRestore, [
      "--list",
      result.path,
    ]);
    const archiveAuthorizationToc = analyzeAuthorizationToc(
      archiveTocResult.stdout,
    );
    const fixtureExtensionTocEntries = archiveTocResult.stdout
      .split("\n")
      .filter((line) =>
        new RegExp(
          `^[1-9][0-9]*; 3079 [1-9][0-9]* EXTENSION - ${FIXTURE_EXTENSION_NAME}(?: |$)`,
          "u",
        ).test(line),
      );
    assert.equal(fixtureExtensionTocEntries.length, 1);
    assert.deepEqual(archiveAuthorizationToc, {
      aclEntryCount:
        result.manifest.authorization_contract.archive_acl_toc_entry_count,
      defaultAclEntryCount:
        result.manifest.authorization_contract
          .archive_default_acl_toc_entry_count,
      sha256: result.manifest.authorization_contract.archive_acl_toc_sha256,
    });

    const restoreToc = filterExtensionsSchemaToc(archiveTocResult.stdout);
    assert.equal(
      restoreToc.split("\n").includes(fixtureExtensionTocEntries[0]),
      true,
      "the dependency-closure fixture entry stays active for restore",
    );
    assert.deepEqual(
      analyzeAuthorizationToc(restoreToc),
      archiveAuthorizationToc,
      "all ACL and DEFAULT ACL entries stay active",
    );
    const restoreTocPath = join(temporaryRoot, "restore.toc");
    const receiptPath = join(temporaryRoot, "full-backup-receipt.json");
    await Promise.all([
      writeFile(restoreTocPath, restoreToc, { flag: "wx", mode: 0o600 }),
      writeFile(
        receiptPath,
        `${JSON.stringify(authorizationReceipt(result))}\n`,
        { flag: "wx", mode: 0o600 },
      ),
    ]);

    const driftFixtureFunctionOwner = sourceFixtureFunctionOwner === "postgres"
      ? "ci_owner"
      : "postgres";
    await dockerPsql(
      TARGET_CONTAINER_ID,
      password,
      alterFixtureFunctionOwnerSql(driftFixtureFunctionOwner),
    );
    await assertAuthorizationPreflightRejectsWithoutWrite({
      containerId: TARGET_CONTAINER_ID,
      password,
      receiptPath,
      targetPsql,
      pgpassFile,
    });
    await dockerPsql(
      TARGET_CONTAINER_ID,
      password,
      alterFixtureFunctionOwnerSql(sourceFixtureFunctionOwner),
    );

    await dockerPsql(
      TARGET_CONTAINER_ID,
      password,
      "alter extension fanmind_ci_fixture set schema public;",
    );
    await assertAuthorizationPreflightRejectsWithoutWrite({
      containerId: TARGET_CONTAINER_ID,
      password,
      receiptPath,
      targetPsql,
      pgpassFile,
    });
    await dockerPsql(
      TARGET_CONTAINER_ID,
      password,
      "alter extension fanmind_ci_fixture set schema extensions;",
    );

    await dockerPsql(
      TARGET_CONTAINER_ID,
      password,
      fixtureExtensionCreateSql("postgres", "1.1"),
    );
    await assertAuthorizationPreflightRejectsWithoutWrite({
      containerId: TARGET_CONTAINER_ID,
      password,
      receiptPath,
      targetPsql,
      pgpassFile,
    });
    await dockerPsql(
      TARGET_CONTAINER_ID,
      password,
      fixtureExtensionCreateSql("ci_owner", "1.1"),
    );

    await dockerPsql(
      TARGET_CONTAINER_ID,
      password,
      "drop extension fanmind_ci_fixture;",
    );
    await assertAuthorizationPreflightRejectsWithoutWrite({
      containerId: TARGET_CONTAINER_ID,
      password,
      receiptPath,
      targetPsql,
      pgpassFile,
    });
    await dockerPsql(
      TARGET_CONTAINER_ID,
      password,
      fixtureExtensionCreateSql("ci_owner", "1.1"),
    );

    await dockerPsql(
      TARGET_CONTAINER_ID,
      password,
      fixtureExtensionCreateSql("ci_owner", "1.0"),
    );
    await assertAuthorizationPreflightRejectsWithoutWrite({
      containerId: TARGET_CONTAINER_ID,
      password,
      receiptPath,
      targetPsql,
      pgpassFile,
    });
    await dockerPsql(
      TARGET_CONTAINER_ID,
      password,
      fixtureExtensionCreateSql("ci_owner", "1.1"),
    );

    assert.deepEqual(
      await fixtureExtensionInventory(TARGET_CONTAINER_ID, password),
      sourceFixtureInventory,
      "extension drift fixtures return to the exact source inventory",
    );
    assert.equal(
      await dockerPsqlScalar(
        TARGET_CONTAINER_ID,
        password,
        TARGET_BASELINE_FINGERPRINT_SQL,
      ),
      emptyTargetBeforeLegacy,
      "extension drift fixtures leave the disposable target empty",
    );

    const rolePreflight = await assertDatabaseAuthorizationRoles({
      receiptPath,
      psqlBin: targetPsql,
      host: "127.0.0.1",
      port: "5432",
      username: RESTORE_OPERATOR_ROLE,
      database: "postgres",
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        PGPASSFILE: pgpassFile,
      },
    });
    assert.deepEqual(rolePreflight, {
      requiredRoleCount: expectedContract.requiredRoles.length,
      verified: true,
    });
    assert.equal(
      await dockerPsqlScalar(
        TARGET_CONTAINER_ID,
        password,
        TARGET_BASELINE_FINGERPRINT_SQL,
      ),
      emptyTargetBeforeLegacy,
      "role preflight and TOC filtering are read-only",
    );

    const containerDump = "/tmp/fanmind-pg17-roundtrip.dump";
    const containerToc = "/tmp/fanmind-pg17-roundtrip.toc";
    context.after(async () => {
      await runCommand("docker", [
        "exec",
        "--user",
        "0",
        TARGET_CONTAINER_ID,
        "rm",
        "-f",
        "--",
        containerDump,
        containerToc,
      ]).catch(() => {});
    });
    await Promise.all([
      runCommand("docker", [
        "cp",
        result.path,
        `${TARGET_CONTAINER_ID}:${containerDump}`,
      ]),
      runCommand("docker", [
        "cp",
        restoreTocPath,
        `${TARGET_CONTAINER_ID}:${containerToc}`,
      ]),
    ]);
    await runCommand("docker", [
      "exec",
      "--user",
      "0",
      "-e",
      `PGPASSWORD=${RESTORE_OPERATOR_PASSWORD}`,
      TARGET_CONTAINER_ID,
      `${POSTGRES_BIN}/pg_restore`,
      "--exit-on-error",
      "--single-transaction",
      "--use-list",
      containerToc,
      "--no-password",
      "--host",
      "127.0.0.1",
      "--port",
      "5432",
      "--username",
      RESTORE_OPERATOR_ROLE,
      "--dbname",
      "postgres",
      containerDump,
    ]);

    // The public preflight recomputes the target role graph from the receipt
    // and rejects unless its role fingerprint exactly matches the source.
    const targetContract = await snapshotTargetDatabaseAuthorization({
      receiptPath,
      psqlBin: targetPsql,
      host: "127.0.0.1",
      port: "5432",
      username: RESTORE_OPERATOR_ROLE,
      database: "postgres",
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        PGPASSFILE: pgpassFile,
      },
    });
    assert.equal(
      targetContract.fingerprintSha256,
      expectedContract.fingerprintSha256,
    );
    assert.equal(
      targetContract.databaseContainerFingerprintSha256,
      expectedContract.databaseContainerFingerprintSha256,
    );
    assert.equal(
      targetContract.databaseContainerRecordCount,
      expectedContract.databaseContainerRecordCount,
    );
    assert.equal(
      targetContract.extensionFingerprintSha256,
      expectedContract.extensionFingerprintSha256,
    );
    assert.equal(
      targetContract.extensionRecordCount,
      expectedContract.extensionRecordCount,
    );
    assert.equal(targetContract.recordCount, expectedContract.recordCount);
    assert.equal(
      targetContract.grantTupleCount,
      expectedContract.grantTupleCount,
    );
    assert.equal(
      targetContract.coreTableAppGrantTupleCount,
      expectedContract.coreTableAppGrantTupleCount,
    );
    assert.equal(
      targetContract.restrictedSecurityDefinerFunctionCount,
      expectedContract.restrictedSecurityDefinerFunctionCount,
    );
    assert.equal(
      targetContract.requiredRoles.includes(RESTORE_OPERATOR_ROLE),
      true,
      "a fresh source-style capture sees the isolated target operator",
    );
    assert.deepEqual(
      await fixtureExtensionInventory(TARGET_CONTAINER_ID, password),
      sourceFixtureInventory,
      "extension metadata, member owners and dependency closure survive restore",
    );

    const [sourceExplicitAcl, targetExplicitAcl] = await Promise.all([
      dockerPsqlScalar(
        SOURCE_CONTAINER_ID,
        password,
        EXPLICIT_DEFAULT_ACL_SQL,
      ),
      dockerPsqlScalar(
        TARGET_CONTAINER_ID,
        password,
        EXPLICIT_DEFAULT_ACL_SQL,
      ),
    ]);
    const sourceExplicitAclState = JSON.parse(sourceExplicitAcl);
    const targetExplicitAclState = JSON.parse(targetExplicitAcl);
    assert.equal(sourceExplicitAclState.raw_acl_is_explicit, true);
    assert.equal(
      sourceExplicitAclState.semantically_default,
      false,
      "the live source contains the deliberately injected post-snapshot grant",
    );
    assert.match(
      sourceExplicitAclState.raw_acl,
      /ci_late=r\/ci_owner/u,
      "the live source exposes the post-snapshot grant",
    );
    assert.equal(
      targetExplicitAclState.semantically_default,
      true,
      `target explicit-default ACL differs: ${JSON.stringify(
        targetExplicitAclState,
      )}`,
    );
    assert.doesNotMatch(
      targetExplicitAclState.raw_acl ?? "",
      /ci_late/u,
      "the frozen snapshot excludes the later source grant",
    );

    const targetColumnAcl = JSON.parse(
      await dockerPsqlScalar(TARGET_CONTAINER_ID, password, COLUMN_ACL_SQL),
    );
    assert.deepEqual(targetColumnAcl, [
      ["editable", "ci_auditor", "ci_owner", "UPDATE", false],
      ["visible", "ci_auditor", "ci_owner", "SELECT", false],
    ]);
    const targetDefaultAcl = JSON.parse(
      await dockerPsqlScalar(TARGET_CONTAINER_ID, password, DEFAULT_ACL_SQL),
    );
    assert.deepEqual(targetDefaultAcl, [
      [
        "ci_owner",
        "app_acl",
        "r",
        "ci_auditor",
        "ci_owner",
        "SELECT",
        false,
      ],
    ]);

    assert.equal(
      await dockerPsqlScalar(
        TARGET_CONTAINER_ID,
        password,
        String.raw`
select count(*)
from pg_catalog.pg_class as relation
join pg_catalog.pg_namespace as namespace
  on namespace.oid = relation.relnamespace
where namespace.nspname = 'public'
  and relation.relname in (
    'contacts',
    'followups',
    'memories',
    'workspace_members',
    'workspaces'
  )
  and relation.relrowsecurity;
`,
      ),
      String(CORE_TABLES.length),
    );
    assert.equal(
      await dockerPsqlScalar(
        TARGET_CONTAINER_ID,
        password,
        String.raw`
select owner_role.rolname
from pg_catalog.pg_class as relation
join pg_catalog.pg_namespace as namespace
  on namespace.oid = relation.relnamespace
join pg_catalog.pg_roles as owner_role on owner_role.oid = relation.relowner
where namespace.nspname = 'app_acl'
  and relation.relname = 'explicit_default_acl';
`,
      ),
      "ci_owner",
    );

    const checksum = (await readFile(result.checksum_path, "utf8")).trim();
    assert.match(checksum, new RegExp(`^${result.sha256}\\s+`, "u"));

    // The complete legacy restore above remains the immutable compatibility proof.
    // Exercise the already approved Production hardening only in this CI source.
    const beforeHardening = await captureContract(sourcePsql, pgpassFile);
    await dockerPsql(SOURCE_CONTAINER_ID, password, String.raw`
alter function public.trim_conversation_messages_to_latest_50()
  set search_path = pg_catalog, pg_temp;
revoke execute on function public.trim_conversation_messages_to_latest_50()
  from public, anon, authenticated;
grant execute on function public.trim_conversation_messages_to_latest_50()
  to service_role;
`);
    const hardenedContract = await captureContract(sourcePsql, pgpassFile);
    assert.notEqual(hardenedContract.fingerprintSha256, beforeHardening.fingerprintSha256);
    assert.equal(hardenedContract.restrictedSecurityDefinerFunctionCount, 12);
    assert.equal(hardenedContract.coreTableAppGrantTupleCount, 120);
    assert.equal(validateAuthorizationContract(result.manifest.authorization_contract).fingerprintSha256,
      expectedContract.fingerprintSha256, "the old backup contract is not rewritten");

    const hardenedPgDump = join(toolsDirectory, "pg-dump-hardened");
    await writeExecutable(hardenedPgDump, pgDumpWrapperLines({
      containerId: SOURCE_CONTAINER_ID, password, noPrivileges: false, injectLateGrant: false,
    }));
    const hardenedDirectory = join(temporaryRoot, "hardened-backup");
    await mkdir(hardenedDirectory, { mode: 0o700 });
    process.env.FANMIND_PG_DUMP_BIN = hardenedPgDump;
    const hardenedBackup = await createDatabase(hardenedDirectory);
    assert.equal(hardenedBackup.manifest.privileges_archived, true);
    assert.equal(hardenedBackup.manifest.ownership_archived, true);
    assert.deepEqual(validateAuthorizationContract(hardenedBackup.manifest.authorization_contract),
      hardenedContract, "real pg_dump and held snapshot retain the hardened ACL fingerprint");

    const trigger = "public.trim_conversation_messages_to_latest_50()";
    for (const [bad, repair] of [
      [`grant execute on function ${trigger} to anon;`, `revoke execute on function ${trigger} from anon;`],
      [`alter function ${trigger} set search_path = public;`, `alter function ${trigger} set search_path = pg_catalog, pg_temp;`],
      [`revoke execute on function ${trigger} from service_role;`, `grant execute on function ${trigger} to service_role;`],
    ]) {
      await dockerPsql(SOURCE_CONTAINER_ID, password, bad);
      try {
        await assert.rejects(captureContract(sourcePsql, pgpassFile), /authorization_security_definer_boundary_invalid/u);
      } finally {
        await dockerPsql(SOURCE_CONTAINER_ID, password, repair);
      }
      assert.deepEqual(await captureContract(sourcePsql, pgpassFile), hardenedContract);
    }

    await dockerPsql(SOURCE_CONTAINER_ID, password, String.raw`
create table public.chat_character_fans (id uuid);
create table public.chat_character_messages (id uuid);

create function public.admin_crm_read_allowed(p_workspace_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public, pg_temp set row_security = off
as 'select false';
revoke all on function public.admin_crm_read_allowed(uuid) from public, anon;
grant execute on function public.admin_crm_read_allowed(uuid) to authenticated, service_role;

create function public.current_admin_crm_access_state()
returns table(access_state text) language sql stable security definer
set search_path = pg_catalog, public, pg_temp set row_security = off
as 'select ''inactive''::text';
revoke all on function public.current_admin_crm_access_state() from public, anon;
grant execute on function public.current_admin_crm_access_state() to authenticated, service_role;

create function public.admin_set_registered_user_crm_access(
  p_target_user_id uuid, p_admin_user_id uuid, p_admin_email text,
  p_mode text, p_expires_at timestamptz default null
) returns boolean language sql security definer
set search_path = pg_catalog, public, pg_temp
as 'select false';
revoke all on function public.admin_set_registered_user_crm_access(uuid,uuid,text,text,timestamptz)
  from public, anon, authenticated;
grant execute on function public.admin_set_registered_user_crm_access(uuid,uuid,text,text,timestamptz)
  to service_role;

create function public.create_chat_admin_fan_conversation()
returns trigger language plpgsql security definer set search_path=''
as 'begin return new; end';
revoke all on function public.create_chat_admin_fan_conversation()
  from public, anon, authenticated, service_role;

create function public.create_chat_admin_fan(
  target_workspace_id uuid, target_character_id uuid,
  target_creation_id uuid, fan_data jsonb
) returns setof public.chat_character_fans language sql security definer
set search_path='' as 'select null::public.chat_character_fans where false';
revoke all on function public.create_chat_admin_fan(uuid,uuid,uuid,jsonb)
  from public, anon, service_role;
grant execute on function public.create_chat_admin_fan(uuid,uuid,uuid,jsonb)
  to authenticated;

create function public.persist_chat_admin_generation(
  target_workspace_id uuid, target_character_id uuid, target_fan_id uuid,
  target_conversation_id uuid, target_character_revision integer,
  target_fan_revision integer, target_generation_id uuid,
  expected_history_ids uuid[], inbound_content text, suggested_contents text[]
) returns text[] language sql security definer set search_path=''
as 'select array[]::text[]';
revoke all on function public.persist_chat_admin_generation(uuid,uuid,uuid,uuid,integer,integer,uuid,uuid[],text,text[])
  from public, anon, service_role;
grant execute on function public.persist_chat_admin_generation(uuid,uuid,uuid,uuid,integer,integer,uuid,uuid[],text,text[])
  to authenticated;

create function public.persist_chat_admin_confirmed_reply(
  target_workspace_id uuid, target_character_id uuid, target_fan_id uuid,
  target_conversation_id uuid, target_character_revision integer,
  target_fan_revision integer, target_confirmation_id uuid, reply_content text
) returns setof public.chat_character_messages language sql security definer
set search_path='' as 'select null::public.chat_character_messages where false';
revoke all on function public.persist_chat_admin_confirmed_reply(uuid,uuid,uuid,uuid,integer,integer,uuid,text)
  from public, anon, service_role;
grant execute on function public.persist_chat_admin_confirmed_reply(uuid,uuid,uuid,uuid,integer,integer,uuid,text)
  to authenticated;
`);
    context.diagnostic("Legacy restore and recovery checks completed; starting current 20/13 proof.");
    const currentContract = await captureContract(sourcePsql, pgpassFile);
    assert.equal(currentContract.restrictedSecurityDefinerFunctionCount, 13);

    // New 20/13 backups must pass a real dump/restore into a NEW empty CI database.
    // The previous legacy target remains intact and is never silently reused.
    const currentDirectory = join(temporaryRoot, "current-backup");
    await mkdir(currentDirectory, { mode: 0o700 });
    const currentBackup = await createDatabase(currentDirectory);
    assert.deepEqual(validateAuthorizationContract(currentBackup.manifest.authorization_contract), currentContract);
    const currentReceiptPath = join(temporaryRoot, "current-full-receipt.json");
    await writeFile(currentReceiptPath, `${JSON.stringify(authorizationReceipt(currentBackup))}\n`, {flag:"wx",mode:0o600});
    const currentDatabase = "fanmind_current_restore";
    await dockerPsql(TARGET_CONTAINER_ID,password,`create database ${currentDatabase} template template0;`);
    const baseline = "begin;\n" + ROLE_AND_CONTAINER_BASELINE_SQL.slice(ROLE_AND_CONTAINER_BASELINE_SQL.indexOf("revoke all privileges on database postgres"));
    await dockerPsql(TARGET_CONTAINER_ID,password,baseline.replaceAll("database postgres",`database ${currentDatabase}`),currentDatabase);
    assert.equal(await dockerPsqlScalar(TARGET_CONTAINER_ID,password,emptyTargetSql,{readOnly:true,database:currentDatabase}),"0");
    const currentOptions={receiptPath:currentReceiptPath,psqlBin:targetPsql,host:"127.0.0.1",port:"5432",username:RESTORE_OPERATOR_ROLE,database:currentDatabase,env:{PATH:process.env.PATH??"/usr/bin:/bin",PGPASSFILE:pgpassFile}};
    await assertDatabaseAuthorizationRoles(currentOptions);
    const currentToc = await runCommand(sourcePgRestore,["--list",currentBackup.path]);
    const currentTocPath=join(temporaryRoot,"current-restore.toc");
    await writeFile(currentTocPath,filterExtensionsSchemaToc(currentToc.stdout),{flag:"wx",mode:0o600});
    const currentContainerDump="/tmp/fanmind-current-contract.dump",currentContainerToc="/tmp/fanmind-current-contract.toc";
    context.after(async()=>{await runCommand("docker",["exec","--user","0",TARGET_CONTAINER_ID,"rm","-f","--",currentContainerDump,currentContainerToc]).catch(()=>{});});
    await runCommand("docker",["cp",currentBackup.path,`${TARGET_CONTAINER_ID}:${currentContainerDump}`]);
    await runCommand("docker",["cp",currentTocPath,`${TARGET_CONTAINER_ID}:${currentContainerToc}`]);
    await runCommand("docker",["exec","--user","0","-e",`PGPASSWORD=${RESTORE_OPERATOR_PASSWORD}`,TARGET_CONTAINER_ID,`${POSTGRES_BIN}/pg_restore`,"--exit-on-error","--single-transaction","--use-list",currentContainerToc,"--no-password","--host","127.0.0.1","--port","5432","--username",RESTORE_OPERATOR_ROLE,"--dbname",currentDatabase,currentContainerDump]);

    // The real worker claim RPC has a claimed phase; it must block install.
    await dockerPsql(TARGET_CONTAINER_ID,password,"create table public.admin_operation_jobs(job_type text,status text); insert into public.admin_operation_jobs values ('backup_database','claimed');",currentDatabase);
    assert.equal(await dockerPsqlScalar(TARGET_CONTAINER_ID,password,BACKUP_ACTIVE_JOBS_SQL,{readOnly:true,database:currentDatabase}),"1");
    await dockerPsql(TARGET_CONTAINER_ID,password,"update public.admin_operation_jobs set status='succeeded';",currentDatabase);
    assert.equal(await dockerPsqlScalar(TARGET_CONTAINER_ID,password,BACKUP_ACTIVE_JOBS_SQL,{readOnly:true,database:currentDatabase}),"0");
    await dockerPsql(TARGET_CONTAINER_ID,password,"drop table public.admin_operation_jobs;",currentDatabase);
    const restoredCurrent=await snapshotTargetDatabaseAuthorization(currentOptions);
    assert.equal(restoredCurrent.restrictedSecurityDefinerFunctionCount,13);
    assert.equal(restoredCurrent.fingerprintSha256,currentContract.fingerprintSha256);
    await dockerPsql(TARGET_CONTAINER_ID,password,"revoke execute on function public.admin_crm_read_allowed(uuid) from service_role;",currentDatabase);
    await assert.rejects(snapshotTargetDatabaseAuthorization(currentOptions),/authorization_security_definer_boundary_invalid/u);
    await dockerPsql(TARGET_CONTAINER_ID,password,"grant execute on function public.admin_crm_read_allowed(uuid) to service_role;",currentDatabase);
    assert.equal((await snapshotTargetDatabaseAuthorization(currentOptions)).fingerprintSha256,currentContract.fingerprintSha256);

    context.diagnostic("Current 20/13 dump/restore, claimed queue and target ACL drift proof completed.");
    for (const [bad, repair] of [
      [
        "alter function public.admin_crm_read_allowed(uuid) set search_path = public;",
        "alter function public.admin_crm_read_allowed(uuid) set search_path = pg_catalog, public, pg_temp;",
      ],
      [
        "grant execute on function public.create_chat_admin_fan(uuid,uuid,uuid,jsonb) to service_role;",
        "revoke execute on function public.create_chat_admin_fan(uuid,uuid,uuid,jsonb) from service_role;",
      ],
      [
        "grant execute on function public.admin_set_registered_user_crm_access(uuid,uuid,text,text,timestamptz) to anon;",
        "revoke execute on function public.admin_set_registered_user_crm_access(uuid,uuid,text,text,timestamptz) from anon;",
      ],
      [
        "grant execute on function public.create_chat_admin_fan(uuid,uuid,uuid,jsonb) to authenticated with grant option;",
        "revoke grant option for execute on function public.create_chat_admin_fan(uuid,uuid,uuid,jsonb) from authenticated;",
      ],
      [
        "create function public.unapproved_security_definer() returns integer language sql security definer as 'select 1';",
        "drop function public.unapproved_security_definer();",
      ],
    ]) {
      await dockerPsql(SOURCE_CONTAINER_ID, password, bad);
      try {
        await assert.rejects(
          captureContract(sourcePsql, pgpassFile),
          /authorization_security_definer_boundary_invalid/u,
        );
      } finally {
        await dockerPsql(SOURCE_CONTAINER_ID, password, repair);
      }
      assert.deepEqual(await captureContract(sourcePsql, pgpassFile), currentContract);
    }

    // Account workspace provisioning: the exact migration file is accepted with
    // LF and CRLF bodies; every drift of the pair is rejected.
    const workspaceMigration = await readFile(new URL("../supabase/migrations/20261228220000_account_workspace_provisioning.sql", import.meta.url), "utf8");
    const ensureSignature = "public.ensure_current_user_account_workspace(text)";
    const prepareSignature = "public.prepare_account_workspace_for_admin_crm(uuid)";
    const dropWorkspacePair = `drop function if exists ${ensureSignature}; drop function if exists ${prepareSignature};`;
    for (const source of [workspaceMigration, workspaceMigration.replaceAll("\n", "\r\n")]) {
      for (const drift of [
        null,
        `grant execute on function ${ensureSignature} to anon;`,
        `grant execute on function ${ensureSignature} to service_role;`,
        `grant execute on function ${prepareSignature} to authenticated;`,
        `grant execute on function ${prepareSignature} to public;`,
        `revoke execute on function ${prepareSignature} from service_role;`,
        `alter function ${ensureSignature} security invoker;`,
        `alter function ${prepareSignature} set search_path = public;`,
        `alter function ${ensureSignature} owner to service_role;`,
        `create or replace function ${prepareSignature.replace("(uuid)", "(p_target_user_id uuid)")} returns boolean language plpgsql security definer set search_path = '' as 'begin return true; end';`,
        "create function public.ensure_current_user_account_workspace() returns integer language sql as 'select 1';",
        `drop function ${prepareSignature};`,
      ]) {
        await dockerPsql(SOURCE_CONTAINER_ID, password, source);
        try {
          if (drift === null) {
            assert.equal((await captureContract(sourcePsql, pgpassFile)).restrictedSecurityDefinerFunctionCount, 14);
          } else {
            await dockerPsql(SOURCE_CONTAINER_ID, password, drift);
            await assert.rejects(captureContract(sourcePsql, pgpassFile), /authorization_security_definer_boundary_invalid/u, drift);
          }
        } finally {
          await dockerPsql(SOURCE_CONTAINER_ID, password, `${dropWorkspacePair} drop function if exists public.ensure_current_user_account_workspace();`);
        }
      }
    }
    assert.deepEqual(await captureContract(sourcePsql, pgpassFile), currentContract);

    // Third generation: source-backed privileged definitions, no customer data.
    // check_function_bodies=off permits metadata-only stubs for referenced tables;
    // this proves catalog/ACL/body guards and dump/restore, not Support behavior.
    const {reviewedDefinitions,reviewedFixtureSql}=await import('./helpers/reviewed-security-definer-fixture.mjs');
    const reviewedDefinitionsList=await reviewedDefinitions();
    const definitionFor=(name)=>reviewedDefinitionsList.find(x=>x.expected.name===name).definition.replace(/^create(?:\s+or\s+replace)?\s+function/i,'create or replace function');
    await dockerPsql(SOURCE_CONTAINER_ID,password,await reviewedFixtureSql());
    const reviewedContract=await captureContract(sourcePsql,pgpassFile);
    assert.equal(reviewedContract.restrictedSecurityDefinerFunctionCount,29);
    const functionSignature='public.support_centre_check(uuid,uuid,uuid)';
    const badBody=definitionFor('support_centre_check').replace(/as\s+\$\$[\s\S]*\$\$/i,()=> 'as $$begin return true; end$$');
    const coreBadBody=definitionFor('claim_admin_backup_job').replace(/as\s+\$\$[\s\S]*\$\$/i,()=> 'as $$begin return null; end$$');
    const metadataOnlySql=(sql)=>dockerPsql(SOURCE_CONTAINER_ID,password,`set check_function_bodies=off; ${sql}`);
    const reviewedMutations=[
      [badBody,definitionFor('support_centre_check')],
      [
        `drop function public.cleanup_shared_rate_limit_buckets(integer); create function public.unapproved_core_replacement() returns integer language sql security definer as 'select 0'; revoke all on function public.unapproved_core_replacement() from public,anon,authenticated; grant execute on function public.unapproved_core_replacement() to service_role;`,
        `drop function public.unapproved_core_replacement(); ${definitionFor('cleanup_shared_rate_limit_buckets')} revoke all on function public.cleanup_shared_rate_limit_buckets(integer) from public,anon,authenticated; grant execute on function public.cleanup_shared_rate_limit_buckets(integer) to service_role;`,
      ],
      [
        `grant service_role to authenticated with inherit true;`,
        `revoke service_role from authenticated;`,
      ],

      [coreBadBody,definitionFor('claim_admin_backup_job')],
      [definitionFor('admin_crm_read_allowed').replace(/language sql/i,'language plpgsql'),definitionFor('admin_crm_read_allowed')],
      [`alter function ${functionSignature} set search_path=public;`,`alter function ${functionSignature} set search_path='';`],
      [`alter function ${functionSignature} stable;`,`alter function ${functionSignature} volatile;`],
      [`alter function ${functionSignature} strict;`,`alter function ${functionSignature} called on null input;`],
      [`alter function ${functionSignature} parallel safe;`,`alter function ${functionSignature} parallel unsafe;`],
      [`alter function ${functionSignature} leakproof;`,`alter function ${functionSignature} not leakproof;`],
      [`alter function ${functionSignature} security invoker;`,`alter function ${functionSignature} security definer;`],
      [`alter function ${functionSignature} owner to ci_owner;`,`alter function ${functionSignature} owner to postgres;`],
      [`grant execute on function ${functionSignature} to anon;`,`revoke execute on function ${functionSignature} from anon;`],
      [`grant execute on function ${functionSignature} to authenticated;`,`revoke execute on function ${functionSignature} from authenticated;`],
      [`grant execute on function ${functionSignature} to service_role with grant option;`,`revoke grant option for execute on function ${functionSignature} from service_role;`],
      [definitionFor('support_chat_review').replace('DEFAULT NULL',"DEFAULT '00000000-0000-0000-0000-000000000001'::uuid"),definitionFor('support_chat_review')],
      [`create function public.support_centre_check(text) returns boolean language sql security definer as 'select true';`,`drop function public.support_centre_check(text);`],
      [`create function public.unapproved_security_definer() returns boolean language sql security definer as 'select true';`,`drop function public.unapproved_security_definer();`],
      [
        `drop function public.support_retention_health(uuid); create function public.support_ai_consent_state(p_actor uuid) returns jsonb language sql security definer as 'select null::jsonb';`,
        `drop function public.support_ai_consent_state(uuid); ${definitionFor('support_retention_health')} revoke all on function public.support_retention_health(uuid) from public,anon,authenticated; grant execute on function public.support_retention_health(uuid) to service_role;`,
      ],
      [
        `create function public.support_centre_purge() returns integer language sql security definer as 'select 0';`,
        `drop function public.support_centre_purge();`,
      ],
    ];
    for(const [mutationIndex,[bad,repair]] of reviewedMutations.entries()){
      await metadataOnlySql(bad);
      try {await assert.rejects(captureContract(sourcePsql,pgpassFile),/authorization_security_definer_boundary_invalid/u,`reviewed mutation ${mutationIndex}: ${bad.slice(0,100)}`);}
      finally {await metadataOnlySql(repair);}
      assert.deepEqual(await captureContract(sourcePsql,pgpassFile),reviewedContract);
      context.diagnostic(`Reviewed39 mutation ${mutationIndex} rejected; exact contract repaired.`);
    }
    const reviewedDirectory=join(temporaryRoot,'reviewed39-backup');await mkdir(reviewedDirectory,{mode:0o700});
    const reviewedBackup=await createDatabase(reviewedDirectory);
    assert.deepEqual(validateAuthorizationContract(reviewedBackup.manifest.authorization_contract),reviewedContract);
    const reviewedReceiptPath=join(temporaryRoot,'reviewed39-full-receipt.json');
    await writeFile(reviewedReceiptPath,`${JSON.stringify(authorizationReceipt(reviewedBackup))}\n`,{flag:'wx',mode:0o600});
    const reviewedDatabase='fanmind_reviewed39_restore';
    await dockerPsql(TARGET_CONTAINER_ID,password,`create database ${reviewedDatabase} template template0;`);
    await dockerPsql(TARGET_CONTAINER_ID,password,baseline.replaceAll('database postgres',`database ${reviewedDatabase}`),reviewedDatabase);
    assert.equal(await dockerPsqlScalar(TARGET_CONTAINER_ID,password,emptyTargetSql,{readOnly:true,database:reviewedDatabase}),'0');
    const reviewedOptions={...currentOptions,receiptPath:reviewedReceiptPath,database:reviewedDatabase};
    await assertDatabaseAuthorizationRoles(reviewedOptions);
    const reviewedToc=await runCommand(sourcePgRestore,['--list',reviewedBackup.path]);
    const reviewedTocPath=join(temporaryRoot,'reviewed39-restore.toc');
    await writeFile(reviewedTocPath,filterExtensionsSchemaToc(reviewedToc.stdout),{flag:'wx',mode:0o600});
    const reviewedContainerDump='/tmp/fanmind-reviewed39-contract.dump',reviewedContainerToc='/tmp/fanmind-reviewed39-contract.toc';
    context.after(async()=>{await runCommand('docker',['exec','--user','0',TARGET_CONTAINER_ID,'rm','-f','--',reviewedContainerDump,reviewedContainerToc]).catch(()=>{});});
    await runCommand('docker',['cp',reviewedBackup.path,`${TARGET_CONTAINER_ID}:${reviewedContainerDump}`]);
    await runCommand('docker',['cp',reviewedTocPath,`${TARGET_CONTAINER_ID}:${reviewedContainerToc}`]);
    await runCommand('docker',['exec','--user','0','-e',`PGPASSWORD=${RESTORE_OPERATOR_PASSWORD}`,TARGET_CONTAINER_ID,`${POSTGRES_BIN}/pg_restore`,'--exit-on-error','--single-transaction','--use-list',reviewedContainerToc,'--no-password','--host','127.0.0.1','--port','5432','--username',RESTORE_OPERATOR_ROLE,'--dbname',reviewedDatabase,reviewedContainerDump]);
    const restoredReviewed=await snapshotTargetDatabaseAuthorization(reviewedOptions);
    assert.equal(restoredReviewed.restrictedSecurityDefinerFunctionCount,29);
    assert.equal(restoredReviewed.fingerprintSha256,reviewedContract.fingerprintSha256);
    context.diagnostic('Reviewed39/29: exact source body/metadata/ACL negatives and actual dump/restore PASS.');

    // Native, isolated PG17 proof for the hardened 116-grant Workspace profile.
    const hardenedWorkspaceColumns = [
      "name", "organization_name", "street_address", "postal_code",
      "city", "country", "vat_id", "tax_number",
      "company_register_number", "company_register_court",
    ];
    await dockerPsql(SOURCE_CONTAINER_ID, password, `
      begin;
      create schema auth;
      create function auth.uid() returns uuid
        language sql stable as 'select null::uuid';
      alter table public.workspaces add column owner_user_id uuid;
      ${hardenedWorkspaceColumns.map(name =>
        `alter table public.workspaces add column ${name} text;`
      ).join("\n")}
      revoke insert, update on public.workspaces from anon, authenticated;
      grant update (${hardenedWorkspaceColumns.join(", ")})
        on public.workspaces to authenticated;
      create policy workspaces_update_owner_boundary on public.workspaces
        as restrictive for update to authenticated
        using (owner_user_id = auth.uid())
        with check (owner_user_id = auth.uid());
      commit;
    `);
    const nativeFrame = await dockerPsqlScalar(
      SOURCE_CONTAINER_ID, password,
      DATABASE_AUTHORIZATION_CONTRACT_SQL,
      { readOnly: true },
    );
    assert.match(nativeFrame, /^FANMIND_AUTHORIZATION\|[0-9a-f]+$/u);
    const nativePayload = JSON.parse(
      Buffer.from(nativeFrame.slice("FANMIND_AUTHORIZATION|".length), "hex").toString("utf8"),
    );
    context.diagnostic(
      "Native synthetic 116 profile counters (no customer data): " +
      JSON.stringify({
        tupleCount: nativePayload.core_table_app_grant_tuple_count,
        rowCount: nativePayload.core_table_app_grant_row_count,
        grantOptionCount: nativePayload.core_table_app_grant_option_count,
        hardenedValid: nativePayload.core_workspace_hardened_valid,
      }),
    );
    const workspace116 = await captureContract(sourcePsql, pgpassFile);
    assert.equal(workspace116.coreTableAppGrantTupleCount, 116);
    assert.notEqual(workspace116.fingerprintSha256, reviewedContract.fingerprintSha256);

    // Execute each native bad ACL only inside an explicitly rolled-back
    // transaction. The independent capture sees the original 116 profile.
    for (const [mutationIndex, mutation] of [
      "grant update (owner_user_id) on public.workspaces to authenticated;",
      "grant update on public.workspaces to authenticated;",
      "grant select on public.workspaces to authenticated with grant option;",
      "drop policy workspaces_update_owner_boundary on public.workspaces;",
      "revoke delete on public.contacts from anon;",
    ].entries()) {
      const mutatedFrame = await dockerPsqlScalar(
        SOURCE_CONTAINER_ID, password,
        `begin;
        ${mutation}
        ${DATABASE_AUTHORIZATION_CONTRACT_SQL}
        rollback;`,
      );
      assert.match(mutatedFrame, /^FANMIND_AUTHORIZATION\|[0-9a-f]+$/u);
      const mutatedPayload = JSON.parse(
        Buffer.from(
          mutatedFrame.slice("FANMIND_AUTHORIZATION|".length), "hex",
        ).toString("utf8"),
      );
      assert.ok(
        mutatedPayload.core_table_app_grant_option_count !== 0 ||
        mutatedPayload.core_table_app_grant_tuple_count !== 116 ||
        mutatedPayload.core_table_app_grant_row_count !== 116 ||
        mutatedPayload.core_workspace_hardened_valid !== true,
        `native mutation ${mutationIndex} must invalidate 116 contract`,
      );
      assert.deepEqual(
        await captureContract(sourcePsql, pgpassFile), workspace116,
        "rolled-back native mutation cannot change the original 116 contract",
      );
    }

    const workspace116Directory = join(temporaryRoot, "workspace116-backup");
    await mkdir(workspace116Directory, { mode: 0o700 });
    const workspace116Backup = await createDatabase(workspace116Directory);
    assert.deepEqual(
      validateAuthorizationContract(workspace116Backup.manifest.authorization_contract),
      workspace116,
      "frozen-snapshot backup preserves the 116-grant fingerprint",
    );
    const workspace116ReceiptPath = join(temporaryRoot, "workspace116-full-receipt.json");
    await writeFile(
      workspace116ReceiptPath,
      `${JSON.stringify(authorizationReceipt(workspace116Backup))}\n`,
      { flag: "wx", mode: 0o600 },
    );
    const workspace116Database = "fanmind_workspace116_restore";
    await dockerPsql(
      TARGET_CONTAINER_ID, password,
      `create database ${workspace116Database} template template0;`,
    );
    await dockerPsql(
      TARGET_CONTAINER_ID, password,
      baseline.replaceAll("database postgres", `database ${workspace116Database}`),
      workspace116Database,
    );
    const workspace116Options = {
      ...currentOptions,
      receiptPath: workspace116ReceiptPath,
      database: workspace116Database,
    };
    await assertDatabaseAuthorizationRoles(workspace116Options);
    const workspace116Toc = await runCommand(
      sourcePgRestore, ["--list", workspace116Backup.path],
    );
    const workspace116TocPath = join(temporaryRoot, "workspace116-restore.toc");
    await writeFile(
      workspace116TocPath, filterExtensionsSchemaToc(workspace116Toc.stdout),
      { flag: "wx", mode: 0o600 },
    );
    const workspace116ContainerDump = "/tmp/fanmind-workspace116-contract.dump";
    const workspace116ContainerToc = "/tmp/fanmind-workspace116-contract.toc";
    context.after(async () => {
      await runCommand("docker", [
        "exec", "--user", "0", TARGET_CONTAINER_ID, "rm", "-f", "--",
        workspace116ContainerDump, workspace116ContainerToc,
      ]).catch(() => {});
    });
    await runCommand("docker", [
      "cp", workspace116Backup.path,
      `${TARGET_CONTAINER_ID}:${workspace116ContainerDump}`,
    ]);
    await runCommand("docker", [
      "cp", workspace116TocPath,
      `${TARGET_CONTAINER_ID}:${workspace116ContainerToc}`,
    ]);
    await runCommand("docker", [
      "exec", "--user", "0", "-e",
      `PGPASSWORD=${RESTORE_OPERATOR_PASSWORD}`, TARGET_CONTAINER_ID,
      `${POSTGRES_BIN}/pg_restore`,
      "--exit-on-error", "--single-transaction",
      "--use-list", workspace116ContainerToc, "--no-password",
      "--host", "127.0.0.1", "--port", "5432",
      "--username", RESTORE_OPERATOR_ROLE,
      "--dbname", workspace116Database, workspace116ContainerDump,
    ]);
    const restored116 = await snapshotTargetDatabaseAuthorization(workspace116Options);
    assert.equal(restored116.coreTableAppGrantTupleCount, 116);
    assert.equal(restored116.fingerprintSha256, workspace116.fingerprintSha256);
    context.diagnostic("PG17 Workspace116: ACL negatives, backup, restore and fingerprint PASS.");

    // The optional function sets on top of the hardened 39/29 state with 116
    // core grants, in the order the controlled SQL is applied. Function bodies
    // come from the repository files; no function is executed.
    const repositorySql = (name) => readFile(new URL(`../supabase/${name}`, import.meta.url), "utf8");
    const functionsOf = (source) => "set check_function_bodies=off;\n" + [
      ...source.matchAll(/^create function public\.\w+\([\s\S]*?\$function\$;/gm),
      ...source.matchAll(/^(?:revoke all|grant execute) on function [^;]*;/gm),
    ].map((match) => match[0]).join("\n");
    const whatsappTrigger = "conversation_messages_whatsapp_identity_immutable";
    const createWhatsappTrigger = (timing, extra = "") =>
      `create trigger ${whatsappTrigger} ${timing} on public.conversation_messages for each row ${extra} execute function public.protect_whatsapp_cloud_message_identity();`;
    const foundation = await repositorySql("controlled/20260817230000_whatsapp_cloud_inbound_foundation.sql");
    const contactPhone = await repositorySql("controlled/20261231170000_whatsapp_cloud_contact_phone.sql");
    const guard = "guard_processing_account_deletion_workspace_ownership";
    const sql116 = (statement) => dockerPsql(SOURCE_CONTAINER_ID, password, statement);
    const expectRestricted = async (count) => {
      const captured = await captureContract(sourcePsql, pgpassFile);
      assert.equal(captured.coreTableAppGrantTupleCount, 116);
      assert.equal(captured.restrictedSecurityDefinerFunctionCount, count);
    };
    const expectRejected = async (drift, repair) => {
      await sql116(drift);
      await assert.rejects(captureContract(sourcePsql, pgpassFile), /authorization_security_definer_boundary_invalid/u, drift);
      await sql116(repair);
    };
    await sql116(await repositorySql("migrations/20261228220000_account_workspace_provisioning.sql"));
    await expectRestricted(30);

    await sql116(`create table if not exists public.account_deletion_requests(id uuid primary key);
      alter table public.account_deletion_requests add column if not exists user_id uuid, add column if not exists status text;
      alter table public.workspaces add column if not exists stripe_subscription_id text,
        add column if not exists subscription_effective_end_at timestamptz, add column if not exists billing_status text;
      alter table public.workspace_members add column if not exists workspace_id uuid, add column if not exists user_id uuid;`);
    await sql116("set check_function_bodies=off;\n" + await repositorySql("controlled/20260922213000_account_deletion_workspace_inventory.sql"));
    await sql116(`do $grant$ declare f record; begin
      for f in select oid::regprocedure as signature from pg_proc where pronamespace='public'::regnamespace
        and (proname='begin_account_deletion_processing' or proname like 'guard_processing_account_deletion_%')
      loop execute format('grant execute on function %s to service_role', f.signature); end loop;
    end $grant$;`);
    await expectRestricted(31);
    const guardTrigger = `create trigger ${guard} before insert or update of owner_user_id on public.workspaces for each row execute function public.${guard}();`;
    await expectRejected(`drop trigger ${guard} on public.workspaces;`, guardTrigger);
    await expectRejected(`alter table public.workspaces disable trigger ${guard};`, `alter table public.workspaces enable trigger ${guard};`);
    await expectRejected(`grant execute on function public.${guard}() to authenticated;`, `revoke execute on function public.${guard}() from authenticated;`);
    await expectRestricted(31);

    await sql116(functionsOf(foundation));
    await assert.rejects(captureContract(sourcePsql, pgpassFile), /authorization_security_definer_boundary_invalid/u, "trigger missing");
    await sql116(createWhatsappTrigger("before update"));
    await expectRestricted(35);
    const restoreTrigger = `drop trigger if exists ${whatsappTrigger} on public.conversation_messages; ${createWhatsappTrigger("before update")}`;
    for (const drift of [
      `drop trigger ${whatsappTrigger} on public.conversation_messages;`,
      `alter table public.conversation_messages disable trigger ${whatsappTrigger};`,
      `drop trigger ${whatsappTrigger} on public.conversation_messages; ${createWhatsappTrigger("after update")}`,
      `drop trigger ${whatsappTrigger} on public.conversation_messages; ${createWhatsappTrigger("before update of body")}`,
      `drop trigger ${whatsappTrigger} on public.conversation_messages; ${createWhatsappTrigger("before update", "when (false)")}`,
      createWhatsappTrigger("before update").replace(whatsappTrigger, "second_identity_trigger"),
    ]) {
      await expectRejected(drift, `drop trigger if exists second_identity_trigger on public.conversation_messages; ${restoreTrigger}`);
    }
    await expectRestricted(35);

    await sql116(functionsOf(contactPhone));
    await expectRestricted(36);
    const link = "public.link_whatsapp_cloud_contact_thread(uuid,uuid,text,text)";
    await expectRejected(`grant execute on function ${link} to authenticated;`, `revoke execute on function ${link} from authenticated;`);
    await expectRejected(`alter function ${link} security invoker;`, `alter function ${link} security definer;`);
    await expectRestricted(36);

    // Member boundary function on top of the state production has: accepted
    // before and after, every drift rejected. Only its statements are applied.
    const memberSql = await repositorySql("controlled/20260816120000_workspace_member_data_boundary.sql");
    const memberName = "get_current_workspace_member_safe_dashboard";
    const member = `public.${memberName}()`;
    const memberFunction = "set check_function_bodies=off;\n" + [
      memberSql.match(new RegExp(`^create or replace function public\\.${memberName}\\(\\)[\\s\\S]*?\\$function\\$;`, "m"))[0],
      ...[...memberSql.matchAll(/^(?:revoke all|grant execute) on function [^;]*;/gm)]
        .map((match) => match[0]).filter((statement) => statement.includes(memberName)),
    ].join("\n");
    for (const source of [memberFunction, memberFunction.replaceAll("\n", "\r\n")]) {
      await sql116(source);
      await expectRestricted(36);
      for (const drift of [
        `grant execute on function ${member} to anon;`,
        `grant execute on function ${member} to service_role;`,
        `revoke execute on function ${member} from authenticated;`,
        `alter function ${member} security invoker;`,
        `alter function ${member} reset row_security;`,
        `alter function ${member} volatile;`,
        `create function public.${memberName}(integer) returns integer language sql as 'select 1';`,
      ]) {
        await expectRejected(drift, `drop function if exists public.${memberName}(integer); drop function ${member}; ${source}`);
      }
      await expectRestricted(36);
      await sql116(`drop function ${member};`);
      await expectRestricted(36);
    }

    // Billing ledger, AI credit and purchase functions in the order their SQL
    // is applied: every complete stage is accepted, every other state is not.
    const capacityFunctions = async (names) => "set check_function_bodies=off;\n" + (await Promise.all(
      names.map((name) => repositorySql(`controlled/${name}.sql`)),
    )).flatMap((source) => [
      ...[...source.matchAll(/^create (?:or replace )?function public\.\w+\([\s\S]*?\bas (\$\w*\$)[\s\S]*?\1[^;]*;/gm)].map((match) => match[0]),
      ...[...source.matchAll(/^(?:revoke all|grant execute) on function public\.[^;]*;/gm)].map((match) => match[0]),
      ...[...source.matchAll(/^create trigger (?:guard_capacity_sandbox_billing|settle_released_capacity_event)\b[^;]*;/gm)].map((match) => match[0]),
    ]).join("\n");
    // Only what the two purchase triggers are bound to.
    await sql116(`alter table public.workspaces
        add column if not exists billing_status text, add column if not exists workspace_access_mode text,
        add column if not exists billing_current_period_end_at timestamptz, add column if not exists stripe_customer_id text,
        add column if not exists stripe_subscription_id text, add column if not exists last_invoice_id text,
        add column if not exists last_invoice_status text, add column if not exists billing_last_payment_at timestamptz,
        add column if not exists test_access_flags jsonb;
      create table if not exists public.workspace_stripe_billing_events(id uuid primary key);`);
    const stageFiles = [
      ["20260816210000_workspace_stripe_billing_event_ledger"],
      ["ai_capacity_billing_v2", "ai_capacity_reserve_settle", "ai_capacity_entitlement_writer"],
      ["ai_capacity_checkout_contracts"],
      ["ai_capacity_sandbox_customer_chain"],
      ["20270102120000_capacity_repurchase"],
    ];
    const stages = await Promise.all(stageFiles.map(capacityFunctions));
    // A real backup of this stage, its receipt, and a restore into an empty database.
    const restoreCapacityStage = async (stage, count) => {
      const database = `fanmind_capacity_${stage}_restore`;
      const directory = join(temporaryRoot, `capacity-${stage}-backup`);
      await mkdir(directory, { mode: 0o700 });
      const backup = await createDatabase(directory);
      const stageReceiptPath = join(temporaryRoot, `capacity-${stage}-receipt.json`);
      const receipt = Buffer.from(`${JSON.stringify(authorizationReceipt(backup))}\n`);
      assert.equal(parseFullBackupRestoreReceipt(receipt).databaseRestrictedSecurityDefinerFunctionCount, count);
      await writeFile(stageReceiptPath, receipt, { flag: "wx", mode: 0o600 });
      await dockerPsql(TARGET_CONTAINER_ID, password, `create database ${database} template template0;`);
      await dockerPsql(TARGET_CONTAINER_ID, password, baseline.replaceAll("database postgres", `database ${database}`), database);
      const options = { ...currentOptions, receiptPath: stageReceiptPath, database };
      await assertDatabaseAuthorizationRoles(options);
      const toc = await runCommand(sourcePgRestore, ["--list", backup.path]);
      const tocPath = join(temporaryRoot, `capacity-${stage}.toc`);
      await writeFile(tocPath, filterExtensionsSchemaToc(toc.stdout), { flag: "wx", mode: 0o600 });
      const containerDump = `/tmp/fanmind-capacity-${stage}.dump`;
      const containerToc = `/tmp/fanmind-capacity-${stage}.toc`;
      context.after(async () => {
        await runCommand("docker", ["exec", "--user", "0", TARGET_CONTAINER_ID, "rm", "-f", "--", containerDump, containerToc]).catch(() => {});
      });
      await runCommand("docker", ["cp", backup.path, `${TARGET_CONTAINER_ID}:${containerDump}`]);
      await runCommand("docker", ["cp", tocPath, `${TARGET_CONTAINER_ID}:${containerToc}`]);
      await runCommand("docker", [
        "exec", "--user", "0", "-e", `PGPASSWORD=${RESTORE_OPERATOR_PASSWORD}`, TARGET_CONTAINER_ID,
        `${POSTGRES_BIN}/pg_restore`, "--exit-on-error", "--single-transaction",
        "--use-list", containerToc, "--no-password", "--host", "127.0.0.1", "--port", "5432",
        "--username", RESTORE_OPERATOR_ROLE, "--dbname", database, containerDump,
      ]);
      const restored = await snapshotTargetDatabaseAuthorization(options);
      assert.equal(restored.restrictedSecurityDefinerFunctionCount, count);
      assert.equal(restored.fingerprintSha256, backup.manifest.authorization_contract.fingerprint_sha256);
      // The pairs the protected restore shell accepts after the restore.
      assert.match(`${restored.coreTableAppGrantTupleCount}|${count}`, new RegExp(`^${AUTHORIZATION_COUNT_PAIR_PATTERN}$`, "u"));
      context.diagnostic(`PG17 capacity stage ${stage}: backup, receipt, restore and fingerprint PASS.`);
    };
    const sample = [
      "public.apply_workspace_stripe_billing_projection(uuid,jsonb)",
      "public.ai_capacity_release(uuid,text)",
      "public.read_ai_capacity_checkout_contract(uuid,uuid)",
      "public.finish_capacity_sandbox_billing(text,text)",
      "public.is_released_capacity_purchase(text,text)",
    ];
    await sql116(stages[2]);
    await assert.rejects(captureContract(sourcePsql, pgpassFile), /authorization_security_definer_boundary_invalid/u, "later stage first");
    await sql116(`drop function ${sample[2]};`);
    for (const [index, source] of stages.entries()) {
      await sql116(source);
      await expectRestricted(36 + [2, 12, 13, 18, 20][index]);
      const signature = sample[index];
      const definition = source.match(new RegExp(`^create (?:or replace )?function ${signature.split("(")[0].replace(".", "\\.")}\\([\\s\\S]*?\\bas (\\$\\w*\\$)[\\s\\S]*?\\1[^;]*;`, "m"))[0];
      const grants = [...source.matchAll(/^(?:revoke all|grant execute) on function public\.[^;]*;/gm)]
        .map((match) => match[0]).filter((statement) => statement.includes(signature.split("(")[0] + "("));
      const restore = `drop function if exists ${signature}; set check_function_bodies=off; ${definition} ${grants.join(" ")}`;
      for (const drift of [
        // Without its only function a stage is simply not installed yet.
        ...(index === 2 ? [] : [`drop function ${signature};`]),
        `grant execute on function ${signature} to authenticated;`,
        `alter function ${signature} security invoker;`,
        `alter function ${signature} set search_path = public;`,
      ]) await expectRejected(drift, restore);
      await expectRestricted(36 + [2, 12, 13, 18, 20][index]);
      const trigger = source.match(/^create trigger (guard_capacity_sandbox_billing|settle_released_capacity_event)\b[^;]*?\bon (public\.\w+)[^;]*;/m);
      assert.equal(Boolean(trigger), index >= 3);
      if (trigger) {
        const [statement, name, table] = trigger;
        for (const drift of [
          `drop trigger ${name} on ${table};`,
          `alter table ${table} disable trigger ${name};`,
          `drop trigger ${name} on ${table}; ${statement.replace("before ", "after ")}`,
          `drop trigger ${name} on ${table}; ${statement.replace("for each row", "for each row when (false)")}`,
          `grant execute on function public.${name}() to authenticated;`,
          `alter function public.${name}() set search_path = public;`,
        ]) {
          await expectRejected(drift, `drop trigger if exists ${name} on ${table}; revoke execute on function public.${name}() from authenticated; alter function public.${name}() set search_path = ''; ${statement}`);
        }
        await expectRestricted(36 + [2, 12, 13, 18, 20][index]);
      }
      await restoreCapacityStage(CAPACITY_STAGES[index], 36 + [2, 12, 13, 18, 20][index]);
    }
    // The ledger helpers stay owner-only; the voucher functions are no definers.
    await expectRejected(`grant execute on function ${sample[0]} to service_role;`, `revoke execute on function ${sample[0]} from service_role;`);
    await sql116(await capacityFunctions(["20270102090000_free_access_codes"]));
    await expectRestricted(56);
    context.diagnostic("PG17 39/29 with 116: capacity, member boundary, workspace, account deletion and WhatsApp sets accepted; drift rejected.");


  },
);

// Separate disposable database; no change to the Authorization proof's fixture.
await import("../src/lib/supportCentrePg17.test.mjs");

// New controlled rollout/retention proof uses two additional disposable databases.
await import("../src/lib/supportStagingPg17.test.mjs");
