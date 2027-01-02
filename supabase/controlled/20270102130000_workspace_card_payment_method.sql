begin;

-- Allow card payments for a package purchase. Production still permits only
-- none, manual_invoice and sepa_direct_debit, while the purchase stage stores
-- card. Applied only through the reviewed Production install path; changes no row.
do $precheck$
declare rule text;
begin
  select string_agg(pg_get_constraintdef(oid, true) || convalidated, '|') into rule from pg_constraint
   where conrelid = 'public.workspaces'::regclass and contype = 'c'
     and conkey @> array[(select attnum from pg_attribute
       where attrelid = 'public.workspaces'::regclass and attname = 'payment_collection_method')];
  if rule is null or rule not in (
    $rule$CHECK (payment_collection_method IS NULL OR (payment_collection_method = ANY (ARRAY['none'::text, 'manual_invoice'::text, 'sepa_direct_debit'::text])))true$rule$,
    $rule$CHECK (payment_collection_method IS NULL OR (payment_collection_method = ANY (ARRAY['none'::text, 'manual_invoice'::text, 'sepa_direct_debit'::text, 'card'::text])))true$rule$
  ) then
    raise exception 'workspace_payment_method_rule_unexpected';
  end if;
end $precheck$;

alter table public.workspaces
  drop constraint workspaces_payment_collection_method_check,
  add constraint workspaces_payment_collection_method_check check (
    payment_collection_method is null
    or payment_collection_method in ('none', 'manual_invoice', 'sepa_direct_debit', 'card')
  );

commit;
