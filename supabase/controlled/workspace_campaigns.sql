-- CONTROLLED / UNAPPLIED. Never run from a Web deploy or `supabase db push`.
-- Applying needs the Owner's approval for the named target.
--
-- Campaign drafts of a Workspace owner and the fans they were released for.
-- FanMind sends nothing: the owner copies every text and marks it as done.
-- Only new, empty tables; no existing table or row is changed. Safe to run
-- again. Rollback: workspace_campaigns_rollback.sql (deletes the campaigns).
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, pg_temp;

do $precheck$
declare
  required text;
begin
  foreach required in array array['workspaces', 'workspace_members', 'contacts'] loop
    if to_regclass('public.' || required) is null then
      raise exception 'workspace_campaigns_table_missing: %', required;
    end if;
  end loop;
end
$precheck$;

create table if not exists public.workspace_campaigns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  message text not null default '' check (char_length(message) <= 2000),
  -- 'all', 'new', 'quiet', 'top' or 'tag:<tag>'
  audience text not null default 'all'
    check (audience in ('all', 'new', 'quiet', 'top') or (audience like 'tag:_%' and char_length(audience) <= 104)),
  status text not null default 'draft' check (status in ('draft', 'released', 'closed')),
  released_at timestamptz,
  created_at timestamptz not null default now(),
  -- Set by the trigger below; the release names the version that was checked.
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  check ((status = 'draft') = (released_at is null)),
  check (status = 'draft' or btrim(message) <> '')
);

create table if not exists public.workspace_campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  campaign_id uuid not null,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'done', 'skipped')),
  created_at timestamptz not null default now(),
  unique (campaign_id, contact_id),
  foreign key (campaign_id, workspace_id)
    references public.workspace_campaigns(id, workspace_id) on delete cascade
);

create index if not exists workspace_campaigns_workspace_idx
  on public.workspace_campaigns (workspace_id, created_at desc);
create index if not exists workspace_campaign_recipients_workspace_idx
  on public.workspace_campaign_recipients (workspace_id, created_at desc);
create index if not exists workspace_campaign_recipients_contact_idx
  on public.workspace_campaign_recipients (contact_id);

alter table public.workspace_campaigns enable row level security;
alter table public.workspace_campaign_recipients enable row level security;

revoke all on table public.workspace_campaigns, public.workspace_campaign_recipients
  from public, anon, authenticated;
-- A released text and its fans stay as they were released: only the columns
-- below can change, and the policies limit when.
grant select, insert, delete on table public.workspace_campaigns to authenticated;
grant update (name, message, audience, status, released_at) on table public.workspace_campaigns to authenticated;
grant select, insert, delete on table public.workspace_campaign_recipients to authenticated;
grant update (status) on table public.workspace_campaign_recipients to authenticated;
grant all on table public.workspace_campaigns, public.workspace_campaign_recipients to service_role;

drop policy if exists workspace_campaigns_owner on public.workspace_campaigns;
create policy workspace_campaigns_owner on public.workspace_campaigns
  for all to authenticated
  using (exists (
    select 1 from public.workspace_members member
     where member.workspace_id = workspace_campaigns.workspace_id
       and member.user_id = auth.uid() and member.role = 'owner'))
  with check (exists (
    select 1 from public.workspace_members member
     where member.workspace_id = workspace_campaigns.workspace_id
       and member.user_id = auth.uid() and member.role = 'owner'));

drop policy if exists workspace_campaign_recipients_select on public.workspace_campaign_recipients;
create policy workspace_campaign_recipients_select on public.workspace_campaign_recipients
  for select to authenticated
  using (exists (
    select 1 from public.workspace_members member
     where member.workspace_id = workspace_campaign_recipients.workspace_id
       and member.user_id = auth.uid() and member.role = 'owner'));

-- The campaign policy above already limits the subqueries to the owner.
drop policy if exists workspace_campaign_recipients_insert on public.workspace_campaign_recipients;
create policy workspace_campaign_recipients_insert on public.workspace_campaign_recipients
  for insert to authenticated
  with check (
    exists (select 1 from public.workspace_campaigns campaign
             where campaign.id = workspace_campaign_recipients.campaign_id
               and campaign.workspace_id = workspace_campaign_recipients.workspace_id
               and campaign.status = 'draft')
    and exists (select 1 from public.contacts contact
                 where contact.id = workspace_campaign_recipients.contact_id
                   and contact.workspace_id = workspace_campaign_recipients.workspace_id));

drop policy if exists workspace_campaign_recipients_update on public.workspace_campaign_recipients;
create policy workspace_campaign_recipients_update on public.workspace_campaign_recipients
  for update to authenticated
  using (exists (select 1 from public.workspace_campaigns campaign
                  where campaign.id = workspace_campaign_recipients.campaign_id
                    and campaign.status = 'released'))
  with check (exists (select 1 from public.workspace_campaigns campaign
                  where campaign.id = workspace_campaign_recipients.campaign_id
                    and campaign.status = 'released'));

drop policy if exists workspace_campaign_recipients_delete on public.workspace_campaign_recipients;
create policy workspace_campaign_recipients_delete on public.workspace_campaign_recipients
  for delete to authenticated
  using (exists (select 1 from public.workspace_campaigns campaign
                  where campaign.id = workspace_campaign_recipients.campaign_id
                    and campaign.status = 'draft'));

-- A released campaign never becomes a draft again and keeps its text.
create or replace function public.keep_released_workspace_campaign()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $function$
begin
  if old.status <> 'draft' and (
    new.status = 'draft' or new.message is distinct from old.message
    or new.audience is distinct from old.audience or new.released_at is distinct from old.released_at
  ) then
    raise exception 'workspace_campaign_released';
  end if;
  new.updated_at = clock_timestamp();
  return new;
end
$function$;
revoke all on function public.keep_released_workspace_campaign() from public, anon, authenticated;

drop trigger if exists keep_released_workspace_campaign on public.workspace_campaigns;
create trigger keep_released_workspace_campaign
  before update on public.workspace_campaigns
  for each row execute function public.keep_released_workspace_campaign();

commit;
notify pgrst, 'reload schema';
