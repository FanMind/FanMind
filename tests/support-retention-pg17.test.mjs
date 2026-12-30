// Native PG17 proofs for FanMind's Support data: consent schema, retention and
// independence from the Capacity SQL sources. Disposable database only.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import test from "node:test";
import {proveMonthlySqlNative} from "./monthly-release-sql-native.cases.mjs";
import {installRetentionIndependenceFixture,proveMediaRetentionIndependence as proveRetentionIndependence,proveCapacityWriterRetentionIndependence} from "./media-retention-independence.cases.mjs";

const container=process.env.FANMIND_CREATOR_PG17_CONTAINER_ID??"";
const enabled=process.env.FANMIND_CREATOR_PG17_REQUIRED==="true";
const database="fanmind_support_retention_ci";
function run(query,db=database){assert.match(container,/^[0-9a-f]{12,64}$/u);return execFileSync("docker",["exec","-i",container,"psql","-X","-U","postgres","-d",db,"-v","ON_ERROR_STOP=1","-At"],{input:query,encoding:"utf8",stdio:["pipe","pipe","pipe"]});}
// Minimal Supabase-like base: roles, auth and two synthetic owners.
const BASE=`do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth,public to authenticated,anon,service_role;
grant execute on function auth.uid() to authenticated;
create table public.workspaces(id uuid primary key,owner_user_id uuid references auth.users(id));
grant select on public.workspaces to authenticated;
alter table public.workspaces enable row level security;
create policy owner_read on public.workspaces for select to authenticated using(owner_user_id=auth.uid());
create table public.account_deletion_requests(user_id uuid,status text);
insert into auth.users values('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
insert into public.workspaces values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222');`;

test("native PG17 Support retention, consent schema and Capacity independence",{skip:!enabled},async()=>{
 const sql=async query=>run(query);
 run(`create database ${database};`,"postgres");
 try{
  run(BASE);
  const supportCatalogue=await installRetentionIndependenceFixture(sql);
  await proveRetentionIndependence(sql,supportCatalogue);
  await proveCapacityWriterRetentionIndependence(sql,supportCatalogue);
  run(readFileSync("supabase/controlled/support_ai_consent.sql","utf8"));
  await proveMonthlySqlNative(sql,"support_consent");
  await proveRetentionIndependence(sql,supportCatalogue);
 }finally{run(`drop database if exists ${database} with (force);`,"postgres");}
});
