-- Send log for one-click replies on Facebook and Instagram direct messages.
-- Controlled migration: never applied by the normal application deploy path.
-- Holds keys, hashes and states only, never message text or tokens.
-- Needs the composite unique indexes of 20260803120000 (meta content foundation).
-- Rollback: 20261231130000_meta_reply_send_requests_rollback.sql

begin;

set local lock_timeout = '5s';

do $preflight$
begin
  if to_regclass('public.social_connections_id_workspace_unique_idx') is null
     or to_regclass('public.conversations_id_workspace_unique_idx') is null then
    raise exception 'meta_reply_foundation_missing';
  end if;
  if to_regclass('public.meta_reply_send_requests') is not null then
    raise exception 'meta_reply_table_exists';
  end if;
end;
$preflight$;

create table public.meta_reply_send_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  social_connection_id uuid not null,
  conversation_id uuid not null,
  platform text not null check (platform in ('facebook', 'instagram')),
  request_key uuid not null,
  content_sha256 text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
  status text not null default 'sending'
    check (status in ('sending', 'accepted', 'failed', 'unknown')),
  provider_message_id text,
  error_code text,
  -- Cleared when the account is deleted, also after a change of Workspace owner.
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint meta_reply_send_connection_fk
    foreign key (social_connection_id, workspace_id)
    references public.social_connections (id, workspace_id) on delete cascade,
  constraint meta_reply_send_conversation_fk
    foreign key (conversation_id, workspace_id)
    references public.conversations (id, workspace_id) on delete cascade,
  constraint meta_reply_send_request_key_unique unique (workspace_id, request_key)
);

-- Two parallel clicks with the same text: only one gets through.
create unique index meta_reply_send_requests_in_flight_idx
  on public.meta_reply_send_requests (conversation_id, content_sha256)
  where status = 'sending';
create index meta_reply_send_requests_recent_idx
  on public.meta_reply_send_requests (workspace_id, conversation_id, created_at desc);

alter table public.meta_reply_send_requests enable row level security;
alter table public.meta_reply_send_requests force row level security;
revoke all on table public.meta_reply_send_requests from public, anon, authenticated, service_role;
grant select, insert, update on table public.meta_reply_send_requests to service_role;

notify pgrst, 'reload schema';
commit;
