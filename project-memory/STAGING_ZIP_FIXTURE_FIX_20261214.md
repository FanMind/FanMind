# Staging-Deploy ZIP-Fixture-Fix – Stand 14.12.2026

- Fehlerbild: Deploy-Lauf 49295661906 (workflow_dispatch, main
  0a588cbc) stoppte vor jedem Build mit
  `STAGING_RELEASE_RECOVERY_ERROR=recovery_boundary`, weil
  `expected_current_release` leer war. Der Operator-erhaltende
  Main-Deploy verlangt die exakte alte Staging-SHA als Schutz.
  Die Automatik hatte denselben Stand zuvor als
  `AUTOMATIC_STAGING=DEFERRED_PROTECTED_CHANGE` zurückgestellt.
- Nachlauf: Korrigierter Deploy 49297378958 (expected c3746dc9)
  nahm den Snapshot, scheiterte dann in `test:operations` an
  genau einem von 2710 Tests: `spawnSync zip ENOENT` in
  `tests/creator-runtime-staging.test.mjs`. Der isolierte
  Staging-Runner besitzt kein `zip`-Binary. Der Snapshot wurde
  automatisch wiederhergestellt; Staging blieb auf c3746dc9.
- Fix (PR #1619): Die Test-Fixture baut ihr Stored-ZIP jetzt in
  reinem Node (CRC32 plus Local-/Central-Header) statt über das
  Host-`zip`. Archivinhalte, Pins und Loader-Verhalten sind
  unverändert. Gegenprobe mit Python `zipfile` (Bibliothek des
  Loaders): Einträge, Inhalte und CRC korrekt.
- Grenze: Nur Test-Code geändert. Kein Production-Zugriff,
  kein Workflow geändert. Staging-Neudeploy folgt nach Merge
  erneut nur mit exakter `expected_current_release`.
- Ergebnis 14.12.2026: PR #1619 gemergt (main `bc76d355`).
  Deploy-Lauf 49300073640 erfolgreich: Snapshot bereit,
  Host-Tests 2710 Tests mit 2692 grün, 0 Fehler, 18 übersprungen,
  danach `STAGING_RELEASE_COMMIT=bc76d355` und
  `RELEASE_ACCEPTED_SNAPSHOT_RETAINED`. Live-Beweis:
  `/api/version` meldet `bc76d355` mit `staging`, Health 7 von 7
  Pflichtkomponenten gesund (nur optionale `email_config`
  unbekannt), Smoke 14 Routen plus Produktwahrheit grün.
  Automatik-Lauf 49300626667 danach `ALREADY_CURRENT` grün:
  Dauerbetrieb erkennt den aktuellen Stand korrekt.
