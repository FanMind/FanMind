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
