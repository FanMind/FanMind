# Lokale Follow-up-Erinnerung (Entwurf, ausgeschaltet)

## Stand

Das Handy zeigt die Erinnerung selbst an: ohne FanMind-Server, ohne Push-API und ohne Push-Token. Die Funktion ist **aus** (`LOCAL_FOLLOWUP_REMINDERS_ENABLED = false` in `apps/mobile/src/lib/followupReminderPolicy.mjs`) und erst für die Zeit nach dem Start gedacht. Solange sie aus ist, gibt es keine Karte in den Einstellungen, keine Berechtigungsabfrage und keine geplante Erinnerung. Sie ist nicht auf einem Gerät geprüft.

## Was sie tut, wenn sie eingeschaltet ist

- Der Nutzer schaltet sie unter „Konto“ selbst ein. Erst dann fragt Android nach der Erlaubnis für Benachrichtigungen. Die Wahl gilt je Konto und wird beim Abmelden gelöscht.
- Höchstens eine Erinnerung je Tag um 9 Uhr Ortszeit, nur für Tage mit einem offenen Follow-up (`due_date`), für die nächsten 14 Tage. Follow-ups archivierter Fans zählen nicht.
- Neu geplant wird nach dem Laden des Workspace, beim erneuten Öffnen der App und nach dem Anlegen oder Abschließen eines Follow-ups. Ersetzt werden nur die eigenen Erinnerungen (Kennung `fanmind-local-followup:`).
- Beim Abmelden, Kontowechsel, Kontolöschen und Ausschalten werden alle eigenen entfernt.
- Titel und Text sind fest, ohne Namen, Grund, Handle oder Anzahl. Die Zusatzdaten enthalten nur den Typ und eine feste Platzhalter-Kennung. Antippen öffnet die Follow-up-Liste.

## Grenzen

- Die Uhrzeit ist ungefähr. Es gibt keine Berechtigung für exakte Alarme; Android darf die Anzeige um bis zu etwa eine Stunde und im Energiesparen weiter verschieben.
- Geplant wird mit dem zuletzt geladenen Stand. Was auf fanmind.ch geändert wird, kommt erst beim nächsten Öffnen der App an. Wer die App 14 Tage nicht öffnet, bekommt danach nichts mehr.
- Ist die App um 9 Uhr im Vordergrund, wird nichts angezeigt (es gibt keinen Vordergrund-Handler).
- Läuft die Anmeldung ab, während die App geschlossen ist, bleiben geplante Erinnerungen bis zum nächsten Öffnen bestehen.
- Wird der Schalter nach einer Version mit „ein“ wieder auf „aus“ gestellt, bleiben bereits geplante Erinnerungen bis zu 14 Tage bestehen. Dann muss diese Version sie einmal entfernen.

## Berechtigungen und Daten

`expo-notifications` ist schon eingebaut und bringt `POST_NOTIFICATIONS` und `RECEIVE_BOOT_COMPLETED` mit. Keine neue Berechtigung, keine neue Abhängigkeit, keine Änderung an `app.json`.

Für Googles Datensicherheitsformular müssen nur auf dem Gerät verarbeitete Daten nicht angegeben werden ([Google-Hilfe](https://support.google.com/googleplay/android-developer/answer/10787469)). Geladen werden Daten, die die App ohnehin liest. Voraussichtlich kommt keine neue Angabe dazu; vor dem Einschalten noch einmal prüfen.

## Vor dem Einschalten

1. Auf einem echten Handy prüfen: Einschalten, Erlaubnis ablehnen und erlauben, Anzeige auf dem Sperrbildschirm, Antippen bei geschlossener und offener App, Abmelden und Kontowechsel.
2. Handy neu starten und prüfen, ob die geplante Erinnerung noch kommt.
3. Mit Energiesparen und Akku-Optimierung des Herstellers prüfen.
4. Die Datenschutzerklärung prüfen: Passt der Text zu einer Erinnerung auf dem Gerät?
5. Die vorhandene Karte „Erinnerungen“ (Vormerken für Push, „noch keine Erinnerungen“) mit der neuen Karte abstimmen, damit sich beide nicht widersprechen.
