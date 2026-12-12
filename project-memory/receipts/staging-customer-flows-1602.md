# Kundenabläufe für den Staging-Test · PR #1602

Der Kandidat für #1258 entfernt CSV-Kontaktimport und den alten Segmenteintrag aus Phase 15. Die manuelle Kontaktanlage und exakte Tagfilter bleiben erhalten. Die Filteränderung aus #1282 ist im Paket enthalten. Der Abgleich der offenen Roadmap umfasst damit 21 Einträge. Die generierte nächste Aktion bleibt unverändert.

Die neu formulierte Phase 13 beschreibt die Pakete 99, 199 und 312 sowie die Qualitätsstufen als geplant. Sie aktiviert keine Tarife. Die Registrierung der Tests ändert ausschließlich das Skript test:operations in package.json. Die Prüfsumme in der Capacity-Integrationsdatei wurde daran angepasst.

Sechs lokale Kundenabläufe mit synthetischen Konten und simulierten Diensten bestanden. Der lokale Test der Wiederherstellung einer Webversion bestätigt nur den Testaufbau. Abnahme auf Staging, Prüfung der E-Mail-Zustellung und fachliche Prüfung der aktualisierten Rechtstexte sind offen. Keine Bereitstellung oder Verkaufsfreigabe.
