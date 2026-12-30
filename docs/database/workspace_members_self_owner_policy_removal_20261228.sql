-- Ausgeführt am 28. Dezember 2026, einmalig, nur auf FanMind Production
-- (Projekt drqkpdvtbbrrdwmtrodz), nach ausdrücklicher Owner-Freigabe.
-- Staging hatte diese Policy nicht.
--
-- Nachweis der ausgeführten Anweisung, kein Rollout-Artefakt. Die Datei liegt
-- absichtlich nicht unter supabase/, weil es nichts mehr anzuwenden gibt und
-- kein Eintrag in der Migrationshistorie entstanden ist.
--
-- Die entfernte Policy verlangte nur auth.uid() = user_id und role = 'owner'.
-- Sie prüfte nicht, ob der Workspace dieser Person gehört. Permissive Policies
-- werden mit ODER verknüpft, deshalb half die strengere zweite Policy nicht.
--
-- Eine Datenbank aus einem früheren Backup enthält die Policy wieder. Dann ist
-- diese Anweisung nach eigener Freigabe erneut nötig.
do $$
begin
  set local lock_timeout = '5s';
  if (select count(*) from pg_policies where schemaname='public' and tablename='workspace_members' and policyname='workspace_members_insert_own_owner' and cmd='INSERT' and permissive='PERMISSIVE' and roles::text='{authenticated}' and with_check='((auth.uid() = user_id) AND (role = ''owner''::text))') <> 1 then
    raise exception 'unexpected_target_policy';
  end if;
  if (select count(*) from pg_policies where schemaname='public' and tablename='workspace_members' and policyname='workspace_members_insert_workspace_owner' and cmd='INSERT' and with_check like '%w.owner_user_id = auth.uid()%') <> 1 then
    raise exception 'owner_policy_missing';
  end if;
  drop policy workspace_members_insert_own_owner on public.workspace_members;
end $$;
