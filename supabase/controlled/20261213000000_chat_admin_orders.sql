-- CONTROLLED / UNAPPLIED: repository contract only. Never run from normal deploy.
-- ChatAdmin Kette 8-11: orders, settlement and media delivery grants.
-- Price is snapshotted on the order row; delivery requires a paid order.
-- Settlement invariant: model_minor + agency_minor = gross_minor
-- (agency 70 / model 30, Bernd rule; rounding remainder to the agency).
-- No payment, payout or auto-send here.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table if not exists public.chat_admin_orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  character_id uuid not null,
  fan_reference text not null check (char_length(btrim(fan_reference)) between 1 and 120),
  offer_id text not null check (char_length(btrim(offer_id)) between 1 and 80),
  offer_name text not null default '' check (char_length(offer_name) <= 200),
  status text not null default 'offen' check (status in ('offen','bezahlt')),
  price_minor bigint not null check (price_minor > 0),
  currency text not null check (currency in ('EUR','CHF','USD','GBP')),
  wish text check (wish is null or char_length(wish) <= 2000),
  delivery_hours integer check (delivery_hours is null or delivery_hours between 1 and 720),
  paid_at timestamptz,
  expires_at timestamptz,
  revoked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, character_id, id),
  constraint chat_admin_order_paid_at_required check (status <> 'bezahlt' or paid_at is not null),
  -- Fail-closed delete rule: no cascade. Deleting a character with orders
  -- is blocked until orders are handled by an explicit, approved process.
  foreign key (workspace_id, character_id) references public.chat_characters(workspace_id, id) on delete restrict
);

create table if not exists public.chat_admin_settlements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  currency text not null check (currency in ('EUR','CHF','USD','GBP')),
  gross_minor bigint not null check (gross_minor >= 0),
  model_minor bigint not null check (model_minor >= 0),
  agency_minor bigint not null check (agency_minor >= 0),
  settled_count integer not null check (settled_count >= 0),
  created_at timestamptz not null default now(),
  constraint chat_admin_settlement_sum check (model_minor + agency_minor = gross_minor),
  constraint chat_admin_settlement_split check (model_minor = (gross_minor * 30) / 100)
);

create table if not exists public.chat_admin_deliveries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  character_id uuid not null,
  order_id uuid not null,
  media_reference text not null check (char_length(btrim(media_reference)) between 1 and 200),
  expires_at timestamptz,
  revoked boolean not null default false,
  created_at timestamptz not null default now(),
  unique (workspace_id, character_id, id),
  foreign key (workspace_id, character_id, order_id) references public.chat_admin_orders(workspace_id, character_id, id) on delete restrict
);

alter table public.chat_admin_orders enable row level security;
alter table public.chat_admin_settlements enable row level security;
alter table public.chat_admin_deliveries enable row level security;

create policy chat_admin_orders_owner_all on public.chat_admin_orders for all to authenticated
  using (public.is_current_chat_admin_workspace(workspace_id))
  with check (public.is_current_chat_admin_workspace(workspace_id));
create policy chat_admin_settlements_owner_all on public.chat_admin_settlements for all to authenticated
  using (public.is_current_chat_admin_workspace(workspace_id))
  with check (public.is_current_chat_admin_workspace(workspace_id));
create policy chat_admin_deliveries_owner_all on public.chat_admin_deliveries for all to authenticated
  using (public.is_current_chat_admin_workspace(workspace_id))
  with check (public.is_current_chat_admin_workspace(workspace_id));

revoke all on table public.chat_admin_orders, public.chat_admin_settlements, public.chat_admin_deliveries from public, anon, authenticated, service_role;
-- Fail-closed delete rule: DELETE is granted to nobody. Removal requires a
-- separate approved deletion process; it is never a normal app capability.
grant select, insert, update on table public.chat_admin_orders, public.chat_admin_settlements, public.chat_admin_deliveries to authenticated;
grant select, insert, update on table public.chat_admin_orders, public.chat_admin_settlements, public.chat_admin_deliveries to service_role;

comment on table public.chat_admin_orders is 'ChatAdmin orders with frozen price snapshot; status offen/bezahlt; delivery blocked while offen.';
comment on table public.chat_admin_settlements is 'Aggregated settlement agency 70 / model 30; sum check enforces model+agency=gross; unpaid orders excluded by policy.';
comment on table public.chat_admin_deliveries is 'Media delivery grants; app policy requires paid, non-expired, non-revoked, same-workspace order.';

commit;
