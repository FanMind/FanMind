# Workspace-Mitgliedschaft: zu weite Policy entfernt — 28. Dezember 2026

- Ziel: FanMind Production `drqkpdvtbbrrdwmtrodz`. Staging hatte die Policy nicht.
- Freigabe: Bernd, einmalig, über die Entscheidungskarte „Ja, Regel jetzt entfernen“ am 28. Dezember 2026. Sie galt nur für diese Policy und ist verbraucht.
- Befund: `workspace_members_insert_own_owner` erlaubte jedem angemeldeten Konto, sich mit bekannter Workspace-ID als `owner` in einen fremden Workspace einzutragen. Damit wären Kontakte und Nachrichten zugänglich gewesen. Der Befund stammt aus den Regeln und wurde in Production nicht ausprobiert.
- Ausgeführt: [genau diese Anweisung](../../docs/database/workspace_members_self_owner_policy_removal_20261228.sql), direkt per SQL über den verbundenen Supabase-Zugang, nicht über einen geschützten GitHub-Workflow. Es gibt keinen Eintrag in der Migrationshistorie.
- Readback: RLS aktiv. Auf `workspace_members` verbleiben `admin_crm_entitlement_boundary`, `workspace_members_insert_workspace_owner` und `workspace_members_select_own`. Kein `owner`-Eintrag weicht von `workspaces.owner_user_id` ab, und kein Workspace ist ohne passenden Eintrag.
- Test: `tests/workspace-billing-acl-pg17.cases.mjs` stellt den alten Zustand synthetisch nach, führt die Anweisung aus und prüft Ablehnung, weiter mögliche eigene Mitgliedschaft und Wiederholung.
- Offen: Eine Abnahme mit zwei echten Konten in Production gibt es nicht. Bei einer Wiederherstellung aus einem älteren Backup kommt die Policy zurück.
- Rückweg: `create policy workspace_members_insert_own_owner on public.workspace_members for insert to authenticated with check (auth.uid() = user_id and role = 'owner');` Das öffnet die Lücke wieder und braucht eine eigene Freigabe.
