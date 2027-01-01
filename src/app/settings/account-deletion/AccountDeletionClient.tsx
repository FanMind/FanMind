"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { st } from "@/lib/settingsCopy";
import styles from "./account-deletion.module.css";

const REQUEST_PHRASE = "KONTO LÖSCHEN";
const CANCEL_PHRASE = "LÖSCHANFRAGE ABBRECHEN";

type PublicDeletionRequest = {
  id?: string;
  status: string;
  requestedAt?: string;
  processingDeadlineAt?: string;
  requiresOwnershipTransfer?: boolean;
  requiresSubscriptionResolution?: boolean;
  cancellable: boolean;
};

type ApiPayload = {
  ok?: boolean;
  request?: PublicDeletionRequest;
  message?: string;
  error?: string;
};

function formatDate(value: string | undefined, locale: FanMindLanguage) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "—"
    : parsed.toLocaleDateString(locale === "en" ? "en-GB" : "de-DE", {
        year: "numeric",
        month: "long",
        day: "2-digit",
      });
}

function statusLabel(status: string) {
  if (status === "pending") return "Aufgenommen";
  if (status === "blocked") return "Klärung erforderlich";
  if (status === "processing") return "In Bearbeitung";
  return status === "none" ? "Keine aktive Anfrage" : "Status wird geprüft";
}

