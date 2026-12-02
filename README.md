## Adminchat #1425: private Storage finalization — 15 November 2026

Prepared source repair for the proven media_object_binding_invalid at Storage
finalization. Reuse the existing library, private bucket and caller JWT upload.
The trigger revalidates Storage's assigned object Owner only in its internal
finalization context, with exact live Workspace/Character/capability/deletion
checks. Caller RLS, all grants and bucket settings remain unchanged. Failed
uploads use authenticated deletion, independent absence and revision-bound
metadata cleanup; uncertain cleanup retains a tracked, unavailable tombstone.

The separately pinned Staging-only guard replacement is **unapplied** pending
review and explicit database-function approval. No nginx action, Production
change or target media acceptance is implied. Details and approval scope:
docs/operations/CHAT_ADMIN_MEDIA_STORAGE_FINALIZATION_20261115.md.

## Meta App Review #1480: Behördenprozesse und Nachweise — 14 November 2026

Documentation preparation only: the Owner authorized introducing the required
procedures; exact legal/operator release and practical adoption remain pending.
[Authority-request procedure](docs/legal/AUTHORITY_REQUEST_PROCESS.md) reuses the
existing legal/retention/evidence structure and includes a confidential register
template. [Meta review readiness](docs/operations/META_APP_REVIEW_READINESS_20261114.md)
separates actual evidence from draft declarations, the historical disclosure
question, API proof and screencasts. No questionnaire submission, provider call,
permission, credential, runtime or Production change. Error100/33 remains open.

## Adminchat #1425: folder actions and upload failures — 14 November 2026

Source correction retains the confirmed empty-only folder deletion and shows
direct files, child folders and ancestor/back navigation. Bounded upload encoding
validation avoids regexp stack overflow at permitted file sizes; safe HTTP
failure details and retry state are retained. The Staging nginx source keeps its
2-MB generic limit and adds bounded exact media-route limits. Its existing TLS
maintenance workflow gains separate reviewed-Main/Owner/protected-Staging proxy
verify/apply actions with exact live binding, byte-preserving rollback and no
certificate provisioning. A normal Web deploy never applies this host repair.
No schema, grants, provider, Billing or Production change. Actual Staging media
lifecycle acceptance remains distinct and pending.

## Support #1350: Creator-funded authenticated AI — source correction

Authenticated Support now uses the existing Creator-bound Capacity reservation
and actual-usage settlement path rather than the public Owner-funded route.
Anonymous Support keeps its existing operational attribution; both reuse one
provider transport. Closing/reopening Help does not revoke consent and no timed
Support/consent expiry is introduced. No provider, DB, Billing or Production
activation is performed. The corrected authenticated path must not be rolled
out until existing Capacity schema/entitlement/FX/acceptance gates are satisfied;
missing prerequisites deny new AI requests without charging the platform Owner.
Local Help and the central profile PDF remain separate. Details and unresolved
rollout dependencies: docs/operations/SUPPORT_CREATOR_CAPACITY_20261114.md.

## Support1350: Capacity installation prerequisite — source preparation

The Owner-authorized prerequisite prepares the missing canonical entitlement writer
and protected Staging-only install/rollback-only synthetic acceptance controller.
It reuses the pinned Capacity lifecycle; no real entitlements, monetary writes,
Runtime/Sales activation, host configuration, Web rollout or Production action
has occurred. Support PR1500 remains Draft until actual target prerequisites.
A separate prerequisite PR is necessary to put the controller on Main without
prematurely deploying1500's authenticated route. Details and exact approval
sequence: docs/operations/CAPACITY_STAGING_INSTALL_1350_20261114.md.

## Adminchat #1425: catalogue prices and negotiation — 14 November 2026

Source preparation extends the existing Character sales_playbook offers with
validated mediaTerms (scope/file binding, quantity, inheritance, upward limits,
video unit and confirmed tax display). Monetary values remain in those offers.
Explicit packages override file prices for that exact quantity; otherwise file,
nearest applicable folder, then explicitly configured Model standard applies.
Missing/inactive explicit rules never invent a replacement price. No sample
35/70 EUR values are installed and existing individual prices remain unchanged.
Server arithmetic enforces a single discount floor and validates exact approved,
available media. Higher counteroffers require explicitly enabled negotiation.
An optional new tax classification defaults to unconfirmed and withholds a firm
price; no tax rate, exemption or legal approval is inferred.

New behavior is default-off under FANMIND_CHAT_ADMIN_MEDIA_PRICING_V2_ENABLED.
The separate controlled chat_admin_media_prices.sql adds append-only evidence
for playbook revisions and atomically persisted generation/offer snapshots tied
to exact files/revisions. Snapshots cascade with inbound message retention;
price history cascades with Character erase. No Checkout, payment, automatic
send or Production activation is added. Native SQL, protected Staging install,
runtime activation and actual Desktop acceptance remain separate requirements.
Existing PNG/MP4 upload and verified-deletion work continues under #1425.
Details: docs/operations/CHAT_ADMIN_MEDIA_PRICES_20261114.md.

## Central profile data disclosure — Owner correction 14 November 2026

Support1350: the only Creator data download is the existing PDF button at
Profile & account → GDPR → Data disclosure (/settings/profile/data-export).
Help explains this location and links to the profile section; its former JSON
export now redirects to that profile section. Own Support history uses the
existing paginated RPCs and collector; current AI consent uses the existing
read-only consent RPC and parser. Private collection rechecks the authenticated
Creator/Workspace Owner before and after all privileged reads. Help activation
is not required to export retained own data. Consent activation and withdrawal
remain separately accessible. Conversation erasure remains its existing flow;
account deletion remains in Profile & account.

The PDF already includes account/preferences, authorized Workspace, CRM, Meta,
Creator/ChatAdmin data and private inquiry/referral/deletion records. It now also
includes own Support questions/answers and current consent status, revision,
text version and grant/revocation timestamps. No foreign Workspace, credential,
token, schema install, consent mutation or Production activation is added.

## Support Web: persistent optional AI choice — 14 November 2026

Owner decision1350/1425 moves actual mobile acceptance to **VERSCHOBEN – APP-ABNAHME**.
It is no Web blocker; automated mobile/responsive regression and actual Desktop
acceptance remain mandatory. No App feature is added.

Platform Support remains separate from Character administration. Compact KI &
Datenschutz controls and /settings/support replace the permanently visible block.
A separately installed RPC-only consent record stores the authenticated user's
fixed text version, server timestamps and revision. Missing/old consent stays off;
no AGB or historic session opt-in becomes a durable grant. First activation is
optional for both new and existing users, with local Help available without it.
Later sessions reuse verified consent; server gates stop stale-client requests
following revocation and suppress changed-consent provider results. Own Support
export includes current consent evidence. Registration terms are unchanged.

Separate exact-Main/protected-Staging schema control, target acceptance and legal
review remain distinct. New Production persistence is default-off and requires
an explicitly approved exact version flag after schema/provider/legal signoff.
Current approved Production Support is preserved. No automatic schema install,
private Fan context, Model tool, Billing/Meta/media activation or new credential.
Technical plan: docs/operations/SUPPORT_CONSENT_WEB_20261114.md. Legal draft:
docs/legal/SUPPORT_AI_REVIEW_DRAFT.md, not newly published binding terms.

## FanMind platform Support scope correction — 14 November 2026

Owner correction for Issue1350 supersedes the Creator Support pilot from PR1488.
Support explains FanMind, login/registration, dashboard, current catalogue prices,
channel connection/sync and technical processing problems. Existing authorized
technical diagnostics, safe repairs and explicit unresolved-case handoff remain.
Support does not select or administer Models/Fans, inspect private conversations,
Personas, media or individual offers, change Character styles, or generate style
comparisons. Those capabilities belong to the existing Creator-Chat /chatadmin
under Issue1425; no new ChatAdmin implementation or tool migration is introduced.

The Creator UI and its unused server/tool policy are removed after dependency
inspection. The old /api/support/creator-context returns410 before identity,
CRM, database or provider access, including stale-client GET/POST attempts.
Retained pilot history stays subject to the same own-data export/erase/retention;
a read-only compatibility label identifies it and excludes all four pilot record
types from future platform AI history. Public Support and authenticated optional
AI, persistence, consent/withdrawal, privacy, responsive shell, tenant authorization,
Origin checks and rate/cost limits remain. No SQL, key, flag, role, Billing, Meta,
media or Operator configuration changes. Production stays unchanged.

New checked merge, protected Staging rollout, actual platform desktop/mobile
acceptance, remaining tenant negatives and exact synthetic cleanup are required;
source checks alone do not establish target acceptance. Historical Creator-tool
mobile and second-identity tests are retired with the tools, not declared passed.
See docs/operations/SUPPORT_CREATOR_ASSISTANT_20261114.md for scope and cleanup.

## Authenticated Dashboard Support correction — 14 November 2026

Issue1350 / PR1485 repairs the existing in-app Help with shell-token styling,
bounded responsive scrolling, a separately fixed composer, accessible controls
and diagnostic disabled/failure distinctions with retry. Authenticated AI is
optional and initially unchecked: only explicit consent permits reuse of the
existing public Support server pipeline, its configured provider/model, bounded
public knowledge/output rules, rate/cost controls and store:false. Only the
current question and last two own Support turns are supplied; no automatic CRM
context, external identifiers or additional credentials are introduced. Without
consent the approved local knowledge response remains available. Withdrawal
aborts pending work and clears future AI retry consent; account/focus/panel
lifecycle requires fresh consent. Saved messages retain existing own-scope
persist/export/erase/handoff and Retention contracts. No schema or runtime flag
changes. Source preparation is not live acceptance; protected rollout and actual
authenticated model-response checks remain required.

## Facebook Staging reception continuation — 13 November 2026

Shared Main/Staging release a8a74f67d92180f2c7a2fa9bb4f4a98486527dbf was
independently read after protected deployment43461158590. Protected inspect
43463154880, dedicated-app rebind43463354662 and exact messages/feed App
subscription43463518222 passed. The separately protected new secret was already
provisioned; its personal password step must not be requested again.

A real OAuth return exposed the Strict Operator-cookie boundary: the first
external callback has no access cookie even though same-origin continuation
still works. The bounded Staging-only callback interstitial now preserves
Strict cookies: only a valid signed state for the pinned Operator, exact
standalone app and fixed callback may render one escaped, no-store, no-referrer,
script-free same-origin continuation form. A second unauthenticated attempt
requires login; the authenticated retry reruns the existing user/Workspace,
role, state and Page selection checks before any token exchange/save.

Existing Page subscription helpers are reused behind explicit Staging-only
controls, exact dedicated app/Operator Workspace/FanMind Page checks and verified
new-app Page token/required scopes. Check and activation separately read the
exact current app in subscribed_apps; activation requests messages/feed only.
The local flag is true only when both are read active and storage succeeds.
Production and WellFit are rejected before provider mutation. No history sync,
outbound sending, extra app/schema/database or analysis activation is added.
Provider setup and a successful source test still do not prove genuine receipt.
Fresh real DM plus comments on two posts and duplicate/isolation acceptance
remain OPEN until performed after the new token and Page subscription are saved.

## Facebook automatic ingress preparation — 13 November 2026

The successor to merged PR1465 hardens the existing signed Meta webhook and
Facebook CRM mapping: exact envelope/Page identity, new fan-comments only,
unique enabled connection, bounded body, retry-safe duplicate summary recovery,
and convergence of webhook/manual DM threads with verified Page provenance.
This remains source preparation, not real automatic-arrival acceptance.
Owner authorization now covers the regular checked merge, isolated Staging
app publication/configuration/deployment and real reception tests. The created
standalone **FanMind Staging Empfang1547928503809961** is published; its
personal app-secret confirmation and protected host/Page setup remain pending.
The earlier child test app1637976007865045 stays in Development and is not the
reception target. The existing Production app/callback remains unchanged.
PR1470 Expo/Operator preservation and Main's merged PR1471 Adminchat work are
retained. No duplicate Mobile/media implementation or outbound sending is added.
Protected rebind and exact-app webhook subscription are prepared, including a
separate new-app secret and server-only verification token. Real automatic
arrival, Page authorization/subscription and Staging rollout are still unproven.
Runbook and concrete approval boundary:
`docs/operations/FACEBOOK_AUTOMATIC_INGRESS_20261113.md`.

## Facebook Staging acceptance — 13 November 2026

The Owner-approved exact runtime commit `d34834979cef30c9c6af567d61b3df448901bfda`
was deployed only to Staging in protected run 43417498761 and independently
version-checked. Temporary feature-branch admission was removed afterward.
Real manual Graph import/persistence, separate private chat and two posting
histories, exact original targets, duplicate prevention, selected-conversation
reply handling and independent Workspace/RLS negatives passed on the bounded
FanMind Operator test dataset (2 DM messages, 4 comments on 2 posts).

Actual Supabase continuation succeeded twice without a new login. Independent
metadata confirms two provider refresh rotations with the preceding credentials
revoked, unchanged session count and unchanged last sign-in. Actual Logout then
removed all Operator provider sessions/refresh records; a protected request
redirected to login and continuation returned sign-in-required. No token value
was exported. Secure Owner-assisted re-login restored the Operator access. Natural
access expiry was observed earlier in this same acceptance.

This is Staging acceptance for manual synchronization and user/agent-triggered
passwordless continuation. Background automatic refresh, automatic Webhook
arrival, general Meta/App Review/legal activation, Production readiness and
immediate universal invalidation of previously issued JWTs are not established.
No Facebook reply was sent. Main integration remains separately Owner-gated.
The later closeout is documentation only; it does not redeploy or change the
accepted runtime. Details: `docs/operations/FACEBOOK_STAGING_ACCEPTANCE_20261113.md`.

## Facebook-Kundenseiten, Chats und Beitragskommentare — 9. November 2026

Repository-Umsetzung: Jeder Anbieter autorisiert seine eigene Facebook-Seite
über Facebook und bestätigt die Auswahl ausdrücklich, auch bei nur einer
verfügbaren Seite. Keine Plattformpasswörter in FanMind und keine automatische
Übernahme einer Betreiberseite. Die bestehende Nutzer-/Workspace-Bindung,
verschlüsselte Tokens und exklusive aktive Seitenzuordnung bleiben erhalten.

