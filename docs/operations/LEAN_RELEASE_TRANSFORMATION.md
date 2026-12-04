# Lean-Release für FanMind

Der eingefrorene Main-Commit `c7e1cf7d42359460b4e39135c3badc86c4b863f3`
ist der Rückkehrpunkt vor der Transformation. Die Implementierung liegt auf
`lean/fanmind-release-transform`. Die technische Pilot-Abnahme bleibt in
[#1258](https://github.com/FanMind/FanMind/issues/1258).

| Arbeit | Bisher | Mit dieser Änderung |
| --- | --- | --- |
| Reguläre Staging-Übernahme | Ein manueller Dispatch und Wiederholung der vier Quellprüfschritte Truth, Lint, Operations und Release Integrations auf Staging | Automatischer Dispatch für den zugelassenen Dateibereich. Ein geprüfter PR-Tree und der Browserlauf auf exakt Main liefern den vorhandenen Quellnachweis. Host-Preflight, Build, Version und Smoke bleiben Teil der Bereitstellung. |
| CI | 29 Fälle liefen sowohl im zuständigen Test als auch in einem zweiten Prozess | Jeder der 29 Fälle läuft einmal unter derselben geforderten CI- bzw. PostgreSQL-Umgebung. Berechtigungen, Jobs und Pflichtprüfungen bleiben gültig. |
| Regulärer Production-Dispatch | Vier Textwerte und zwei Schalter für die monatliche Variante | Ein Freigabewert bindet den Main-Kandidaten, den Production-Ausgangsstand, das Quellpaket und die vollständigen Planbytes. Der Root-Verifier ermittelt die geplante Konfiguration aus diesem Plan. |
| Capacity-Nachweise | Separate Prüfung derselben Restore-Merkmale und händische Übernahme von Backup-Prüfsummen | Ein geprüfter privater Backup-Beleg und ein gültiger isolierter Restore erzeugen den bestehenden Nachweis einmalig. Die nachfolgenden geschützten Schritte verwenden ihn innerhalb der vorhandenen Fristen. |
| Isolierter Restore | Host- und Ressourcenprüfung konnten vorab separat gestartet werden | Der reguläre Restore enthält diese Prüfungen bereits. Separate Diagnose-Dispatches bleiben bei abweichenden oder unbekannten Voraussetzungen verfügbar. |

## Ablauf und Grenzen

1. GitHub prüft den PR. Nach dem Merge verifiziert der Staging-Workflow den
   aktuellen geschützten Main-Commit, den identischen PR-Tree und die exakten
   Pflichtprüfungen. Auch die beiden Browser-Jobs auf Main müssen erfolgreich
   sein.
2. Der zulässige Staging-Webpfad prüft die Dateimodi und den vollständigen
   Unterschied vom tatsächlich installierten Commit. Er baut in einem
   separaten Verzeichnis und schaltet nach einem privaten Web-Snapshot um.
   Schlägt die Bereitstellung fehl, prüft die Rückfallroutine den privaten
   Beleg und stellt den früheren Webstand wieder her. Einzelheiten stehen
   im [Staging-Runbook](STAGING_PROVISIONING.md).
3. Für Production sammelt das bestehende Release-Werkzeug die erfolgreichen
   Prüfungen, den tatsächlichen Staging-Nachweis, Backup und Restore,
   SQL-Installations- oder Abwesenheitsbelege und die isolierte Generalprobe.
   Der Root-Verifier vergleicht den freigegebenen Wert mit dem geschützten
   Admission-Paket und dem tatsächlichen Plan. Neue geschützte Eingriffe
   außerhalb dieses Plans behalten ihre eigenen Freigaben.
4. Der [Monatsrelease](MONTHLY_PRODUCTION_RELEASE.md) verwendet weiterhin den
   geschützten Production-Ablauf mit isoliertem Kandidaten,
   Nachprüfung und Rückfall. Die erstmalige Aktualisierung des
   Root-Verifiers und die Installation der privaten Admission-Unterlagen
   sind geschützte Host-Eingriffe. Die einmalige Owner-Freigabe für den
   regulären Release erfolgt im bestehenden Production-Dispatch.
5. Die vorhandenen Backup-Timer bleiben bestehen. Die Vereinfachung
   verkürzt die Nachweiskette und ändert weder Aufbewahrungsfristen noch
   Sicherungsziele. Für den isolierten Hosted-Restore bleibt der bestehende
   GitHub-Reviewer erforderlich. Ein gültiger Restore-Nachweis kann
   innerhalb seiner bestehenden Frist erneut verwendet werden.

## Rückkehr

Vor dem Merge kann der Owner den Branch verwerfen und auf dem eingefrorenen
Main-Stand weiterarbeiten. Nach einem Merge erfolgt der Quellcode-Rückfall
per geprüftem Revert über die normale Branch Protection. Für einen
unterbrochenen automatischen Staging-Rollout wird der Beleg genau dieses
Laufs verwendet. Der bestehende Production-Rückfall bleibt an den installierten
Root-Verifier und den Release-Beleg gebunden.

Der vorhandene einmalige Staging-Backupauftrag auf `c3746dc9554e428e2229319258b1858266d6b982`
erfordert zuerst den gültigen isolierten Hosted-Restore. Erst danach kann der
erste geschützte Staging-Übergang die neuen Workflow- und Datenbankvoraussetzungen
aufnehmen. Die lokale Generalprobe und grüne Quellprüfungen sind keine
Laufzeitabnahme und erteilen keine Production-Freigabe.