export function AccountDeletionClient({
  accountEmail,
  workspaceName,
  threadsConnected = false,
  locale = "de",
}: {
  locale?: FanMindLanguage;
  accountEmail: string;
  workspaceName: string | null;
  threadsConnected?: boolean;
}) {
  const t = (text: string) => st(locale, text);
  // The API accepts only the German phrases, English users type the translation.
  const requestPhrase = t(REQUEST_PHRASE);
  const cancelPhrase = t(CANCEL_PHRASE);
  const [request, setRequest] = useState<PublicDeletionRequest>({
    status: "none",
    cancellable: false,
  });
  const [emailConfirmation, setEmailConfirmation] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [cancelConfirmation, setCancelConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/account-deletion", {
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as ApiPayload | null;
        if (!active) return;
        if (!response.ok || !payload?.request) {
          setError(payload?.error ?? "Der Löschstatus konnte nicht geladen werden.");
          return;
        }
        setRequest(payload.request);
      })
      .catch(() => {
        if (active) setError("Der Löschstatus konnte nicht geladen werden.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const hasActiveRequest = useMemo(
    () => ["pending", "blocked", "processing"].includes(request.status),
    [request.status],
  );

  async function submitDeletionRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch("/api/account-deletion", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          emailConfirmation,
          confirmation: confirmation === requestPhrase ? REQUEST_PHRASE : confirmation,
        }),
      });
      const payload = (await response.json().catch(() => null)) as ApiPayload | null;
      if (!response.ok || !payload?.request) {
        setError(payload?.error ?? "Die Löschanfrage konnte nicht aufgenommen werden.");
        return;
      }
      setRequest(payload.request);
      setConfirmation("");
      setSuccess(payload.message ?? "Die Löschanfrage wurde aufgenommen.");
    } catch {
      setError("Die Löschanfrage konnte nicht aufgenommen werden.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelDeletionRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!request.id) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch("/api/account-deletion", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          requestId: request.id,
          confirmation: cancelConfirmation === cancelPhrase ? CANCEL_PHRASE : cancelConfirmation,
        }),
      });
      const payload = (await response.json().catch(() => null)) as ApiPayload | null;
      if (!response.ok) {
        setError(payload?.error ?? "Die Löschanfrage konnte nicht widerrufen werden.");
        return;
      }
      setRequest({ status: "none", cancellable: false });
      setCancelConfirmation("");
      setEmailConfirmation("");
      setSuccess(payload?.message ?? "Die Löschanfrage wurde widerrufen.");
    } catch {
      setError("Die Löschanfrage konnte nicht widerrufen werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>{t("Einstellungen · Datenschutz")}</p>
        <h1>{t("Account und zugehörige Daten löschen")}</h1>
        <p>
          {t("Diese Funktion leitet die vollständige Löschung des angemeldeten FanMind-Accounts ein. Sie ist von einer Abo-Kündigung getrennt und bietet keine bloße Deaktivierung an.")}
        </p>
      </header>

      {error ? <p className={styles.error} role="alert">{t(error)}</p> : null}
      {success ? <p className={styles.success} role="status">{t(success)}</p> : null}

      {loading ? (
        <section className={styles.card} aria-live="polite">
          <p>{t("Löschstatus wird sicher geladen…")}</p>
        </section>
      ) : hasActiveRequest ? (
        <>
          <section className={styles.card} aria-labelledby="deletion-status-title">
            <h2 id="deletion-status-title">{t("Aktive Löschanfrage")}</h2>
            <div className={styles.statusGrid}>
              <div className={styles.statusItem}>
                <span>Status</span>
                <strong>{t(statusLabel(request.status))}</strong>
              </div>
              <div className={styles.statusItem}>
                <span>{t("Aufgenommen")}</span>
                <strong>{formatDate(request.requestedAt, locale)}</strong>
              </div>
              <div className={styles.statusItem}>
                <span>{t("Späteste Bearbeitung")}</span>
                <strong>{formatDate(request.processingDeadlineAt, locale)}</strong>
              </div>
              <div className={styles.statusItem}>
                <span>Workspace</span>
                <strong>{workspaceName ?? t("Kein Workspace")}</strong>
              </div>
            </div>
            {request.requiresOwnershipTransfer ? (
              <p>
                {t("Der Workspace hat weitere Mitglieder. Vor der Löschung muss die Verantwortung geklärt oder übertragen werden; fremde Workspace-Daten werden nicht gelöscht.")}
              </p>
            ) : null}
            {request.requiresSubscriptionResolution ? (
              <p>
                {t("Ein aktives oder noch laufendes Abo muss vor der destruktiven Bearbeitung geklärt werden, damit keine unbeabsichtigte Weiterbelastung entsteht.")}
              </p>
            ) : null}
          </section>

          {request.cancellable ? (
            <section className={`${styles.card} ${styles.warning}`} aria-labelledby="cancel-title">
              <h2 id="cancel-title">{t("Löschanfrage widerrufen")}</h2>
              <p>
                {t("Solange die Bearbeitung noch nicht begonnen hat, kannst du die Anfrage widerrufen. Gib dafür exakt")}
                {" "}<strong className={styles.phrase}>{cancelPhrase}</strong> {t("ein.")}
              </p>
              <form className={styles.form} onSubmit={cancelDeletionRequest}>
                <label className={styles.label}>
                  <span>{t("Bestätigungsphrase")}</span>
                  <input
                    className={styles.input}
                    value={cancelConfirmation}
                    onChange={(event) => setCancelConfirmation(event.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    required
                  />
                </label>
                <div className={styles.actions}>
                  <button
                    className={styles.secondary}
                    type="submit"
                    disabled={busy || cancelConfirmation !== cancelPhrase}
                  >
                    {t("Löschanfrage widerrufen")}
                  </button>
                </div>
              </form>
            </section>
          ) : null}
        </>
      ) : (
        <section className={`${styles.card} ${styles.danger}`} aria-labelledby="request-title">
          <h2 id="request-title">{t("Vollständige Löschung einleiten")}</h2>
          <p>
            {t("Account-E-Mail:")} <strong>{accountEmail}</strong>{t(". Der Prozess entfernt den Login und die zugehörigen nicht aufbewahrungspflichtigen Daten aus dem aktiven FanMind-System. Die maximale Bearbeitungsfrist beträgt 30 Tage.")}
          </p>
          <form className={styles.form} onSubmit={submitDeletionRequest}>
            <label className={styles.label}>
              <span>{t("Account-E-Mail zur Bestätigung")}</span>
              <input
                className={styles.input}
                type="email"
                value={emailConfirmation}
                onChange={(event) => setEmailConfirmation(event.target.value)}
                autoComplete="email"
                required
              />
            </label>
            <label className={styles.label}>
              <span>
                {t("Gib exakt")} <strong className={styles.phrase}>{requestPhrase}</strong> {t("ein")}
              </span>
              <input
                className={styles.input}
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                required
              />
            </label>
            <div className={styles.actions}>
              <button
                className={styles.dangerButton}
                type="submit"
                disabled={
                  busy ||
                  confirmation !== requestPhrase ||
                  emailConfirmation.trim().toLowerCase() !== accountEmail.toLowerCase()
                }
              >
                {t("Vollständige Account-Löschung anfragen")}
              </button>
              <a className={styles.secondary} href="/settings/profile">
                {t("Zurück zum Profil")}
              </a>
            </div>
          </form>
        </section>
      )}

      {threadsConnected ? (
        <section className={styles.card} aria-labelledby="threads-removal-title">
          <h2 id="threads-removal-title">{t("FanMind auch bei Threads entfernen")}</h2>
          <p>{t("FanMind kann die Freigabe bei Threads nicht selbst aufheben. Entferne FanMind deshalb zusätzlich bei Threads: Kontoeinstellungen, Website-Berechtigungen.")}</p>
        </section>
      ) : null}

      <section className={styles.card} aria-labelledby="scope-title">
        <h2 id="scope-title">{t("Sichere Grenzen")}</h2>
        <ul>
          <li>{t("Keine geheimen Zugangsdaten im Browser.")}</li>
          <li>{t("Keine Löschung fremder Workspace-Daten.")}</li>
          <li>{t("Keine automatische Abo-Manipulation als Nebenwirkung.")}</li>
          <li>
            {t("Rechnungsnachweise und Sicherungskopien können gesetzlichen oder technischen Aufbewahrungsfristen unterliegen.")}
          </li>
        </ul>
        <div className={styles.actions}>
          <a className={styles.secondary} href={`/settings/profile/data-export?lang=${locale}`}>
            {t("Vorher PDF-Datenauskunft herunterladen")}
          </a>
          <a className={styles.secondary} href="/account-deletion">
            {t("Öffentliche Prozessbeschreibung")}
          </a>
        </div>
      </section>
    </div>
  );
}