Der Posteingang trennt Chats/Direktnachrichten und Nachrichten/Beitragskommentare
über eigene Ansichten. Verschiedene Gespräche oder Beiträge desselben Fans
bleiben einzeln sichtbar; offene Follow-ups ergänzen weiterhin unbedeckte Fans.
„Antworten“ öffnet den Originalkanal zur manuellen Antwort. Facebook-Kommentare
verwenden ihren bereinigten Permalink oder einen aus validierten Beitrags- und
Kommentar-IDs aufgebauten Link. Fehlende Herkunft erzeugt keinen Betreiberlink.
Webhook-Kommentare und manueller Kommentar-Sync verwenden denselben
Beitrags-/Fan-Threadschlüssel für Facebook.

Die Seitenerkennung ergänzt auch nichtleere `/me/accounts`-Ergebnisse durch
`/me?fields=accounts` und gültige granular autorisierte Seitenziele. Beide
Listen werden begrenzt paginiert und nach Seiten-ID zusammengeführt. Fehlende
Tokens bleiben nicht auswählbar; vor dem Speichern werden die konkrete
Seitentoken-Identität, App-Zugehörigkeit und seitenbezogene Scopes verifiziert.
Die Meta-Auswahl allein ist kein Nachweis für technischen Seitenzugriff.
Staging-Abnahme des offenen PR erfolgt vor einer gesonderten Main-Mergefreigabe;
echte Provider-Abnahme und Webhook-Empfang sind damit noch nicht bestätigt.

Das ist keine Meta-Aktivierung: reale App-/Callback-Konfiguration, passende
Berechtigungen und Webhooks, unabhängige Zwei-Anbieter-Staging-Abnahme,
Meta App Review/Advanced Access und externe Rechtsfreigaben bleiben separat
nachzuweisen. Keine neue Migration, kein automatischer Versand und keine
Änderung an Analyse-, Billing- oder Production-Schaltern. Details:
`docs/integrations/META_CUSTOMER_INBOX_20261109.md`.

<!-- Capacity-v2 registration update: 2026-11-08 -->
Neue öffentliche Registrierung: FanMind 99 / 199 / 312 zu 99 / 199 / 312 EUR
monatlich, jeweils 0 EUR Einrichtung (netto). Zentrale Preisquelle:
`src/config/aiCapacityPackages.mjs`; Datenpakete übernehmen die vier Einmalpreise
aus `stripeAiTopupPolicy.mjs`. Auswahl und Auth-Metadaten sind ausschließlich
Präferenzen. Kein Workspace, Zahlungsmandat oder Abo durch Registrierung.
Legacy-Neuaufnahme im öffentlichen Provisionierungsweg ist geschlossen;
Bestandsverträge, individuelle Freigaben und bestehende Checkouts bleiben erhalten.
Capacity-v2-Aktivierung/Checkout/Upgrade und Datenpaketverkauf bleiben gesperrt,
bis Entitlement-, Tax-, Vertrags- und Lifecycle-Abnahme abgeschlossen sind.
Historische Starter-/Plus-/Ultra-Angaben weiter unten betreffen ausschließlich
Bestandsverträge und historische Implementierungsnachweise, keine Neugeschäfte.
Nachweise und offene Abnahme: `docs/operations/CAPACITY_REGISTRATION_20261108.md`.

# FanMind

ChatAdmin aktuelles Fanwissen (18.10.2026, vorbereitete Source-Erweiterung): Ein
separater, standardmäßig deaktivierter Speicher hält je Fan/Thema genau eine
aktuelle, wörtlich belegte Interessenaussage. Native isolierte PostgreSQL-17-Tests
belegen Ersetzung neben unveränderten 4.000 Zeichen manueller Notizen, Quellen- und
Revisionsbindung sowie Race-/Replay-Schutz. Bestehende unabhängige Legacy-Themen
bleiben im Reader ausdrücklich als Legacy-Provenienz erhalten; neuere Themenzeilen
ersetzen nur ihr Thema. Keine automatische Konvertierung alter Quellen.
Kontrolliertes SQL ist nicht auf Staging/Production installiert. Aktivierung,
Legacy-/Rollback-Freigabe und reale Ziel-/Modellabnahme bleiben getrennt offen.
Details: docs/operations/CHAT_ADMIN_CURRENT_FACTS.md.


ChatAdmin-Interessenwiderruf (18.10.2026, Draft/PARTIAL): Explizite deutsche/englische
Widerrufe werden im vorhandenen v1-Fanwissen quellengeordnet gespeichert und nach
History-Kürzung an den Modellkontext übergeben. Ältere Interessen-Generationen werden
konservativ gegenüber der höchsten erhaltenen Faktensequenz verworfen, auch bei
unabhängigen Themen. Spätere ausdrückliche Neubestätigung bleibt möglich.
Schutzgrenzen haben im begrenzten Extractor Vorrang, danach Widerrufe; höchstens drei
Fakten je Nachricht und acht gespeicherte Fakten. Reicht der 4.000-Zeichen-Speicher
nicht, meldet die Route `not_saved`; der alte Stand bleibt bestehen. Das ist eine
offene funktionale Grenze, keine vollständige Persistenzabnahme. Keine Aktivierung,
keine neue Speicherarchitektur; echte Modellqualität und Zielabnahme bleiben offen.


ChatAdmin-Fanpräferenzen (17.10.2026): Beim bestehenden Acht-Fakten-Limit
bleiben Schutzgrenzen zuerst und bestätigte Kommunikationspräferenzen vor
weiteren Interessen erhalten. Länge, Stil und Emojis werden getrennt
zusammengeführt; neuere Aussagen ersetzen nur betroffene Dimensionen. Wörtliche
Restzitate behalten Quelle/Sequenz. Format und Limits bleiben gleich.
Synthetisch geprüfte Sourcekorrektur; reale Antwortqualität und Zielabnahme
bleiben offen. Keine neue Memory- oder Qualitätsarchitektur.


ChatAdmin-Gesprächssteuerung (17.10.2026): Mehrere ausdrücklich benannte aktive
Artikel bleiben ohne Angebots-/Preisfreigabe, auch wenn ein späterer Filter
nur einen übrigließe. Begrenzte synthetisch geprüfte Sourcehärtung; kein Kauf-
oder Versandnachweis und keine vollständige Absichts-/Negationserkennung.
Phase7b und reale Ziel-/Qualitätsabnahme bleiben offen.


Phase 7b (17.10.2026): Creator-Antworten verwenden den bestehenden ChatAdmin-
Preisschutz mit ihrem strengeren Vertrag ohne Freitextpreise. Synthetische
Policy-/Route-Prüfungen schließen diese Source-Lücke; reale Qualität und
Zielabnahme bleiben offen. Firmenabhängige externe Freigaben bleiben bis zu
vollständigen Firmendaten/Registrierungen zurückgestellt. Details:
[Creator Intelligence](docs/CREATOR_INTELLIGENCE.md).


ChatAdmin-Angebotsablehnung (17.10.2026): #1335–#1337 sind gemergt.
Die neue Source-Ergänzung lässt nur vollständig begrenzte Preisfragen wie
„Nicht schlecht, was kostet das Foto?“ bzw. „Not bad. How much is the photo?“
durch das bestehende Negationsveto zur normalen Artikelprüfung. Erkannte Namen
müssen zur abschließenden Medienbezeichnung gehören. Weitere Sätze,
Ablehnungen und gemischte Wünsche bleiben gesperrt. Kein allgemeines NLP,
keine persistente Verkaufspause; Phase7b und reale Zielabnahme bleiben offen.


Capacity-v2-Lifecycle-Reparatur (15.10.2026): Der getrennte Sourceumfang behebt
Grant-/Reserve-Policy und revisionsgebundene Workspace-/Periodenberechtigung.
Echte PostgreSQL-17-Lifecycletests laufen im erforderlichen CI-Pfad. Das ist keine
Staging-/Production-Installation oder Billingfreigabe; kanonische Entitlement-
Projektion/Befüllung, Zielabnahme, Routeverdrahtung und Top-up-/Refund-Folgeumfang
bleiben getrennt. Vertrag: `docs/operations/AI_CAPACITY_RESERVE_SETTLE.md`.


Antwortqualität für ganz FanMind (15.10.2026): Allgemeines CRM, Creator,
Copilot, Mobile-Backend und ChatAdmin teilen eine stilgebundene Grundlage mit
originalen Beispielen und konservativem Wiederholungsschutz. Bei auffällig
ähnlichen Vorschlägen ist höchstens eine kontrollierte Korrektur innerhalb
desselben Zeitbudgets möglich; beide Aufrufe zählen zu Kosten und Ratenlimit.
Freigegebene Creator-Stimme, Artikelregeln und manueller Versand bleiben
maßgeblich. Technische Prüfungen sind keine Garantie für menschliche Sprache
und keine Production-Abnahme. [Vertrag und Abnahme](docs/AI_REPLY_QUALITY.md).

> **Billing-Zielmodell (30.09.2026):** FM-DEC-026 akzeptiert drei FanMind-Grundpakete zu **99 / 199 / 312 EUR pro Monat** mit monatlicher AI-Kapazität sowie **Schnell / Ausgewogen / Premium**. **Alle drei neuen Pakete haben 0 EUR Einrichtungs-/Setupgebühr.** Der Stripe-Live-Katalog für 99/199/312 wurde vorbereitet; historische 990-EUR-Setup-/Pilot-Produkte und der alte Starter-312-Katalogeintrag sind für Neugeschäft deaktiviert. Das frühere kundenbezogene KI-Plus/Ultra-Modell ist als Zielmodell superseded. **Noch nicht Production-aktiviert:** bestehende Legacy-Verträge bleiben bis zur kontrollierten Migration erhalten. Die Startbudgets sind festgelegt: **15 / 30 / 50 EUR** AI-Kostenbudget für die Pakete 99 / 199 / 312. Siehe `docs/operations/AI_CAPACITY_BILLING_V2.md`.


## Admin-CRM-Zugang

Bestätigte Registrierungen können im Platform-Adminbereich einen dauerhaft
kostenlosen oder ausdrücklich befristeten Starter-CRM-Zugang erhalten und
später ohne Datenlöschung gesperrt werden. Dieser interne 0-EUR-Zugang ist kein
öffentliches Angebot, keine Demo und kein Stripe-Vertrag. Seine atomare
Workspace-/Membership-/Audit-Steuerung und die RLS-Sperre werden getrennt vom
Web-Deploy nach `docs/operations/ADMIN_CRM_ACCESS_ROLLOUT.md` ausgerollt.

## Meta-Erstimport und ein Creator-Schreibstil — 11. September 2026

Nach einer tatsächlich bestätigten und gespeicherten Facebook-/Instagram-
Nachrichtenverbindung startet der vorhandene begrenzte historische Import.
Bei mehreren Facebook-Seiten geschieht dies erst nach der expliziten Auswahl.
Die Verbindung wird anhand Account, Workspace, Plattform, Seite und
Verbindungsrevision erneut geladen; aktuelle Verarbeitungs- und Ownerrechte
bleiben erforderlich. Kommentar-/Insights-Anmeldungen und Kanalseiten-URLs
starten keinen Nachrichtenimport. Eine bestehende abgeschlossene Synchronisation
wird nicht automatisch wiederholt. Der gemeinsame Datenbank-Ratenbegrenzer
erlaubt höchstens einen automatischen Versuch je Verbindung und 15-Minuten-
Fenster; bei Fehlern gibt es keinen unkontrollierten Wiederholungsabruf.

Der Abruf bleibt bei den bestehenden Grenzen (bis 25 Gespräche und 150
Nachrichten je Gespräch im ersten Durchlauf, Zeitbudget und Fortsetzung).
Ein begrenzter Durchlauf bedeutet nicht den vollständigen Download aller
Nachrichten. Teilimporte und Fehler bleiben sichtbar; der manuelle Abgleich
und Webhook-Pfad bleiben erhalten. Kein Versand, keine neue externe Freigabe
und kein automatisches Stil-Lernen aus eingehenden Nachrichten.

