"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import styles from "../billing/adminBilling.module.css";
import type { OpenWarningLevel } from "@/lib/operations";
import { NotificationActions } from "./NotificationActions";

export type AdminBellNotification = {
  id: string;
  updated_at: string;
  category: string;
  severity: string;
  title: string;
  message: string;
  read_at: string | null;
  acknowledged_at: string | null;
  created_at: string;
};

type AdminNotificationsBellProps = {
  initialItems?: AdminBellNotification[];
  initialUnread?: number;
  initialLevel?: OpenWarningLevel;
};

const levels: Record<OpenWarningLevel, { tone: string; label: string }> = {
  critical: { tone: styles.badgeBad, label: "kritische Warnung offen" },
  warning: { tone: styles.badgeWarn, label: "Warnung offen" },
  none: { tone: styles.badgeOk, label: "keine Warnung offen" },
  unknown: { tone: styles.badge, label: "Stand gerade nicht abrufbar" },
};

const noItems: AdminBellNotification[] = [];

export function AdminNotificationsBell({
  initialItems = noItems,
  initialUnread = 0,
  initialLevel = "unknown",
}: AdminNotificationsBellProps) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AdminBellNotification[]>(initialItems);
  const [unread, setUnread] = useState(initialUnread);
  const [level, setLevel] = useState(initialLevel);

  // When the page loads its data again, the menu takes over the same state.
  const [loaded, setLoaded] = useState(initialItems);
  if (loaded !== initialItems) {
    setLoaded(initialItems);
    setItems(initialItems);
    setUnread(initialUnread);
    setLevel(initialLevel);
  }

  const refresh = useCallback(async () => {
    const response = await fetch("/api/admin/notifications", {
      cache: "no-store",
    });
    if (!response.ok) return;

    const data = (await response.json()) as {
      notifications?: AdminBellNotification[];
      unreadCount?: number;
      openLevel?: OpenWarningLevel;
    };
    setItems(data.notifications ?? []);
    setUnread(data.unreadCount ?? 0);
    setLevel(data.openLevel ?? "unknown");
  }, []);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(refreshWhenVisible, 60_000);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refresh]);

  async function toggleOpen() {
    const next = !open;
    setOpen(next);
    if (next) await refresh();
  }

  return (
    <div className={styles.notificationBell}>
      <button
        type="button"
        className={levels[level].tone}
        onClick={toggleOpen}
        aria-label={`Admin-Benachrichtigungen öffnen${unread ? `, ${unread} ungelesen` : ""}, ${levels[level].label}`}
        aria-expanded={open}
      >
        ● Betrieb {unread ? <strong>{unread}</strong> : null}
      </button>

      {open ? (
        <div className={styles.notificationMenu}>
          <div className={styles.cardHeader}>
            <div>
              <span className={styles.eyebrow}>Operations</span>
              <h2>Admin-Meldungen</h2>
            </div>
            <Link className={styles.textLink} href="/admin/operations">
              Center öffnen
            </Link>
          </div>

          {items.length ? (
            items.map((item) => (
              <article key={item.id} className={styles.notificationItem}>
                <strong>{item.title}</strong>
                <span>
                  {item.category} · {new Date(item.created_at).toLocaleString("de-DE")}
                </span>
                <p>{item.message}</p>
                <NotificationActions item={item} onUpdated={refresh} />
              </article>
            ))
          ) : (
            <p className={styles.muted}>
              Keine Meldungen vorhanden oder Migration noch nicht angewendet.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
