// Campaign tables against a real PostgreSQL: who may read and write what.
// Disposable databases only; a local server can be named with FANMIND_CAMPAIGN_PG_URL.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID ?? "";
const local = process.env.FANMIND_CAMPAIGN_PG_URL ?? "";
const enabled = process.env.FANMIND_CREATOR_PG17_REQUIRED === "true" || Boolean(local);
const db = "fanmind_campaigns";
const sql = (name) => readFileSync(`supabase/controlled/${name}.sql`, "utf8");

function run(query, database = db) {
  const flags = ["-X", "-v", "ON_ERROR_STOP=1", "-qAt"];
  const [command, args] = local
    ? ["psql", [`${local}/${database}`, ...flags]]
    : ["docker", ["exec", "-i", container, "psql", "-U", "postgres", "-d", database, ...flags]];
  return execFileSync(command, args, { input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}
const fails = (query, pattern) =>
  assert.throws(() => run(query), (error) => pattern.test(String(error.stderr)), `expected ${pattern}: ${query.slice(0, 200)}`);

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [OWNER_A, OWNER_B, MEMBER_A] = [id(1), id(2), id(3)];
const [WS_A, WS_B] = [id(11), id(12)];
const [FAN_A, FAN_A2, FAN_B] = [id(21), id(22), id(23)];
const [CAMPAIGN_A, CAMPAIGN_B] = [id(31), id(32)];

const as = (user, query) =>
  `begin; set local role authenticated; set local request.jwt.claim.sub='${user}'; ${query} commit;`;
const campaign = (campaignId, workspace) =>
  `insert into public.workspace_campaigns(id,workspace_id,name,message,audience) values('${campaignId}','${workspace}','Neu','Hallo','tag:VIP');`;
const recipient = (campaignId, workspace, contact) =>
  `insert into public.workspace_campaign_recipients(workspace_id,campaign_id,contact_id) values('${workspace}','${campaignId}','${contact}');`;
const release = `update public.workspace_campaigns set status='released', released_at=now() where id='${CAMPAIGN_A}' returning status;`;

test("campaigns belong to the owner and stay as they were released", { skip: !enabled }, () => {
  run(`drop database if exists ${db};`, "postgres");
  run(`create database ${db};`, "postgres");
  try {
    run(`do $$ begin
      if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
      if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
      if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
    end $$;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;`);
    fails(sql("workspace_campaigns"), /workspace_campaigns_table_missing/u);
    run(`create table public.workspaces(id uuid primary key);
    create table public.workspace_members(workspace_id uuid references public.workspaces(id) on delete cascade, user_id uuid, role text);
    create table public.contacts(id uuid primary key, workspace_id uuid references public.workspaces(id) on delete cascade);
    alter table public.workspace_members enable row level security;
    alter table public.contacts enable row level security;
    create policy members_own on public.workspace_members for select using (user_id = auth.uid());
    create policy contacts_member on public.contacts for select using (exists (
      select 1 from public.workspace_members m where m.workspace_id = contacts.workspace_id and m.user_id = auth.uid()));
    insert into public.workspaces values('${WS_A}'),('${WS_B}');
    insert into public.workspace_members values('${WS_A}','${OWNER_A}','owner'),('${WS_B}','${OWNER_B}','owner'),('${WS_A}','${MEMBER_A}','member');
    insert into public.contacts values('${FAN_A}','${WS_A}'),('${FAN_A2}','${WS_A}'),('${FAN_B}','${WS_B}');`);
    run(sql("workspace_campaigns"));
    run(sql("workspace_campaigns")); // again without harm

    run(as(OWNER_A, campaign(CAMPAIGN_A, WS_A)));
    run(as(OWNER_B, campaign(CAMPAIGN_B, WS_B)));
    for (const user of [OWNER_B, MEMBER_A]) {
      fails(as(user, campaign(id(39), WS_A)), /row-level security/u);
      assert.equal(run(as(user, `select count(*) from public.workspace_campaigns where workspace_id='${WS_A}';`)), "0");
      fails(as(user, recipient(CAMPAIGN_A, WS_A, FAN_A)), /row-level security/u);
      assert.equal(run(as(user, `delete from public.workspace_campaigns where id='${CAMPAIGN_A}' returning id;`)), "");
    }
    fails("begin; set local role anon; select 1 from public.workspace_campaigns;", /permission denied/u);

    // Neither a foreign fan nor a foreign campaign.
    fails(as(OWNER_A, recipient(CAMPAIGN_A, WS_A, FAN_B)), /row-level security/u);
    fails(as(OWNER_A, recipient(CAMPAIGN_B, WS_A, FAN_A)), /row-level security/u);

    run(as(OWNER_A, recipient(CAMPAIGN_A, WS_A, FAN_A) + recipient(CAMPAIGN_A, WS_A, FAN_A2)));
    fails(as(OWNER_A, recipient(CAMPAIGN_A, WS_A, FAN_A)), /duplicate key/u);
    const mark = `update public.workspace_campaign_recipients set status='done' where contact_id='${FAN_A}' returning status;`;
    assert.equal(run(as(OWNER_A, mark)), "", "nothing is marked before the release");
    const version = run(`select updated_at from public.workspace_campaigns where id='${CAMPAIGN_A}';`);
    assert.equal(run(as(OWNER_A, `update public.workspace_campaigns set message='Hallo {Vorname}' where id='${CAMPAIGN_A}' and updated_at='${version}' returning 1;`)), "1");
    assert.equal(run(as(OWNER_A, `update public.workspace_campaigns set name='Alt' where id='${CAMPAIGN_A}' and updated_at='${version}' returning 1;`)), "", "an old version is not released");

    assert.equal(run(as(OWNER_A, release)), "released");
    assert.equal(run(as(OWNER_A, mark)), "done");
    fails(as(OWNER_A, `update public.workspace_campaigns set message='x' where id='${CAMPAIGN_A}';`), /workspace_campaign_released/u);
    fails(as(OWNER_A, `update public.workspace_campaigns set status='draft', released_at=null where id='${CAMPAIGN_A}';`), /workspace_campaign_released/u);
    fails(as(OWNER_A, `update public.workspace_campaign_recipients set contact_id='${FAN_A2}';`), /permission denied/u);
    assert.equal(run(as(OWNER_A, "delete from public.workspace_campaign_recipients returning id;")), "", "released fans stay");
    run(`insert into public.contacts values('${id(24)}','${WS_A}');`);
    fails(as(OWNER_A, recipient(CAMPAIGN_A, WS_A, id(24))), /row-level security/u);

    // Closed campaigns are not worked on; they can be opened again.
    const state = (status) => run(as(OWNER_A, `update public.workspace_campaigns set status='${status}' where id='${CAMPAIGN_A}' returning status;`));
    assert.equal(state("closed"), "closed");
    assert.equal(run(as(OWNER_A, mark)), "");
    assert.equal(state("released"), "released");

    // A deleted fan leaves the campaign, a deleted campaign or Workspace takes its rows along.
    run(`delete from public.contacts where id='${FAN_A2}';`);
    assert.equal(run("select count(*) from public.workspace_campaign_recipients;"), "1");
    assert.equal(run(as(OWNER_A, `delete from public.workspace_campaigns where id='${CAMPAIGN_A}' returning 1;`)), "1");
    assert.equal(run("select count(*) from public.workspace_campaign_recipients;"), "0");
    run(`delete from public.workspaces where id='${WS_B}';`);
    assert.equal(run("select count(*) from public.workspace_campaigns;"), "0");

    run(sql("workspace_campaigns_rollback"));
    assert.equal(run("select count(*) from pg_class where relname like 'workspace_campaign%';"), "0");
    assert.equal(run("select count(*) from public.contacts;"), "2");
  } finally {
    run(`drop database if exists ${db} with (force);`, "postgres");
  }
});