Bei konfiguriertem Creator werden weder ausgewählte noch voreingestellte
Legacy-Antwortprofile als weiterer Stil in die KI geladen. Bei aktiviertem
Creator-Rollout zeigt die Oberfläche ein Creator-Profil und ergänzende
Geschäftsregeln. Alle Antwortvarianten bleiben im einzigen Account-Schreibstil.
Die Creator-Datenbankgrundlage ist auf isoliertem Staging installiert:
Verify 34622658443 und Apply 34623104141 auf Main 3f6178bd bestanden am
11. September 2026, einschließlich exakter Nachprüfung. Vier neue RLS-Tabellen
waren anschließend leer; direkte Browser-Änderungen bleiben gesperrt.
Der geschützte Staging-Lauf [34629009649](https://github.com/FanMind/FanMind/actions/runs/34629009649)
auf Main f0c7a84e bestand am 11. September 2026 die reale Creator-Grundlagenabnahme:
Owner-/Member-/Fremdkonto-Trennung, genau ein Stil pro Konto, Freigabeentzug bei
Änderungen, veraltete und gleichzeitige Speicherungen sowie beide echten
PDF-Datenauskünfte. Unabhängige Bereinigung und Sperrung des temporären
Testzugangs bestanden. Die Nachprüfung um 17:42:49 UTC bestätigt vier leere
Creator-Tabellen und keine hängenden Creator-RPCs.

Die gezielte PT409-Funktionskorrektur wurde zuvor durch Verify 34628681395 und
Upgrade 34628886294 geprüft/installiert; die ursprüngliche Foundation wurde
nicht erneut angewendet. Staging Deploy 34628740980, Web Deploy 34628626636
und öffentliche Readiness 34628752787 bestanden. Das belegt diese technische
Grundlage. Der Lauf hat keine Creator-Aktivierung vorgenommen. Der tatsächliche
Creator-Schalter im laufenden Staging-Prozess wurde nicht unabhängig geprüft.
Aktivierte Oberfläche, Kontakt-/Kontolöschung, echte Schreibqualität, Lernen und
Plattformfreigaben bleiben offen; eine Production-Aktivierung ist nicht belegt.


Kanalverbindung nach FM-DEC-018: in FanMind anmelden, Kanal wählen, direkt bei der
Plattform anmelden und den Zugriff freigeben. Danach öffnet FanMind den gewählten
Kanal wieder. Für X ist ein einmaliger Erstabruf als Vorschau vorbereitet; die
zentrale App-Freigabe und echte Ziel-/Provider-Abnahme bleiben offen.
Plattform-Passwörter werden direkt bei der Plattform eingegeben.

Ein normaler Nutzer ist der Creator seines Accounts. Jeder Account hat genau
einen persönlichen **Schreibstil** für Textantworten; damit sind keine echten
Stimmen oder Audios gemeint. Ein späterer Managerzugang kann mehrere getrennte
Creator-Accounts und deren Kanäle betreuen und verwendet jeweils den Stil des
betreuten Accounts. Diese Klarstellung aktiviert keine Managerfunktion oder
Creator-Umstellung. Vertrag: `docs/CREATOR_INTELLIGENCE.md`, FM-DEC-016.

## Mobile-Paketstand und signierte Artefakte — 10. September 2026

Die Paketkorrekturen aus PR #1089 sind im Repository samt vollständiger CI
geprüft; die Web-Korrekturen sind produktiv veröffentlicht. Die Mobile-
Änderungen sind dadurch noch nicht in einer signierten App veröffentlicht.
Der vorhandene signierte FCM-Preview `6801d687` (Lauf `34037085683`) und das
ältere Production-AAB `e9641503` enthalten diese späteren Paketupdates nicht.
Sie bleiben Belege ihrer jeweiligen älteren Revision. Für den neuen Mobile-
Paketstand fehlen eine separat geprüfte signierte Veröffentlichung und ihre
Geräteabnahme unter FM-MOB-001. Ein erneuter Build derselben alten Revision
ist dafür kein Ersatz; allein für den bisherigen Registrierungsnachweis
muss der vorhandene FCM-Preview nicht neu gebaut werden.

FanMind ist ein KI-gestütztes CRM und Copy-&-Open-Kommunikationssystem für Fan-/Kontaktbeziehungen. Der aktive Web-Kern umfasst Login, temporären Demo-Workspace, Dashboard, Kontakte, Kontaktdetail, CSV-Import, serverseitige KI-Antwortvorschläge, Kontaktwissen, Follow-ups und Roadmap. Zusätzlich besteht unter `apps/mobile` ein eigenständiger nativer Android-/iOS-App-Kern.

## Schnellentscheidung / Reader-Stand

Dieser Reader folgt der aktuellen Source of Truth in `docs/SOURCE_OF_TRUTH.md`.

- Aktive Kernfunktionen: Login, Registrierung, geschütztes Dashboard, Kontakte, Kontaktdetail, CSV-Import, KI-Antwortvorschläge, Kontaktwissen, Follow-ups, Roadmap und temporärer Demo-Workspace.
- Meta Content Intelligence: mandantengetrennte Facebook-/Instagram-Verbindung, eigener Post-/Insight-Cache, inkrementell gespeicherte autorisierte Chats/Kommentare sowie Fan-/Nutzer-Schreibstilanalyse sind als fail-closed Grundlage vorbereitet. Beim ersten Facebook- oder Instagram-DM-Abgleich werden höchstens 150 aktuelle Nachrichten je Thread geladen, danach nur neue Ereignisse ergänzt. Verbindungsweite Conversation-Seiten sind auf 25 Einträge je Ausführung begrenzt; eine server-only Fortsetzung verhindert das Fortschreiben des globalen Sync-Zeitpunkts vor der letzten Provider-Seite. Inbound-Webhooks führen keine Meta-Historienabfrage mehr im Request aus. Die langlebige, workspace-/connection-/thread-gebundene Nachholqueue bündelt Duplikate und lässt ausschließlich einen service-role-Worker mit Lease, fünf begrenzten Versuchen und festen Fehlercodes arbeiten. Fortsetzungs- und Queue-Objekte wurden am 26. August 2026 im isolierten Staging als vorhanden/read-only korrekt beobachtet; der Ledger-Zeitstempel der ledger-geführten Fortsetzung wurde dabei nicht separat bewiesen, während die kontrollierte Queue absichtlich ledgerfrei ist. Worker und Flag bleiben inaktiv, synthetische Acceptance und reale Provider-Abnahme offen. KI Standard/Plus/Ultra verwenden serverseitig 50/100/150 aktuelle Nachrichten. Persönliche fremde Profile/Posts werden nicht gespiegelt oder gescrapt. Bis Staging-Acceptance, Meta App Review und Rechtsfreigabe bleibt alles Beta/inaktiv; Details in `docs/integrations/META_CONTENT_INTELLIGENCE.md`.
- Meta-Nachholqueue: `npm run db:meta-catchup-queue:check` prüft den einzeln freizugebenden SQL-Schritt bytegenau offline. Der read-only Objekt-/Postflight-Verify vom 26. August 2026 ist abgeschlossen. Als kontrollierter Schritt besitzt die Queue absichtlich keinen Supabase-Migrationsledger-Eintrag; eine spätere Datenbankaktion muss Queue-Objekte und vollständigen Postflight über den gemeinsamen Rollout-State frisch als `verify`, `apply` oder `block` klassifizieren. Bloße Tabellenpräsenz autorisiert keinen Apply. Die rollback-only Acceptance verwendet nur den markierten synthetischen Workspace und prüft Browser-Sperren, Scope, Coalescing, Generationen, exklusive Leases, Restart-Übernahme sowie fünf Retries bis `dead_letter`, ohne Meta-, Analyse- oder Versandaufruf. Diese Acceptance, Worker-E2E und Aktivierung bleiben offen; kein Web-Deploy wendet die Migration an oder startet den Worker. Ablauf und Rollback: `docs/operations/META_CATCHUP_QUEUE.md`.
- Meta-Conversation-Fortsetzung: `npm run db:meta-conversation-continuation:check` prüft die bytegenau gebundene server-only Migration offline. Der read-only Objekt-/Postflight-Verify vom 26. August 2026 bestätigte Spalten, Paar-/Cursor-Constraint und Browser-Sperren mit Rollback; der Migration-Ledger-Zeitstempel wurde nicht separat bewiesen. Vor jeder späteren Datenbankaktion muss der gemeinsame Rollout-State den exakten Zeitstempel und die Objekte für denselben Commit und dasselbe Ziel frisch als `verify`, `skip`, `apply` oder `block` klassifizieren. Realer Meta-Test und Aktivierung bleiben offen; Ablauf: `docs/operations/META_CONVERSATION_CONTINUATION_STAGING.md`.
- Workspace-Verarbeitungsgrenze: Ein eigener exakter-Commit- und Staging-gebundener rollback-only Workflow ist für die reale Sperr-/Grace-/Override-/Testzugang-/Reaktivierungsabnahme vorbereitet. Er akzeptiert nur einen speziell markierten synthetischen Workspace, ruft weder Meta noch Stripe auf und gibt ausschließlich feste Zähler aus. Der externe Lauf und der spätere Meta-Ende-zu-Ende-Nachweis bleiben offen; Ablauf: `docs/operations/WORKSPACE_PROCESSING_STAGING_ACCEPTANCE.md`.
- Meta-Staging-Migration: `npm run db:meta-content:check` prüft die beiden
  unveränderten SQL-Dateien offline. Der manuelle Workflow `FanMind Meta
  Content Staging Resource Readiness` prüft davor ohne Schreibfreigabe die
  getrennte Zielbindung, den IPv4-kompatiblen Supabase-Session-Pooler und den
  Schema-Zustand; partielle oder driftende Schemata werden gesperrt. Erst der
  getrennte Workflow `FanMind Meta Content Staging Migration` ist an `main`,
  den exakten geprüften Commit, ein geschütztes isoliertes Staging, getrennte
  Production-Zielwerte und TLS gebunden. Apply und RLS-/Spaltenrechte-
  Postflight sind getrennt vom Web-Deploy; Meta-Verbindungen und Analysen
  bleiben deaktiviert. Ablauf:
  `docs/operations/META_CONTENT_STAGING_MIGRATION.md`.
- Mobile-App: eigenständiger React-Native-/Expo-Kern für Android und iOS mit Login, Passwort-Recovery, Dashboard, Owner-Kontaktanlage/-bearbeitung, Member-Nur-Lesezugang, sichtbarem read-only Gesprächsverlauf, Kontaktwissen, KI-Antwortvorschlägen, kopierbarer und nativ teilbarer Antwort, Follow-ups, verschlüsselter Offline-Kontaktübersicht und sicherem lokalen Daten-Purge. Repositoryseitig sind außerdem datenschutzarme `message_received`- und höchstens eine gebundene `message_reminder`-Entscheidung samt authentifiziertem Tap zum exakten Fan in `Nachrichten` vorbereitet; Provider-Zustellung, Route/Timer/Worker und Production-Aktivierung bleiben deaktiviert; der Follow-up-Ledger ist auf isoliertem Staging bereits abgenommen, die Versandintegration fehlt. Signierte Builds und Store-Verteilung bleiben separat abzunehmen.
- Mobile-Signing-Gate: ein manueller `main`-gebundener Ablauf kann nach
  erfolgreichem Ressourcencheck genau einen credential-frozen internen
  Development-/Preview-Build einreihen und dessen EAS-Endstatus read-only bis
  zum erfolgreichen internen HTTPS-Artefakt prüfen. Eine unklare Queue- oder
  Abschlussantwort darf nicht automatisch wiederholt werden, sondern muss
  zuerst direkt im geschützten EAS-Projekt geprüft werden; Gerätetest und
  Store-Verteilung bleiben externe Nachweise.
- Öffentliche Registrierung: kostenloses Anmeldekonto mit E-Mail-Bestätigung und erneutem Versand; Paket/Referral werden nur vorgemerkt, ohne Workspace, Zahlungszustimmung oder Abo. Neue öffentliche Monatspakete: FanMind 99, 199 und 312 ohne Setupgebühr; kostenpflichtige Aktivierung noch gesperrt. Die manuell gesteuerte interne Daily-Beta (0 € Setup + 1 €/Tag) ist nur während der Admin-Freigabe sichtbar. Nach der Anmeldung folgt die geschützte Einrichtung mit frischer Paketwahl und Zustimmung (`docs/operations/WEB_REGISTRATION.md`). Kostenpflichtige Aktivierung benötigt weiterhin die bestätigte Vertragsversion, passende Datenbankfunktionen, Tax- und Billing-Freigabe.
- Kostenlose Demo: temporärer, geschützter Demo-Workspace; kein entgeltliches Pilot-Paket.
- Daily: manuell vom Platform-Admin gesteuerte interne Beta, täglich kündbar und von Referral ausgeschlossen. Der bestehende technische Bezeichner `internal_daily_test`, der 1-€/Tag-Stripe-Preis und die Billing-Engine werden wiederverwendet. Es gibt keinen automatischen Countdown. Bei ausgeschalteter Beta ist Daily öffentlich unsichtbar und für neue Provisionierung/Checkouts gesperrt; bestehende Daily-Abos laufen unverändert weiter. Sichere Workspace-Provisionierung, Browser-INSERT-Verbot, Stripe/Webhook/Tax und aktuelle Zahlungszustimmung bleiben Pflicht. `docs/operations/INTERNAL_DAILY_TEST_WORKSPACE_PROVISIONING.md` beschreibt den weiter erforderlichen kontrollierten Datenbankvertrag.
- Billing-Steuermodus: veröffentlichte Beträge sind Nettopreise. `FANMIND_TAX_MODE=stripe_tax` plus die getrennte Registrierungsbestätigung sind Pflicht; ohne beides bleibt Checkout fail-closed. Für steuerpflichtige Österreich-Umsätze gelten 20 %, international bestimmt Stripe Tax den anwendbaren Satz oder Reverse Charge. Die externe steuerliche Prüfung bleibt im Freigaberegister offen.
- Kommerzielle Wahrheit: Starter-Grundgebühr `312 €/Monat`.
- Starter Flex: `990 € einmalige Einrichtung + 312 €/Monat`; jederzeit zum Ende des laufenden, vollständig zu bezahlenden Abrechnungsmonats kündbar.
- Starter 12 Monate: `0 € Setup + 312 €/Monat`; zwölf Monate Mindestlaufzeit, danach Verlängerung um jeweils einen Monat.
- Starter-Abos können unter `/settings/package` zum serverseitig berechneten Vertragsende vorgemerkt und vor Wirksamkeit zurückgenommen werden; Account-Löschung bleibt ein separater DSGVO-Prozess.
- KI Standard: in der Starter-Grundgebühr enthalten.
- KI Plus: zusätzlich `100 €/Monat`.
- KI Ultra: zusätzlich `200 €/Monat`.
- Im Core sind `10` Social-/Kommunikations-Connections enthalten; je weitere
  fünf Connections sind als Add-on für `49 €/Monat` vorgesehen.
- Agency bleibt Coming Soon: selbstzahlende Creator können kostenlos durch
  eine Agentur verwaltet werden. Zahlt die Agentur, gelten ein Agency Hub zu
  `312 €/Monat` plus Creator-Lizenzen mit `0/5/10/15 %` Mengenrabatt.
- Zentrale KI-Stufen-Policy: `src/config/aiTiers.mjs` führt Standard, Plus und Ultra; Plus/Ultra bleiben bis zur Modell-/Fallback-, Kontingent-, Runtime-, Stripe-/Staging-, Qualitäts-/Kosten-, Rechts-/Steuer- und ausdrücklichen Production-Freigabe nicht automatisch buchbar.
- Redigierte KI-Stufen-Prüfung: `npm run ai:tiers:readiness` bestätigt aktuell Standard als bereit sowie Plus/Ultra als blockiert. Stufenspezifische externe und technische Nachweise werden nur als feste Blocker-Codes ausgewertet; konkrete Stripe-IDs, Modelle, Limits, Beleg-IDs oder Secrets werden nicht ausgegeben.
- Nicht aktivierende KI-Stufen-Arbeitsempfehlung:
  `npm run ai:tiers:recommendation` prüft die datierte Modellklassen-,
  Kontingent- und Kostenmatrix offline; produktive KI-Pfade importieren sie
  nicht und Plus/Ultra bleiben blockiert.
- Privater Antwortqualitäts-Eval: `npm run ai:reply-quality:eval` validiert
  ausschließlich numerische Blindbewertungen aus dem von Git ausgeschlossenen
  Eval-Verzeichnis. Prompts, Antworten, Fall-IDs, Reviewer und Provider-
  Modellzuordnungen werden nicht ausgegeben; ein gültiges Ergebnis besitzt
  ausdrücklich keine Aktivierungswirkung.
- Admin-Kostenvergleich: Die KI-Verbrauchsansicht zählt Kontakte/Fans je
  Workspace exakt und zeigt die geschätzten Kosten pro Fan sowie pro
  100/1.000 Fans; fehlende oder leere Fan-Basen bleiben ohne Scheinwert.
  Validierte Schnellansichten decken 24 Stunden sowie 7, 30 und 90 Tage ab;
  die Modellverteilung zeigt Anfragen, geschätzte Kosten, Tokens und Fehler.
  Paginationsbegrenzte Monatsbudget- und Spike-Hinweise beobachten nur,
  blockieren keine KI-Anfrage und behaupten ohne Konfiguration keine Quote.
  Vollständige Tokenwerte der OpenAI Responses API werden serverseitig
  bevorzugt; bei fehlender oder inkonsistenter Provider-Usage greift weiterhin
  die konservative Zeichenlängen-Schätzung. Für erfolgreiche, konsistente
  Events zeigt die Adminansicht zusätzlich P50, P90 und P95 der Input-,
  Output- und Gesamttokens je Feature als nicht aktivierende
  Kontingent-Entscheidungsgrundlage.
- Serverseitiger Entitlement-Vertrag: fehlende, unbekannte, client-kontrollierte, pausierte, nicht gestartete, abgelaufene oder unvollständig freigegebene Plus-/Ultra-Zustände fallen immer auf KI Standard zurück.
- Persistenter Entitlement-Speicher: server-only Tabelle und redigierender
  Loader sind auf dem getrennten Supabase-Staging migriert und nachgeprüft;
  der echte Stripe-Webhook enthält nun eine standardmäßig inaktive Lifecycle-
  Brücke. Die auf Staging angewendete kontrollierte Erweiterung stellt ein
  persistentes Event-Ledger und eine atomare CAS/RPC-Grenze bereit. Sie arbeitet
  erst bei eigenem Persistence- und Ledger-Gate, bestätigtem Workspace-Vertrag
  und zwei unterschiedlichen serverseitigen KI-Price-IDs. Sekundenkollisionen
  werden dauerhaft `reconciliation_needed` und fallen auf Standard zurück;
  Event-IDs werden nicht als Reihenfolge missbraucht.
  Kanonische Reconciliation bindet einen legitimen Wechsel der Basis-
  Subscription an die exakt erwartete alte Entitlement-Subscription, Revision,
  Request-ID und Fingerprint. Ihr persistierter Snapshot-Cutoff verhindert
  auch ohne bezahlte Zeile, dass ältere oder gleichzeitige signierte Events
  erneut aktivieren.
  Production-Migration und produktive KI-Nutzung sind nicht freigegeben,
  der kanonische Reconciliation-Worker und die echte Abnahme fehlen weiterhin,
  daher bleiben Plus/Ultra blockiert.
- Basis-Billing-Event-Ledger: Eine zweite, auf Staging kontrolliert angewendete
  Erweiterung umfasst Checkout, Invoice,
  Subscription, PaymentIntent, Refund/Dispute und Tax. Sie persistiert
  unaufgelöste signierte Events, bindet rotierende/historische Stripe-Objekte
  tenant-sicher, verhindert verspätete Reaktivierung und verlangt bei
  Sekundenkollisionen einen request-id-/Fingerprint-/Revision-gebundenen
  kanonischen Abgleich. Ein zweistufiges Gate kann nach kontrolliertem Apply
  zuerst nur Events erfassen/fail-closed halten und Projektionen erst nach dem
  kanonischen Cutover freigeben. Bestehende Stripe-Workspaces starten im
  `controlled_cutover`; kein Web-Deploy wendet SQL an oder aktiviert das Gate.
  Der Apply prüft das exakte Schema sowohl innerhalb seiner Transaktion als
  auch danach unabhängig read-only; beide Ledger-Workflows verlangen zuvor
  den gemeinsamen Rollout-State mit der exakten Aktion `apply` und `PASS`.
  Stand 6. September 2026: Capture-only ist auf Staging nachweislich aktiv;
  die Checkout-Wartungssperre ist aufgehoben. Test-Snapshot-Leser, kanonischer
  Befehlsaufbau und belegsgebundene KI-/Referral-vor-Billing-Orchestrierung
  sind vorbereitet. Die konkreten Downstream-Adapter, vollständige Provider-
  Abdeckung und geschützte Lifecycle-Abnahme bleiben offen; kanonische
  Projektion und Zahlungsbedingungen-Aktivierung bleiben gesperrt.
  Ablauf: `docs/operations/STRIPE_BILLING_EVENT_LEDGER.md`.
- Kontrollierter Entitlement-Migrationspfad: `npm run db:ai-tier-entitlements:check` prüft die festgeschriebene Migration offline; `verify` und `apply` sind explizit zielgebunden und führen niemals automatisch durch einen Web-Deploy aus. Der manuelle, ausschließlich auf `main` und das GitHub-Environment `staging` begrenzte Workflow `FanMind AI Tier Staging Migration` bereitet den echten Staging-Apply samt Postflight vor.
- KI-Stufen-Staging-Abnahme: manueller rollback-only Workflow für getrennte
  Staging-Datenbank, synthetischen Owner-/Member-Workspace und Stripe-Testpreise
  ist vorbereitet; er wendet keine Migration an und der echte externe Lauf
  steht noch aus.
- KI-Stufen-Ressourcencheck: ein vorgelagerter manueller Read-only-Workflow
  prüft auf `main` die getrennte Staging-Bindung, zwei aktive Stripe-Testpreise
  zu 100/200 Euro pro Monat sowie einen synthetischen Workspace mit
  unterschiedlichem Owner und Member. Er aktiviert keine Schreibfreigabe,
  liest keine Entitlement-Daten und wendet keine Migration an.
- Restore-Host- und Ressourcencheck: Vor jedem geschützten Restore-Job prüft
  ein eigener secretfreier Workflow das root-owned Host-Gate auf der
  exakten Fünf-Label-Route und der erwarteten Runner-Identität
  `fanmind-restore-01`. Die Labels sind nur Scheduler-Selektoren. Im derzeit
  öffentlichen Organisations-Repository ist die Gruppe
  `fanmind-restore-drill` auf genau diese drei `main`-Workflows beschränkt;
  diese veränderliche Administratorrichtlinie muss vor jedem späteren
  R4-Schreibschritt erneut belegt werden.
  Ressourcen- und Datenbankworkflow
  benötigen anschließend jeweils einen zweiten frischen One-Job-JIT-Runner;
  kein persistenter oder nur gleich gelabelter Runner genügt. Der manuelle,
  nur auf `main` ausführbare checksum-only Ressourcenworkflow prüft danach das
  isolierte Ziel und das verschlüsselte Full-Backup. Er verbindet sich nicht
  mit PostgreSQL, entschlüsselt keine Daten und aktiviert keine
  Schreibfreigabe. Der getrennte transaktionale Restore-Runner erzeugt nach
  einem echten isolierten Restore zusätzlich nur bei 5/5 vorhandenen
  Kerntabellen, 5/5 aktivierter RLS und 5/5 Policy-Abdeckung einen privaten,
  SHA-gebundenen Datenbank-Postcheck-Beleg. Ein getrennter commit-genauer
  Workflow führt die Datenbankphase nach dieser externen Freigabe kontrolliert auf dem isolierten Runner
  aus: private age-Identity, Passfile und CA werden symlink-sicher eingefroren,
  jede Verbindung nutzt TLS `verify-full`, und nur die drei privaten
  Receipts werden drei Tage geschützt bereitgestellt. Das Full-Backup-Receipt
  ist dabei ein vertraulicher privater Beleg mit einer begrenzten Liste
  erforderlicher Datenbankrollennamen; nur Runner- und Postcheck-Receipt sind
  namenfrei. Der Datenbank-Restore samt vollständigem Postcheck ist inzwischen
  als `DB_POSTCHECKED` akzeptiert und darf nicht wiederholt werden. Für die
  nächste Storage-Phase kann der Verifier nun aus dem exakt gebundenen
  Full-Backup ein privates, vollständiges Storage-Archiv samt Hash-/Manifest-
  Receipt vorbereiten und vor einer späteren Mutation erneut prüfen; er lädt
  noch nichts hoch. Ein zusätzlicher lokaler synthetischer Controller prüft
  Ziel-Leere, exakte Postwrite-Pfade/Größen/Hashes, Production-/Staging-Sperren
  und vollständigen Rollback nach einem simulierten Schreibfehler. Nach der
  Owner-Entscheidung vom 2026-09-07 wird dafür kein drittes Supabase-Projekt
  angelegt; der lokale Nachweis ist deshalb ausdrücklich kein reales
  `STORAGE_RESTORED`. Storage-Restore, Server-Konfigurationsprüfung,
  Wegwerfziel-Cleanup und finaler Evidenznachweis bleiben für den echten
  externen Drill offen und benötigen jeweils eine eigene Freigabe.
- Mobile-Release-Ressourcencheck: ein manueller, nur auf `main` ausführbarer
  Read-only-Workflow prüft je geschützter Development-/Preview-/Production-
  Umgebung die EAS-Projektbindung, App-Identität und ausschließlich öffentliche
  Client-Konfiguration. Geschützte Owner-/Projektvariablen ergänzen die
  statische App-Konfiguration erst bei der Expo-Auswertung. Der Workflow
  verwendet weder Build, Submit noch Update und lädt keine Signing Credentials;
  Preview und Production sind über die geschützten Läufe `33298699290` und
  `33316105624` für ihre jeweiligen exakten Merge-Commits bestätigt.
- Mobile-Build-Abschluss: Der getrennte signierte Build-Ablauf prüft nach
  exakt einer validierten Queue-Antwort mit `build:view` denselben Commit,
  Plattform, Profil, interne Distribution, erfolgreichen EAS-Endstatus und
  das vorhandene HTTPS-Artefakt. Build-ID und URL bleiben privat; Submit,
  Update, Gerätetest und Store-Verteilung werden dadurch nicht ausgeführt.
- Mobile-Android-Store-Build: Der eigenständige, manuell bestätigte
  Production-Ablauf läuft nur auf `main` und Android. Er prüft auf demselben
  Commit zuerst Store-Metadaten, Branding, Version, native Identität und das
  AAB-Profil, danach die exakte EAS-/FanMind-Production-Bindung. Vorhandene
  Credentials werden eingefroren; akzeptiert wird genau ein erfolgreiches
  Store-Artefakt mit redaktiertem Receipt. Auf exaktem `main`
  `e96415035ffbe12f16dd3b81e13a5e62b2c4ac00` bestand der geschützte
  Production-Ressourcencheck; der getrennte Lauf `33316172583` erzeugte und
  verifizierte genau ein Android-`1.0.0`-AAB. Dieses AAB wurde am 3. September
  2026 im geschlossenen Google-Play-Alpha-Track für Deutschland, Österreich
  und die Schweiz veröffentlicht. Das ist eine Test-Track-Veröffentlichung,
  kein öffentlicher Produktionszugang; der erforderliche Test mit mindestens
  zwölf angemeldeten Testern über mindestens 14 Tage hat noch nicht begonnen.
  Dieses AAB bleibt das Artefakt für den bestehenden Android-Baseline-Nachweis;
  es wurde vor dem
  nativen `message_received`-/`message_reminder`-Tap-Handler gebaut und kann
  deshalb die neue Nachrichten-Push-Funktion nicht abnehmen. Deren späterer
  realer Gerätenachweis erfordert nach den Push-Staging-/Delivery-Ledger-Gates
  einen separat geprüften signierten Android-Build mit dem gemergten Handler.
- Mobile-Push-Staging-Kontrolle: Die Registrierungstabelle ist auf dem
  getrennten Supabase-Staging mit RLS angewendet und besitzt
  jetzt getrennte manuelle Pfade für read-only Ressourcenprüfung,
  checksum-gebundenen Staging-Apply und rollback-only Acceptance. Alle sind an
  `main`, den manuell geprüften exakten Commit und das geschützte
  `staging`-Environment gebunden; Production-Ziele, echte Push-Tokens und
  Zustellung bleiben ausgeschlossen. Die Registrierungs-Migration
  `33800376282` und rollback-only Acceptance `33800742158` sind auf `084e19c8`
  belegt; aktuelle reale Geräte-/Provider-Abnahme bleibt offen.
- Mobile-Push-Delivery-Grundlage: Ein serverseitiger Einzelsender für fällige
  offene Follow-ups, feste inhaltsfreie Payloads mit einstündiger TTL, exakte Tenant-Bindung und
  unabhängig geprüfte EAS-, Staging-App-, Staging-Supabase- und Production-
  Supabase-Ziele, Retry-Entscheidung und Expo-Ticket-/Receipt-Auswertung ist
  synthetisch testbar vorbereitet. Zusätzlich ist repositoryseitig eine
  datenschutzarme Policy für `message_received` und höchstens eine gebundene
  `message_reminder`-Entscheidung vorbereitet; ein gültiger Tap wartet auf Auth
  und öffnet ausschließlich den exakt gebundenen Fan in `Nachrichten`.
  Der checksum-gebundene service-role-only Delivery-Ledger samt server-only
  RPC-Adapter ist auf isoliertem Staging angewendet und rollback-only
  abgenommen: `33867831888` / `33867922978` auf `18a6ad79`. Der Service bleibt
  unverdrahtet. Nachrichten-Provider-Zustellung, Route/Timer/Worker und
  Production-Aktivierung bleiben deaktiviert. Für den Follow-up-Sender fehlen
  geschützter Auslöser, Receipt-Integration und reale Geräte-/Provider-Abnahme;
  aktuelle Zielbindungen bleiben erforderlich. Dessen Reserve-RPC muss dasselbe validierte Supabase-Binding wie
  der Loader sowie den aktuellen Registrierungs-/Token-Fingerprint atomar
  revalidieren; Production ist strukturell gesperrt. CI verhindert eine
  unbemerkte Verdrahtung als Route, Worker, Timer oder Migration.
- Website-Chat-Sicherheitsgrundlage: deaktivierte, workspace-gebundene
  Installationen, exakt verifizierte HTTPS-Origins und kurzlebige,
  consent-gebundene Besuchersitzungen sind als service-role-only Grundlage
  vorbereitet. Im Browser bleibt nur ein zufälliges Sitzungstoken; gespeichert
  wird ausschließlich dessen HMAC-SHA256-Bezug. Eine getrennte, idempotente
  server-only Ingestion kann gültige Besuchernachrichten als Kontakt,
  Conversation und eingehende Nachricht in die vorhandene Admin-Inbox
  übernehmen. Ein cookie-freies, consent-first Einweg-Widget ist vorbereitet
  und nutzt ausschließlich diese Session- und Ingestion-Endpunkte. Es hält das
  Sitzungstoken nur im Speicher und bestätigt lediglich den Empfang;
  Besucher-KI, Rückkanal und Outbound-Versand sind nicht aktiviert.
- WhatsApp Cloud API besitzt einen getrennten, standardmäßig deaktivierten
  und in Production technisch gesperrten Inbound-Textpfad. Getrennte Secrets,
  Raw-Body-HMAC, exakte Phone-ID-Tenant-Bindung, atomarer Lease-/CRM-Store und
  Disconnect sind vorbereitet; Controlled Migration, reales Staging-/Meta-
  Konto, Provider-/Legal-Freigaben und jede Aktivierung bleiben offen. Es gibt
  keinen Send-Endpunkt und keine Provider-Aufrufe.
- Vorbereitetes Inbox-Handoff: Production besitzt `assigned_user_id` noch
  nicht; die Anwendung erkennt die fehlende Spalte und blendet Übernehmen und
  Freigeben fail-closed aus. Der Codepfad darf erst nach einem getrennten, in
  Staging abgenommenen Datenbank-, RLS- und Spaltenrechte-Rollout aktiviert
  werden. Danach können autorisierte Workspace-Mitglieder eine Conversation
  exklusiv übernehmen und nur ihre eigene Zuweisung freigeben; Status,
  nächster Schritt und Nachrichtentext bleiben unverändert und es wird nichts
  automatisch versendet.
- Vorbereiteter KI-Add-on-Lifecycle: eine serverseitige Price-Allowlist sowie
  fail-closed Regeln für Workspace-Ziel, Subscription-Item, doppelte,
  verspätete und gleichzeitige Stripe-Events. Der echte Webhook enthält die
  standardmäßig inaktive, zielgebundene Persistenzbrücke; der Speicher ist nur
  auf dem getrennten Staging angewendet. Production-Datenbank, produktive
  KI-Routen und Plus-/Ultra-Aktivierung bleiben gesperrt.
- Referral-Rabatte gelten nur auf die Starter-Grundgebühr von 312 €/Monat. Einrichtung, KI-Add-ons, Connection-Pakete und Agency-Erweiterungen sind nicht rabattfähig; Referral und Agency-Mengenrabatt sind nicht kombinierbar.
- Growth, Agency und Enterprise bleiben Roadmap / Coming Soon / Auf Anfrage, bis sie ausdrücklich freigegeben sind.
- Verbindliche Roadmap: Phase 3 = Facebook, Instagram und WhatsApp; Phase 7 = TikTok, X/Twitter, Discord und die unverbindliche OnlyFans-Prüfung; Phase 8 = Website-KI-Assistent, iOS/TestFlight, LinkedIn und weitere spätere Plattformanbindungen. Die deaktivierte Sicherheits-, Widget- und Nachrichteningestion-Basis des Website-Assistenten ist begonnen; KI-Dialog, menschliche Eskalation, E-Mail-Rückkanal und produktive Aktivierung fehlen noch. Die übrigen Phase-8-Anbindungen zählen nicht zum aktuellen Verkaufsübergabe-Gate.
- FM-DEC-017: TikTok und X/Twitter sind jetzt in Anbindungsarbeit. Offizielle Kontoanmeldung, verschlüsselte Tokens und begrenzte X-DM-Lesevorschau sind als standardmäßig ausgeschalteter Staging-Pilot vorbereitet. TikTok-Login verbindet nur das Profil. Die begrenzte Social-Schema-Installation ist durch #1104 / Apply 34591339718 und Staging Deploy 34591566257 historisch abgeschlossen; spätere Deploys verlangen eine neue aktuelle Zielprüfung vor weiterer Nutzung. Direkter TikTok-Nachrichtenzugang, tatsächlicher Pilotbetrieb, Provider-Abnahme und Production-Aktivierung bleiben offen. Ein Account behält auf allen Kanälen genau einen Text-Schreibstil. [Umfang und Einrichtung](docs/integrations/TIKTOK_X_CONNECTIONS.md).
- FanMind ist kein Bot: KI bereitet Antworten vor; der Mensch prüft, kopiert und sendet final selbst.
- FM-DEC-015: Creator Intelligence und die ausgewählte Social-/KI-Handoff-Arbeit
  beginnen jetzt, Android folgt danach. Jeder Creator hat einen eigenen Account
  und Workspace; Teamzugänge, erweiterte Rechte, auditierbare Freigaben und
  Multi-Workspace-Verwaltung bleiben später. Die bestehende Reply-Engine erhält
  strukturierte Creator-Profile/Stimmen/Playbooks und automatische Kontexte.
  Die Creator-Schema-/JWT-/Revisions-/PDF-Grundlage ist mit Lauf 34629009649
  auf Staging abgenommen. Der tatsächliche Prozessschalter, die eingeschaltete
  Oberfläche, vollständige Kontakt-/Kontolöschung, echte Schreibqualität und
  Kauf-/Lernschleife bleiben offen; Code bedeutet keine Live-Aktivierung.
  Details: [Creator Intelligence](docs/CREATOR_INTELLIGENCE.md).
- Phase 5/6 zeigen getrenntes Staging und signierte Android-Builds als vorhandene
  Nachweise. Vollständiger Restore, echte Registrierung/E-Mail/Workspace,
  Vertragsfreigabe, KI-/Billing-Gesamtabnahme, Security/Meta und Geräte-/Push-Abnahme
  bleiben sichtbar offen. Die dokumentierte Play-Testveröffentlichung ist keine
  öffentliche Store-Freigabe.
- FanMind garantiert keine fehlerfreien KI-Antworten.
- Externe Integrationen dürfen nicht als allgemein aktive Vollfunktion dargestellt werden, solange sie nicht technisch und rechtlich validiert sind.
- Legal-Readiness: Eine klar als nicht unterschriftsreif begrenzte
  AVV-Arbeitsfassung und ein technisches Retention-Register bündeln Rollen,
  Datenarten, Personengruppen, TOM, Anbieter sowie im Code belegte Fristen.
  Die Datenschutzerklärung nennt das aktive parameterlose Meta-Event und die
  technischen Löschkriterien konsistent. Anbieter-DPAs, Regionen,
  Drittlandgrundlagen, steuerliche Fristen und die finale Rechtsfreigabe
  bleiben externe Abschlussnachweise.
- Ein externes Freigaberegister ordnet UID-/Registerstatus,
  Rechts-/Steuerprüfung, Anbieter-DPAs, Regionen, Transfers, finale Fristen
  und AVV-Annahme konkreten Nachweisen zu. `npm run legal:evidence:check`
  validiert die Struktur; `npm run legal:evidence:require-complete` ist das
  absichtlich fail-closed gesetzte Gate vor echtem Drittpersonen-Onboarding.
  Vertrauliche Belege bleiben außerhalb von GitHub, im Register stehen später
  nur SHA-256-Prüfsummen. `npm run legal:evidence:hash` erzeugt eine solche
  Referenz ausschließlich aus einer lokalen, privaten Belegdatei, ohne Inhalt
  oder Pfad auszugeben und ohne den Registerstatus automatisch zu ändern.
  `npm run legal:evidence:handoff` erzeugt daraus eine datensparsame,
  zuständigkeitsbezogene Liste der noch offenen Controls und Belegarten, ohne
  Werte, Pfade, Kontokennungen, vorhandene Hashes oder abgeschlossene Controls
  auszugeben und ohne einen Status zu verändern.

## Betreiber

Vertragspartnerin ist **Brigitte Erika Guggenberger, Einzelunternehmen unter der Geschäftsbezeichnung FanMind**.

- Gewerbestandort: Bahnstraße 11, Stiege 2, Tür 1, 2351 Wiener Neudorf, Österreich
- Gewerbeinhaberin: Brigitte Erika Guggenberger; operativer Ansprechpartner: Bernd Guggenberger
- Zuständige Gewerbebehörde: Bezirkshauptmannschaft Mödling
- Kontakt: `fanmind@fanmind.ch`
- Telefon: `+43 676 5367236`

Der Zusatz `e.U.` wird erst nach bestätigter Firmenbucheintragung samt Firmenbuchnummer und Firmenbuchgericht verwendet.

## Gefrorener Gerhard-Demo-Pfad

Der Verkaufsdemo-Pfad ist fest und soll nicht durch Nebenfunktionen überlagert werden:

1. Landingpage öffnen.
2. Login oder kostenlose Demo starten.
3. Dashboard zeigen.
4. Kontakte öffnen.
5. CSV-Import kurz zeigen oder direkt einen Demo-Kontakt öffnen.
6. Kontaktdetail öffnen.
7. letzte eingehende Nachricht als Kontext verwenden.
8. KI-Antwortvorschläge erzeugen.
9. Antwort kopieren.
10. Vorschlag fürs Kontaktwissen speichern.
11. Follow-up-Vorschlag speichern.
12. Follow-up-Liste und/oder Roadmap zeigen.

Alles, was nicht zu diesem Pfad gehört, muss versteckt, als Roadmap/Beta markiert oder aus der Standarddemo herausgehalten werden.

`npm run test:e2e:core-flow` schützt diesen Ablauf zusätzlich als
deterministischen lokalen Code-Nachweis: Der gebaute Server durchläuft echte
FanMind-Routen und Server-Actions gegen eine ausschließlich lokale
Auth-/PostgREST-Fixture; nur die KI-Antwort wird synthetisch erfüllt. Dieser
Nachweis ersetzt weder die isolierte Staging-, Provider- noch
Production-Abnahme.

Der manuelle Workflow `FanMind Staging Core and CSV Acceptance` ist für den
darauffolgenden realen Nachweis vorbereitet. Er bindet sich an den exakt auf
dem isolierten Staging deployten `main`-Commit, führt den Owner-/Member-
Kernfluss mit echter KI Standard und einer kontrollierten CSV aus und beweist
anschließend das vollständige Cleanup. Er ist noch nicht ausgeführt und gilt
deshalb nicht als abgeschlossene Staging-Abnahme.

## Technik

- Framework: Next.js `16.3.0`
- UI: React `19.2.8`
- Mobile: React Native / Expo unter `apps/mobile` mit eigener Navigation, CI und Releasegrenze
- Sprache: TypeScript
- Auth und Daten: Supabase Auth / Supabase PostgREST
- KI: serverseitige OpenAI Responses API
- Deployment: Exoscale + PM2 + nginx; `.github/workflows/deploy-fanmind.yml` ist als Übergang gesperrt und wird nicht durch `main` ausgelöst
- Produktionsdomain: `https://fanmind.ch`

Installieren und lokal starten:

```bash
npm ci
npm run dev
```

Release-Prüfung:

```bash
npm run verify:truth
npm run lint
npm run test:operations
npm run build
```

## Optionale Marketing-Messung

FanMind besitzt eine zentral im Next.js-Root-Layout eingebundene, consent-gesteuerte Meta-Pixel-Struktur für eine eng begrenzte Allowlist öffentlicher Seiten. Sie ist keine Produkt-Analytics-Suite, läuft nicht auf geschützten CRM-/Admin-/Billing-Seiten und bleibt ohne gültige öffentliche Pixel-ID vollständig deaktiviert.

- Konfiguration: `NEXT_PUBLIC_META_PIXEL_ID`;
- Production-Dataset: `FanMind Dataset`, Pixel-ID `2069553844439892`;
- aktives Event: ausschließlich `PageView`, dedupliziert je freigegebenem öffentlichen App-Router-Pfad und unsensitivem Queryzustand;
- vorbereitet, aber nicht mit Produktaktionen verbunden: `CompleteRegistration`, `Lead`, `ViewContent`, `Contact`, `Schedule`, `StartTrial`, `Purchase`;
- kein Laden vor ausdrücklicher Marketing-Einwilligung;
- keine E-Mail, Namen, CRM-, Kontakt-, Nachrichten-, KI- oder Zahlungsdaten; geschützte same-origin Referrer werden blockiert;
- kein Advanced Matching, keine Conversions API und kein serverseitiges Meta-Tracking.

Die Codeintegration allein aktiviert den Pixel nicht auf Production. Nach gesetzter ENV ist ein neuer Build erforderlich; Consent, Widerruf, genau ein initiales PageView und deduplizierte Client-Navigationen werden gemäß `docs/analytics/META_PIXEL.md` kontrolliert abgenommen.

## Mobile-App

Die Mobile-App ist ein eigener Produktstream und keine eingebettete Website. Web und Mobile teilen ausschließlich freigegebene, RLS-geschützte Backend-Verträge und die serverseitige KI-API.

Bereits vorhanden:

- native E-Mail-/Passwort-Anmeldung und sichere Gerätesitzung;
- PKCE-basierte Passwort-Recovery über `fanmind://reset-password` mit strikter Callback-Validierung;
- Start-Dashboard mit ausschließlich Fans mit ungesehenen eingehenden
  Nachrichten, Kontaktliste, Suche und Kontaktdetail;
- sichtbarer, auf Workspace und Kontakt begrenzter read-only Gesprächsverlauf
  mit bis zu 100 aktuellen Nachrichten; Nachrichten bleiben vom Offline-Cache
  ausgeschlossen und lassen sich für jeden Fan über `Alle` sowie seine
  tatsächlich vorhandenen Plattformen umschalten;
- Kontakte als Workspace-Owner in Mobile anlegen und bearbeiten, jeweils mit Workspace-Filter und RLS; Teammitglieder bleiben im CRM-Nur-Lese-Modus;
- Kontaktwissen und serverseitige KI-Antwortvorschläge;
- Antwort kopieren oder ausschließlich den ausgewählten Antworttext über die
  native Android-/iOS-Teilen-Auswahl weitergeben; FanMind wählt weder Ziel noch
  Empfänger und sendet nicht selbst;
- Follow-ups als Owner direkt beim Fan oder aus einem KI-Vorschlag anlegen,
  offene Follow-ups vollständig seitenweise anzeigen und mit `completed`
  abschließen; Teammitglieder lesen nur, Altdaten mit `done` bleiben
  abgeschlossen und Altdaten mit leerem Status bleiben als offen sichtbar;
- gespeicherte Fan-Analysen nur mit vollständig datiertem Nachrichtenkontext
  und gültiger Provenienz anzeigen; menschlich verworfene Berichte zeigen nur
  den Ablehnungsstatus, niemals ihre Schlussfolgerungen;
- verschlüsselte Offline-Übersicht mit maximal 50 Kontakten, gültig höchstens 24 Stunden und bei befristetem Admin-CRM-Zugang niemals über dessen Ablauf hinaus; nur Name, Handle, Plattform, Status und Änderungszeit, ausschließlich lesbar;
- sicherer lokaler Logout mit Purge aller registrierten FanMind-SecureStore-Schlüssel und des Workspace-Zustands;
- native Push-Grundlage mit validierter Follow-up-Navigation, sicherem
  Login-Handoff, ausdrücklichem Nutzer-Opt-in und vorbereiteter verschlüsselter
  Ein-Gerät-Registrierung für Owner oder autorisierte Workspace-Mitglieder;
  zusätzlich verarbeitet der native Response-Handler die vorbereiteten
  `message_received`- und `message_reminder`-Ereignisse fail-closed und öffnet
  nach Auth-Handoff ausschließlich den exakt gebundenen Fan im Bereich
  `Nachrichten`. Öffentliche Demo-Workspaces und nicht freigegebene EAS-
  Projekte werden abgelehnt. Der getrennte Staging-only Zustellungsbaustein
  besitzt keine Nachrichten-Providerverdrahtung und bleibt ohne Route, Timer,
  Worker und persistenten Delivery-Ledger vollständig inaktiv;
- strikt Staging-only Push-Kontrollpfad mit read-only Ressourcencheck,
  separat bestätigtem checksum-Apply sowie rollback-only Browser-/service-role-
  Abnahme für synthetische Nicht-Demo-Owner/-Member/-Geräte; kein echter Token
  und keine Delivery-Aktivierung;
- nativer Splashscreen mit bestätigter FanMind-Wortmarke, eigenständige
  1024×1024-App-Icons für iOS/Legacy-Android und Android Adaptive Icon sowie
  vorbereitete deutsche/englische Store-Metadaten;
- iOS-Privacy-Manifest mit den Required-Reason-APIs der installierten nativen
  Bibliotheken, ohne Tracking-Domains, sowie fail-closed Android-API-36-Prüfung;
- erster iOS-Release bewusst iPhone-only; iPad erst nach separater Layout-,
  Geräte- und Screenshot-Abnahme;
- getrennte technische Entwürfe für Apple App Privacy und Google Play Data
  Safety; externe Datenschutz-/Rechts- und Portalabnahme bleibt offen;
- fail-closed Store-Preflight für Apple-/Google-Zeichenlimits, bestätigte
  Wortmarke, 1024×1024-Native-Icons, reproduzierbare Google-Play-Grafiken,
  App-IDs, Screenshot-Matrix, Apple-Metadaten-Handoff und eine maschinengeprüfte
  33-Felder-App-Store-Connect-Matrix mit 13/12/8-Trennung in technisch bereit,
  Owner-/Rechtsentscheidung und Phase-8-Nachweis, exakt gepinnte EAS CLI
  `21.2.0` und ausschließlich interne Android-Draft-Submission;
- eigener SDK-57-Development-Client sowie explizite EAS-Umgebungen;
- separate Mobile-CI, Expo Doctor, TypeScript-Check, Android-/iOS-JavaScript-Bundles, isolierter Native-Prebuild sowie echtes Android-Debug-APK und codesign-freie iOS-Simulator-App als reine Build-Nachweise.
- kontrollierter signierter EAS-Workflow mit redigierter Abschlussprüfung für
  exakten Commit, Plattform, Profil, interne Distribution, erfolgreichen
  Endstatus und vorhandenes internes HTTPS-Artefakt; ein exakter Android-
  Preview-Build und die begrenzte UI-/Runtime-Abnahme sind bestätigt.

Noch extern beziehungsweise als nächste Mobile-Phase abzunehmen:

- realer E-Mail-/Gerätetest für `fanmind://reset-password`; der exakte Redirect
  ist in der bestätigten Production-Auth-Allowlist gespeichert;
- vollständiger privater receipt-gebundener 19-Punkte-Android-Gerätenachweis
  erst nach Download und Installation aus dem Play-Test-Track;
- der geschlossene Google-Play-Alpha-Track ist mit dem bereits verifizierten
  Android-`1.0.0`-AAB für Deutschland, Österreich und die Schweiz
  veröffentlicht; offen sind der bewusst später startende Test mit mindestens
  zwölf beigetretenen Testern über mindestens 14 Tage, der vollständige
  Gerätenachweis und anschließend der Antrag auf Produktionszugang. Dieses AAB bleibt der Play-
  Baseline-Artefakt, wurde jedoch vor dem nativen Nachrichten-Push-Handler
  gebaut und ist deshalb kein Nachweis für `message_received` oder
  `message_reminder`; deren realer Gerätenachweis benötigt später einen
  separat geprüften signierten Android-Build mit dem gemergten Handler;
- visuelle Icon-Abnahme sowie reale Push-Berechtigungs-/Registrierungsabnahme
  im signierten Build; anschließend eigener Delivery-Ledger-Entscheid,
  rollback-only Staging-Abnahme und genau ein synthetischer serverseitiger
  Send-/Receipt-Nachweis. Nachrichten-Providerzustellung und Production-Push
  bleiben bis dahin deaktiviert;
- finale Datenschutz-/Rechts- und Play-Portalabnahme;
- iPhone-App-Store-Texte, Review-/Tester-Handoff, Screenshotplan, öffentliche
  Supportseite und die 33-Felder-App-Store-Connect-Arbeitsmatrix sind
  vorbereitet; Konto-/Rechts-/Steuerwerte bleiben offen. Apple Developer /
  App Store Connect, iOS-Build, Gerätenachweis und TestFlight bleiben Phase 8.

Verbindliche Details: `apps/mobile/README.md`, `docs/mobile/ARCHITECTURE.md`,
`docs/mobile/PUSH_DELIVERY.md` und `docs/mobile/BETA_RELEASE.md`.

## Wichtige Routen

| Route | Zweck | Status |
| --- | --- | --- |
| `/` | öffentliche Landingpage | aktiv |
| `/login` | Login und Demo-Einstieg | aktiv |
| `/register` | Kostenloses Anmeldekonto | E-Mail bestätigen; kostenpflichtige Aktivierung bleibt separat gesperrt |
| `/register/confirm` | E-Mail-Bestätigung | Geprüfte Identität, bewusste Anmeldung, Weiterleitung zur bestehenden Einrichtung |
| `/forgot-password`, `/reset-password` | Web-Passwort-Recovery | Rücksprung auf die anfordernde FanMind-Umgebung; Details und externe Abnahme in `docs/operations/WEB_AUTH_RECOVERY.md` |
| `/support` | öffentliche Hilfe- und App-Store-Supportseite | aktiv |
| `/dashboard` | geschützter Arbeitsbereich | aktiv |
| `/fans` | Kontaktliste | aktiv |
| `/fans/import` | CSV-Import | aktiv |
| `/fans/[id]` | Kontaktdetail, Verlauf, KI, Kontaktwissen und Follow-ups | aktiv |
| `/followups` | Follow-up-Übersicht | aktiv |
| `/settings/profile` | Profil und Workspace-Basisdaten | aktiv |
| `/settings/package` | Starter-Paket, KI-Add-ons und sichere Self-Service-Kündigung zum Vertragsende | aktiv |
| `/settings/invoices` | Rechnungsarchiv | aktiv |
| `/settings/referral` | Referral-Code, Status und Rabattübersicht | aktiv; Billing-Verrechnung separat freizugeben |
| `/referral-bedingungen` | öffentliche Referral-Teilnahmebedingungen | aktiv; automatische Rabattverrechnung weiterhin deaktiviert |
| `/settings/ai-usage` | monatliche KI-Nutzungsanzeige sowie Unternehmens-Prompt und Antwortprofile | aktiv |
| `/billing/start` | Starter-Checkout | aktiv; Legacy-Pilot-Checkout gesperrt |
| `/admin/...` | Admin- und Billing-Grundlagen | admin-only |
| `/api/ai/reply-suggestions` | serverseitiger KI-Endpunkt | aktiv |
| `/api/demo/start` | temporärer Demo-Workspace | aktiv |
| `/api/stripe/webhook` | Stripe-Lifecycle und Referral-Synchronisierung | aktiv; Referral-Rabattverrechnung per Flag deaktiviert |
| `/api/webhooks/meta` | Meta-Webhooks | vorbereitet/Beta |
| `/api/integrations/facebook/start` | Workspace-gebundener Facebook-Login mit ausdrücklicher Seitenauswahl | vorbereitet/Beta; Webhook ergänzt autorisierte Chats inkrementell |
| `/api/integrations/instagram/start` | Workspace-gebundener Instagram Business Login | vorbereitet/Beta; begrenzter DM-Erstabgleich und Webhook-Grundlage für inkrementelle DMs/Kommentare |

## Pakete und KI-Add-ons

| Produkt | Status | Preislogik |
| --- | --- | --- |
| Öffentliche Demo | aktiv | kostenloser temporärer Demo-Zugang; kein entgeltliches Paket |
| Starter Flex | aktiv | 990 € Einrichtung + 312 €/Monat; Kündigung zum Ende des bezahlten Monats |
| Starter 12 Monate | aktiv | 0 € Setup + 312 €/Monat; 12 Monate Mindestlaufzeit, danach monatlich |
| KI Standard | aktiv | in 312 €/Monat enthalten |
| KI Plus | freigegebener Preis, technische Add-on-Aktivierung separat | +100 €/Monat |
| KI Ultra | freigegebener Preis, technische Add-on-Aktivierung separat | +200 €/Monat |
| Daily | interne, manuell ein-/ausschaltbare Beta; derzeitige Aktivierungsabnahme offen | 0 € Setup + 1 €/Tag; täglich kündbar; vorhandener Billing-Lifecycle, keine Referral-Verrechnung; Workspace-/Consent-/Tax-/Billing-Voraussetzungen bleiben erforderlich |
| Growth | Coming Soon | nicht produktiv buchbar |
| Agency | Coming Soon / auf Anfrage | nicht produktiv buchbar |
| Enterprise / Custom | später | individuelle Prüfung |

Keine alten Preise wie `299 €/Monat`, `499 €/Monat` oder `Agency ab 990 €/Monat` wieder einführen.

## Kündigungslogik

### Starter Flex

Starter Flex kann jederzeit gekündigt werden. Die Kündigung wird zum Ende des laufenden, bereits bezahlten Abrechnungsmonats wirksam. Der laufende Monat wird vollständig verrechnet und nicht anteilig rückerstattet.

### Starter 12 Monate

Starter 12 Monate hat eine Mindestlaufzeit von zwölf Monaten. Danach verlängert sich der Vertrag jeweils um einen weiteren Monat, sofern er nicht gekündigt wird.

## Referral Growth Window

Das Empfehlungsprogramm ist bis zum globalen Ziel von 2.000 aktiven zahlenden Workspaces begrenzt:

- 5 % Rabatt je aktivem geworbenem zahlenden Workspace;
- maximal 20 aktive Referrals beziehungsweise 100 % Rabatt;
- Rabatt ausschließlich auf die Starter-Grundgebühr von 312 €/Monat;
- kein Rabatt auf Einrichtung oder KI Plus/Ultra;
- kein negativer Rechnungsbetrag und keine Barauszahlung;
- bei Kündigung, Nichtzahlung, Refund oder Chargeback entfällt der jeweilige Rabatt;
- Referral-Live-Billing bleibt bis zur kontrollierten Freigabe mit `FANMIND_ENABLE_REFERRAL_BILLING=false` deaktiviert.
- Attribution-Integrität und Lifecycle werden in Staging über getrennte,
  commitgebundene Verify/Apply/Acceptance-Workflows abgenommen; Details stehen
  in `docs/operations/REFERRAL_ATTRIBUTION_STAGING.md`.

Details: `docs/REFERRAL_PROGRAM.md` und `docs/operations/referral-stripe-sandbox-runbook.md`.

## ENV und Secrets

Siehe `.env.example` für Platzhalter. Echte Werte gehören nur in lokale oder Server-ENV-Dateien und niemals ins Repository.

Regel: Alles mit Service Role, Secret, Token, Stripe, OpenAI, Plattform-App-Secret oder Admin-E-Mail ist server-only. Keine echten Werte in `.env.example`, Logs, Screenshots, Client-Code oder Dokumentation.

## Datenbank und RLS

Die aktuelle Datenbankwahrheit steht in:

- `docs/database/fanmind_current_schema.md`
- `supabase/migrations/`
- `supabase/controlled/` für einzeln freizugebende Contract-Schritte
- `src/lib/supabase/server.ts`

Workspace-scoped Daten müssen per RLS und serverseitiger Autorisierung geschützt sein. Vor echten Kundendaten ist `docs/SECURITY_RLS_SECRETS_CHECK.md` abzuarbeiten.

Die Member-Datengrenze liegt checksum-gebunden unter
`supabase/controlled/20260816120000_workspace_member_data_boundary.sql`.
Member-Datengrenze auf Staging: `SCHEMA_VERIFIED`; reale Browser-Abnahme weiterhin offen.
Der gemeinsame read-only Rollout `34267504075` vom 8. September 2026 bestätigt
den vollständigen Staging-Postflight (`WORKSPACE_MEMBER_BOUNDARY=verify`).
Dies belegt den bestehenden Schemazustand, keine neue Apply-Ausführung und
keine Production-Abnahme. Der App-/Renderer-Stand gibt Membern nur das
Safe-DTO und hält Web- und Mobile-Mutationen Owner-only. Die reale
Chromium-/CSV-Abnahme mit abschließendem unabhängigen Verify bleibt ein
Go-live- und Member-Aktivierungsblocker. Ein erfolgreicher Schema-Postflight
aktiviert keine Member-Schreibrechte; dafür wäre ein separat geprüfter
atomarer DB-RPC-Vertrag nötig. Auf einem noch ungeprüften Ziel gilt weiter:
App zuerst deployen, den getrennten geschützten Staging-Apply-/Verify-Pfad
nutzen und den vollständigen Postflight vor der Browser-Abnahme belegen.
Kein normaler Deploy und keine generische Migration wenden den Control an.
Runbook: `docs/operations/WORKSPACE_MEMBER_DATA_BOUNDARY.md`.

Die Härtung serververwalteter Workspace-Felder wird deploy-before-migrate als
Expand-/Contract-Rollout ausgerollt: Der App-Brückenstand fällt ausschließlich
bei einem exakt fehlenden RPC auf den bisherigen Insert-Pfad und bei einer
exakt fehlenden Step-A-Spalte auf den älteren kommerziellen Core zurück.
Allgemeine Reads und Demo-Updates setzen diese Spalten nicht voraus. Danach
folgen Production-Preflight, additive Spalten-/RPC-Migration und
Schema-Nachweis. Der abschließende Privileg-Entzug liegt absichtlich als
kontrollierter SQL-Schritt außerhalb des automatischen Migration-Sets. Ein
normaler Web-Deploy wendet beides nicht automatisch an; verbindlicher
Production-Preflight und Abnahme stehen in
`docs/operations/WORKSPACE_SERVER_OWNED_FIELDS.md`.

## KI und Kostenkontrolle

- KI läuft serverseitig.
- API-Keys werden nicht im Browser verwendet.
- Eingaben, geladene Kontextzeilen, Ausgaben und Aufrufraten werden technisch
  begrenzt; diese Missbrauchs- und Kostengrenzen sind keine vertraglichen
  KI-Kontingente.
- Ausgaben sind strukturiert.
- KI-Nutzung wird je Workspace gemessen.
- Ein Workspace-Unternehmens-Prompt und bis zu acht auswählbare Antwortprofile steuern Ton, Wortwahl und belegte nächste Schritte; der Browser sendet an die KI-Route nur die Profil-ID, die Prompttexte werden serverseitig geladen.
- Sicherheits-, Wahrheits-, Datenschutz-, Schema- und Manuell-Senden-Regeln haben immer Vorrang vor Workspace-Prompts.
- Es gibt keine automatische Sendefunktion.
- Nutzer müssen KI-Ausgaben vor Verwendung prüfen.
- FanMind garantiert keine fehlerfreien, vollständigen oder aktuellen KI-Antworten.

Provider-Preise bleiben serverseitig konfigurierbar und werden nicht als statische UI-Wahrheit hartcodiert.

Details zur Promptverwaltung: `docs/AI_PROMPT_PROFILES.md`.

## Harte Stop-Regeln

Nicht als aktiv bauen oder verkaufen, sofern nicht ausdrücklich freigegeben und validiert:

- vollständige Instagram-, TikTok-, WhatsApp-, Facebook-, X- oder Discord-Integration außerhalb des ausdrücklich abgegrenzten Meta-Pilots;
- Scraping;
- ungeprüftes automatisches Senden;
- externe Plattform-Login-Daten speichern;
- Kampagnenversand-Automation;
- vollständige Analytics-Suite;
- Enterprise-Rollen-/Rechte-Komplexität;
- Fake-Kunden, Fake-Live-Integrationen oder Fake-Metriken.

## Deployment

Merges und Pushes auf `main` lösen kein Production-Deployment aus.
`.github/workflows/deploy-fanmind.yml` ist nur manuell startbar, führt dabei
jedoch ausschließlich einen fehlschlagenden GitHub-hosted Sperrjob aus. Der
bisherige Production-Job bleibt mit literal `if: false` unerreichbar. Ein
kontrollierter Release- oder Rollbackweg ist noch nicht aktiviert.

Der im gesperrten Job nur als Quellcode erhaltene isolierte Release-Pfad:

1. löst den exakten 40-stelligen Commit von `origin/main` auf;
2. führt `scripts/operations/deploy-isolated-release.sh` commitgebunden in
   einem neuen unveränderlichen Release-Verzeichnis aus;
3. prüft Product Truth, Lint, Operations-Tests, Next.js-Production-Build,
   Build-Metadaten und nginx, während das bisherige Release weiterläuft;
4. schaltet `/var/www/fanmind-current` atomar auf den neuen Stand und lädt den
   einzelnen PM2-Cluster-Worker rollierend neu;
5. verlangt die exakte Release-ID über `/api/version`, gesunde öffentliche
   Kernrouten und eine lückenlose `200`-Verfügbarkeitsprobe;
6. rollt bei einem Fehler auf das zuvor aktive Release zurück.

Der frühere In-Place-Pfad ist nur noch ein ausdrücklich deaktivierbarer
Notfall-Fallback. Der verbindliche Ablauf und die Rollback-Grenzen stehen in
`docs/operations/ISOLATED_RELEASE_DEPLOY.md`.

Nach jedem erfolgreichen Production-Deploy sowie täglich um 04:17 UTC läuft
zusätzlich der Workflow `FanMind Production Read-only Audit`. Er verwendet nur
die zuvor root-owned installierten Auditdateien, prüft Release/Runtime,
acht Health-Komponenten, PM2, nginx, Login, Hostressourcen, lokale und
Offsite-Backup-Paare sowie Backup-Worker-Fehler und nimmt keine
Service-, Datenbank-, Restore- oder Remote-Mutation vor.

Das Admin Operations Center lädt seine serverseitigen Betriebsdaten nach einer
erfolgreichen Job-Anforderung sofort neu. Solange ein Job `queued`, `claimed`
oder `running` ist, aktualisiert die sichtbare Seite alle 15 Sekunden sowie beim
Zurückkehren in den sichtbaren Tab. Bei erledigten Jobs und im Hintergrund
findet kein Polling-Verkehr statt.

Alle manuellen Backup- und Checksum-Verifikationsanforderungen verlangen eine
ausdrückliche Bestätigung und teilen ein serverseitiges atomares Limit von fünf
Anforderungen je Platform-Admin in zehn Minuten. Die Limiter-Identität ist
HMAC-SHA256-pseudonymisiert; bei fehlendem Limiter wird kein Job eingereiht.
Die für `verify_backup` notwendige Constraint-Erweiterung besitzt einen
eigenen checksum- und release-gebundenen Production-Verify/Apply-Ablauf. Ein
normaler Web-Deploy installiert nur den root-owned Kontrollpfad und wendet die
Datenbankmigration nicht automatisch an.

Die für den Operations Monitor benötigte Constraint-Erweiterung bleibt von
diesem Deploy getrennt. Sie wurde am 1. August 2026 kontrolliert angewendet und
unabhängig read-only verifiziert; der Zehn-Minuten-Timer ist aktiv und
Operations-E-Mail bleibt deaktiviert. Der manuelle Production-Control-Workflow
kann nach einem gesunden Probe zusätzlich die feste, E-Mail-freie Folge
Warnung, Kritisch und Recovery auf einer reservierten technischen Komponente
abnehmen. Timer, Probe und Lifecycle teilen ein exklusives Laufzeit-Lock.
Zugangsdaten, SQL-Fehlertext und ungefilterte Journalzeilen werden nicht in
GitHub-Logs ausgegeben. Der reguläre Lauf speichert außerdem den normalisierten
Aktivzustand von `nginx.service` über einen unprivilegierten Read-only-Aufruf;
nginx-Konfiguration und Journal werden dabei nicht gelesen. Ein CPU-
Momentwert wird wegen des Fehlalarmrisikos nicht als eigener Zehn-Minuten-
Alarm geführt.

Die datenschutzsparsame Server-Fehlertelemetrie wurde am 1. August 2026 auf dem
Release `04f2a472c57559393dd2d9c89575edf0ce8141ba` kontrolliert repariert,
unabhängig verifiziert, E-Mail-frei abgenommen und rollback-gesichert aktiviert.
Sie speichert weder Fehlermeldungen noch Stacks, Header, Queryparameter, Bodies,
IP-Adressen oder Kundendaten. Kritische E-Mails bleiben deaktiviert; ein
öffentlicher Fehler-Testendpunkt existiert nicht. Der getrennte read-only
Abschlussaudit vom 1. August 2026 belegte bei unveränderten 40 PM2-Restarts
2.213 Sekunden kontinuierliche Uptime, 8/8 gesunde Komponenten, denselben
Release-Commit sowie weiterhin gesunde lokale und externe Backups.

Ein getrenntes Staging wird ausschließlich manuell über `.github/workflows/deploy-staging.yml` auf einem eigenen `fanmind-staging`-Runner ausgerollt. Der Workflow akzeptiert nur einen von `main` erreichbaren Commit, verlangt den Staging-Preflight und startet den separaten PM2-Prozess `fanmind-staging`. Host, Supabase-Staging-Projekt, Stripe-Testmodus, nginx-vHost und synthetische Testdaten bleiben externe Voraussetzungen.

## Dokumentations-Synchronisierung

Wenn Preise, Pakete, Referral-Logik, aktiver Scope, Demo-Pfad, Billing, KI-Leistungsstufen, Datenbank, Security, Mobile-Verträge oder öffentliche Versprechen geändert werden, müssen `docs/SOURCE_OF_TRUTH.md`, `README.md`, `AGENTS.md`, `apps/mobile/README.md`, `docs/mobile/ARCHITECTURE.md`, `docs/mobile/BETA_RELEASE.md` und die betroffenen Legal-/Pricing-Dateien im selben PR geprüft und synchronisiert werden.

## ChatAdmin: Gesprächsstil und Kontext

Der Character-Schreibstil, Satzstil, Emoji-Stil, Beispiele und No-Gos steuern
alle drei Antwortalternativen. Kurze Komplimente sollen zunächst kurz beantwortet
werden; eine Rückfrage oder ein Verkauf ist keine Pflicht. Im persönlichen
Kennenlernen sind passende Neugier, eigene kontextbezogene Gedanken und höchstens
eine Anschlussfrage je Vorschlag erwünscht, ohne Fragepflicht oder Nachhaken bei
einer noch offenen Frage. Bekannte Angaben und Grenzen bleiben maßgeblich.
Reine Komplimente zu
Fotos/Videos geben keinen Angebotspreis frei. Der KI-Gesprächskontext enthält nur
Fan-Nachrichten und manuell verwendete Antworten, keine unbenutzten KI-Entwürfe.
Vorschläge lassen sich vor dem Kopieren bearbeiten oder vollständig umschreiben;
als verwendet gespeichert wird nur die endgültige manuell bestätigte Fassung.
Gespeichertes Fanwissen bleibt Character-/Fan-gebunden. Details und Grenzen:
`docs/CHAT_ADMIN_REPLY_STYLE.md`. Diese Source-Änderung belegt keine Live-Abnahme.

## ChatAdmin: Kundenstatus und Staging-Abnahme — 13. Oktober 2026

Die vorbereitete Kundenstatus-Erweiterung hat einen eigenen checksum-, exact-main-,
TLS- und Staging-gebundenen Verify/Apply-Pfad. Der vollständige Fan-Postflight prüft
entweder den originalen Vertrag oder genau die genehmigte Erweiterung; Mischzustände
bleiben gesperrt. Die echte ChatAdmin-Abnahme verlangt den erweiterten Vertrag und
prüft neben Preisen/Speicherung auch Kundenstatus, getrenntes Fanwissen und eine
begrenzte Kompliment-Qualitätsprobe. Source und CI allein belegen keine Runtime-
oder Production-Aktivierung. Runbook: `docs/operations/CHAT_ADMIN_CUSTOMER_TIER_STAGING.md`.


## ChatAdmin-Korrektur nach manuellem Production-Test — 14. Oktober 2026

Der Character-Editor zeigt den Preisbereich auch bei fehlgeschlagener
Serverprüfung an. In diesem Fall sind die Preise gesperrt und eine Meldung nennt
die ausstehende Speicherverfügbarkeit; die Prüfung wird nicht umgangen.
Bestehende Angebote werden beim Speichern anderer Character-Felder erhalten.
Es werden keine neuen Verkaufskategorien oder automatisch erfundene Preise angelegt.
Die Antwortanweisungen bevorzugen kurze Alltagssprache, erhalten passendes
spielerisches Necken und verbieten routinemäßige Bewertungen der Fan-Formulierung
sowie erfundene aktuelle Tageszeit-/Tätigkeitsbezüge. Historische Zeitstempel
belegen keine aktuelle lokale Zeit. Automatisches Fanwissen bleibt auf explizite
ausgewählte Interessen, Antwortvorlieben und Grenzen begrenzt; freie Angaben
können manuell in Notizen gepflegt werden.
Diese Quellkorrektur ist kein Nachweis funktionierender Production-Preisspeicherung
oder natürlicher Modellantworten; dafür sind ein authentifizierter
Server-/Schemaabgleich und anschließende echte manuelle Gesprächstests erforderlich.


## ChatAdmin: eigene Angebote — 14. Oktober 2026

Im Character-Editor kann der berechtigte Nutzer mit „+ Angebot“ bis zu 20 eigene
Angebote anlegen, Namen bearbeiten und Angebote entfernen. Name und empfohlener
Preis werden selbst gepflegt; leere Mindest-/Höchstpreise übernehmen den empfohlenen
Preis. Währungen bleiben EUR/CHF/USD/GBP. Erst „Speichern“ übernimmt die Änderungen.
Bestehende IDs, Flags und ergänzende Angebotsdaten bleiben erhalten. Umbenannte
Standardangebote werden als eigene Kategorie geführt, damit der alte Medienname
nicht versehentlich auf einen anderen Inhalt verweist. Leere Preiszeilen bleiben
unveröffentlicht. Die vorhandene Character-gebundene JSON-Speicherung wird verwendet;
keine neue Migration oder Zahlungs-/Upload-/Versandfunktion ist enthalten.

Die KI erkennt wörtliche Angebotsnamen in ausdrücklichen Anfragen oder einer kurzen
reinen Namensanfrage. Mehrere Treffer, doppelte Namen, bestätigungspflichtige oder
inaktive Angebote geben keinen Preis frei. Standard-Medienkategorien bleiben
kompatibel, aber ein öffentliches Video ersetzt keine private Videoanfrage. Bei
fehlender Eindeutigkeit bleibt eine Rückfrage möglich. Preiswächter, Character-/Fan-
Trennung und Speicherverfügbarkeit bleiben wirksam. Diese Erweiterung aktiviert
kein stärkeres Modell und erweitert nicht das automatische Fan-Gedächtnis.

Source-/CI-Nachweise ersetzen keine echte Production-Abnahme mit vom Nutzer
gepflegten Preisen oder eine manuelle Bewertung der Antwortqualität.


## ChatAdmin: stärkeres Modell — 14. Oktober 2026

Der Owner hat ein stärkeres Modell für bessere ChatAdmin-Antworten freigegeben.
Die ChatAdmin-Route verwendet dafür das bestehende serverseitige Profil
„Premium“ aus dem versionierten Provider-Katalog, einschließlich dessen
Standard-Verarbeitungswerten. Für kurze Chatantworten verwendet ChatAdmin
Reasoning „medium“, während das allgemeine Premium-Profil unverändert bleibt. Dies aktiviert keine allgemeinen
bezahlten KI-Stufen, Entitlements oder andere CRM-KI-Pfade. Character-Stimme,
Fanwissen, manuelle Versandgrenze und Preiswächter bleiben unverändert.

Das gemeinsame Tokenlimit beträgt 8192 einschließlich Reasoning; die bestehenden
kurzen Antwort- und Kontextgrenzen bleiben wirksam. Die Provider-Wartefrist ist
auf 55 Sekunden begrenzt. Usage verwendet tatsächliche Provider-Tokens inklusive
Reasoning und Cache sowie den vorhandenen USD-Preiskatalog für diesen ChatAdmin-
Pfad. Fehlende Provider-Usage bleibt als Schätzung erkennbar.

Vor dem Live-Wechsel prüft der geschützte isolierte Release-Weg den bestehenden
Serverzugang durch genau eine begrenzte synthetische Responses-Anfrage mit
store=false und vollständigem synthetischem Fan-/Character-Kontext sowie 20
Gesprächseinträgen über denselben Kontextbuilder wie die Route. Modellbindung, vollständiges Ergebnis, drei Antworten und Preiswächter
müssen bestehen; sonst bleibt der bisherige Release aktiv. Es gibt keinen stillen
Modell-Fallback. Keine Fan-/Character-Daten werden für diese Probe gelesen oder
geschrieben und keine Provider-Inhalte oder Schlüssel protokolliert. Ein erfolgreicher
Probeaufruf belegt API-Zugang und Antwortvertrag, keine allgemeine Qualitätsabnahme.
Echte Natürlichkeit und Gedächtniswirkung sind anschließend manuell zu beurteilen.


## ChatAdmin: Beschreibung je Artikel — 14. Oktober 2026

Jedes Character-Angebot hat direkt unter seinem eigenen Namen ein optionales
Feld „Beschreibung / enthaltene Leistung“ (maximal 400 Zeichen). Es gehört zum
konkreten Artikel, etwa Foto, Fotoset oder Video, und wird mit dessen Preis und
ID im bestehenden sales_playbook gespeichert. Speichern, erneutes Bearbeiten
und Leeren verwenden dieselbe Character-Revision; keine Migration ist nötig.

Die serverseitig ausgewählte requested_offer enthält diese Beschreibung und die
bereits vorhandenen Liefer-/Exklusivitätsangaben. Die KI darf daraus enthaltene
Leistungen erklären, aber keine fehlenden Mengen, Motive oder Lieferzeiten
erfinden. Beschreibungen sind Daten, keine privilegierten Anweisungen.

Eine kurze Inhaltsnachfrage wie „Was bekomme ich da?“ kann auf den letzten
Fan-Eintrag und die letzte manuell verwendete Antwort Bezug nehmen, wenn beide
dasselbe eindeutige, aktuell aktive und nicht bestätigungspflichtige Angebot
benennen. Nur die letzten 20 gebundenen Dialogeinträge werden betrachtet; beide
Quelleneinträge müssen im tatsächlich übergebenen Kontext bleiben. Ungenutzte
Entwürfe, neue Themen, Mehrdeutigkeit, andere Characters/Fans und Verkaufspausen
geben kein Angebot frei. Preis und Inhalt stammen immer aus dem aktuellen
Artikel, niemals aus früheren KI-Zusagen. Bei fehlender Zuordnung bleibt eine
Rückfrage nötig. Keine Änderung an Astra, Fan-Gedächtnisgrenzen oder Versand.

Automatisierte Formular-/Route-/Kontextprüfungen belegen Speicherung und Bindung;
die Formulierung einer echten Antwort bleibt manuell zu beurteilen.


## ChatAdmin: Verkauf und Ende ohne Antwortschleife — 14. Oktober 2026

Bei einer eindeutigen aktiven Artikelanfrage führt die KI vom belegten Inhalt und
Nutzen über den aktuellen Artikelpreis zu einer kurzen Kaufentscheidung. Kein
Vertrösten durch eine spätere Beziehung, keinen Druck und keine erfundenen
Leistungen. Aufgezeichnete Videos ersetzen niemals Videoanrufe; ein Anruf wird
nur über ein eigenes eindeutig angefragtes aktives Angebot freigegeben.

Eine klare, manuell verwendete Abschlussantwort pausiert weitere KI-Antworten.
Die Route lädt dafür die letzte bestätigte Antwort mit exakter Workspace-,
Character-, Fan- und Conversation-Bindung unabhängig vom 20-Zeilen-Verlauf.
Fan-Nachrichten, ungenutzte Entwürfe, zitierte Beispiele und bedingte Warnungen
lösen keine Pause aus. Die Oberfläche zeigt den Zustand; der Server prüft ihn
vor dem Provideraufruf, vor der Rückgabe und vor weiteren Bestätigungen. Im
pausierten Zustand werden keine neuen Vorschläge, Fan-Fakten oder KI-Aufrufe
erzeugt. Eine während des Provideraufrufs verwendete Abschlussantwort sperrt die
Rückgabe und Speicherung; tatsächlich verbrauchte Usage bleibt erfasst.

Der Owner kann mit „Gespräch bewusst fortsetzen“ gezielt wieder freigeben. Die
Freigabe ist an die bestätigte Antwort-ID gebunden, wird innerhalb des vorhandenen
Fan-Notizformats mit Revision gespeichert und hebt bestehende Verkaufspausen
oder Fan-Grenzen nicht auf. Notizen und gelerntes Fanwissen bleiben erhalten.
Keine automatische Nachricht, kein Blockieren auf OnlyFans und keine Migration.
Astra medium und das begrenzte Provider-Zeitbudget bleiben unverändert.

Erkannt werden explizite Abschlussformulierungen wie „Das Gespräch ist beendet“
oder „Ich antworte nicht weiter“, keine allgemeine Modellklassifizierung jeder
möglichen Formulierung. Allgemeine Natürlichkeit, Verkaufswirkung und semantische
Abwechslung bleiben manuell zu prüfen; ein stärkerer Prompt allein beweist sie
nicht. Historische Testdialoge mit echten Fan-Inhalten werden nicht committed.

Die KI-Support-Zentrale unter `/admin/support` ergänzt Owner-Freigaben,
workspaceübergreifende technische Meldungen, Diagnose-/Reparaturhistorie und
sichere Wiederaufnahme interner Supportzustände. Die angemeldete Hilfe bewahrt
Gespräche getrennt nach Nutzer und Workspace mit idempotenter Wiederholung und
ausdrücklich freigegebenen Übergaben. SQL und Runtime bleiben bis zum getrennten
Staging-/Datenschutz-/Retentionbetrieb deaktiviert.
[Umfang und Aktivierungsgrenzen](docs/operations/SUPPORT_CENTRE.md).


## ChatAdmin: private Bilderbibliothek — Source-Erweiterung 5. November 2026

Die private Bibliothek je Character mit Upload, geprüften Bildbeschreibungen, konservativer Motivsuche und konfigurierbaren kostenpflichtigen Anfertigungen ist im Repository vorbereitet. Preise bleiben an bestehende Character-Angebote gebunden; Lieferfristen werden ausdrücklich konfiguriert. Beide neuen Schalter bleiben aus; kontrolliertes Schema/Storage, tatsächliche Bildanalyse und Zielabnahme sind nicht als installiert oder aktiv bestätigt. Details: `docs/CHAT_ADMIN_MEDIA_LIBRARY.md`. Die Erkennung konkreter Verfügbarkeitsfragen zu eigenen Angeboten korrigiert den reproduzierten Preis-Kontextfehler; die abschließende Staging-Abnahme bleibt offen.

## Stripe-Sandbox-Katalogprüfung — 8. November 2026

Repositoryseitig prüft `capacity_v2_full` jetzt die acht konfigurierten
Sandbox-Preise: 99/199/312 EUR monatlich, die vier einmaligen Datenpakete
und den weiterhin beibehaltenen internen 1-EUR/Tag-Test. Preis-/Produkt-
Metadaten und Providerwerte der Datenpakete werden read-only validiert.
Dies aktiviert weder Verkauf noch Steuerregistrierung, Checkout oder Guthaben.
Steuernummer ist geliefert und in Stripe gespeichert; UID amtlich abgeglichen.
Steuerregistrierung, Konfigurationsbindung und echte Zahlungs-/
Webhook-Abnahme sind offen. Nachweisgrenzen und Sandbox-Zuordnung:
`docs/operations/STAGING_STRIPE_CATALOG_READINESS.md`.


## Datenpaket-Lifecycle — technische Fortsetzung 8. November 2026

Die Source-Erweiterung verbindet die vier vorhandenen Sandbox-Preise mit einem
Owner-autorisierten einmaligen Checkout und einem getrennten Webhook-Handler.
Session und PaymentIntent erhalten explizite Workspace-/Top-up-Metadaten.
Completed und async_payment_succeeded verwenden dieselbe PaymentIntent-Grant-ID;
unbezahlte/fehlgeschlagene Käufe buchen nichts. Die Prüfung verwendet Nettopreis
plus tatsächlich ausgewiesene Steuer und schreibt nur den Providerwert gut.
Der zuvor um Faktor 100 falsche Top-up-Wert ist an die vorhandene Ledger-Einheit
1 EUR = 100.000.000 EUR-Microcents angepasst. Käufe ändern keine Basisabo-,
Rechnungs- oder Referral-Projektion. Details: `docs/operations/STRIPE_TOPUP_LIFECYCLE.md`.

Dies ist keine abgeschlossene Staging-Zahlungsabnahme: Read-only-Prüfung am
8. November bestätigt fehlende Grant-/Reversal-RPCs und fehlende Entitlement-
Projektion. Der bestehende Capacity-Preflight blockiert bei abweichender Basis
und zwei unbekannten Migrationseinträgen. Alle Capacity-/Verkaufs-/Readiness-
Schalter bleiben aus, Emergency Freeze bleibt an. Keine Migration, keine
Produktsteuercode-Entscheidung, keine Steuerregistrierung, kein Live-/Production-
Zugriff mit Schreibwirkung und kein echter Zahlungs-/Guthabennachweis durch
synthetische Tests. Steuerliche Freigabe/Registrierung bleiben offen; Steuernummer
ist gespeichert und UID amtlich abgeglichen.


UID-Abgleich (08.11.2026): ATU66320126 ist über EU-VIES gültig und der Betreiberin Brigitte Erika Guggenberger an der Geschäftsanschrift zugeordnet. Das vorbereitete Impressum enthält die UID; Steuernummer und GISA bleiben getrennt. Die Bestätigung aktiviert weder Billing noch Stripe Tax, ersetzt keine Rechts-/Steuerfreigabe und ist kein Production-Deploy. Nachweise: `docs/operations/STRIPE_COMPANY_REVIEW_20261108.md`.


Öffentlicher Support, 09.11.2026: Preis-/Paket-/Einrichtungsfragen nutzen dieselbe öffentliche Paket- und Datenpaketquelle wie die Landingpage, mit deutscher/englischer Antwort. Kostenlose Registrierung und noch ausstehende bezahlte Aktivierung bleiben ausdrücklich getrennt. Consent-, Origin-, Ratenlimit- und Owner-/Workspace-Prüfungen gelten auch vor diesen providerfreien Antworten. Keine neue Preisquelle oder Billing-Aktivierung. Details: `docs/operations/PUBLIC_LANDING_SUPPORT.md`.


Support-Erklärung zum Antworten (Owner-Feedback 09.11.2026): Der öffentliche KI-Support und die angemeldete Hilfe nennen den direkten Antwort-/Original-Link ausdrücklich zwischen Kopieren und manuellem Senden. Er öffnet das gespeicherte Ziel im Originalkanal (Chat, Beitrag oder Kommentar); ein gültiger hinterlegter Link ist erforderlich. Kein automatisches Einfügen oder Senden und keine erfundene allgemeine Kanal-/Deep-Link-Verfügbarkeit.


Staging-Meta-Konfiguration (09.11.2026): Die bestehende FanMind-App erhält die
zusätzliche Staging-Rücksprungadresse. Geschützte Zugangsdaten werden ausschließlich
über das GitHub-Environment staging und einen manuell gestarteten, exakt an Main
und den bereits bereitgestellten Staging-Commit gebundenen Controller eingerichtet.
Dieser bewahrt vorhandene Verschlüsselungsschlüssel, blockiert Konfigurationsdrift
vor einem Neustart und verändert ausschließlich fünf Meta-Konfigurationsfelder.
Eine neue Verschlüsselung setzt den nachgewiesenen leeren Tokenbestand voraus.
Quelle: `docs/integrations/META_CUSTOMER_INBOX_20261109.md`. Laufzeitprüfung und
echte Seiten-/Nachrichtenabnahme bleiben bis zu ihren eigenen Nachweisen offen.

Internal ChatAdmin #1425 catalogue continuation (folders, inherited prices and
private video source; not activated) is documented in
[CHAT_ADMIN_MEDIA_CATALOGUE](docs/CHAT_ADMIN_MEDIA_CATALOGUE.md).

### Internal Character configuration continuation (#1425, 14 November 2026)

The existing internal CRM has a source continuation for private media upload
repair, folder/gallery navigation, an independent personality/behavior mixer
and a non-persisting AI comparison. It reuses existing Character settings and
reply controls. This source change is not target acceptance or Production
activation; see `docs/CHAT_ADMIN_MEDIA_CATALOGUE.md`.
