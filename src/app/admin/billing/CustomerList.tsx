"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CUSTOMER_STATUS_LABELS, normalizeCustomerSearch, type CustomerStatus } from "@/lib/adminCustomerList";
import styles from "./adminCustomers.module.css";

export type CustomerRow = {
  key: string;
  name: string;
  email: string;
  plan: string;
  since: string;
  status: CustomerStatus;
  label: string;
  search: string;
};

const PAGE = 30;
const LIST_HREF = "/admin/billing?tab=customers";

export function CustomerList({
  rows,
  initialStatus,
  selectedKey,
  detail,
}: {
  rows: CustomerRow[];
  initialStatus: CustomerStatus | "all";
  selectedKey: string | null;
  detail: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [limit, setLimit] = useState(PAGE);
  const selectedRef = useRef<HTMLLIElement>(null);

  // After saving, the page loads again; bring the same customer back into view.
  // The braces matter: some browsers return a promise, which React would call as a cleanup.
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "start" });
  }, []);

  const words = normalizeCustomerSearch(query).split(/\s+/u).filter(Boolean);
  const matches = rows.filter((row) => (status === "all" || row.status === status) && words.every((word) => row.search.includes(word)));
  const shown = matches.slice(0, limit);
  const selected = rows.find((row) => row.key === selectedKey);
  // An opened customer stays visible, also when the search no longer matches.
  const visible = selected && !shown.includes(selected) ? [selected, ...shown] : shown;
  const filters = (Object.keys(CUSTOMER_STATUS_LABELS) as CustomerStatus[])
    .map((key) => ({ key, count: rows.filter((row) => row.status === key).length }))
    .filter((item) => item.count > 0 || item.key === status);

  function choose(next: CustomerStatus | "all") {
    setStatus(next);
    setLimit(PAGE);
  }

  return (
    <>
      <label className={styles.search}>
        Kunden suchen
        <input
          type="search"
          value={query}
          placeholder="Name oder E-Mail"
          autoComplete="off"
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(PAGE);
          }}
        />
      </label>
      <div className={styles.filters} role="group" aria-label="Nach Status filtern">
        <button type="button" aria-pressed={status === "all"} onClick={() => choose("all")}>Alle <b>{rows.length}</b></button>
        {filters.map((item) => (
          <button type="button" key={item.key} aria-pressed={status === item.key} onClick={() => choose(item.key)}>
            {CUSTOMER_STATUS_LABELS[item.key]} <b>{item.count}</b>
          </button>
        ))}
      </div>
      <p className={styles.count} role="status">
        {matches.length === 1 ? "1 Treffer" : `${matches.length} Treffer`}
      </p>
      <ul className={styles.list}>
        {visible.map((row) => {
          const open = row.key === selectedKey;
          return (
            <li key={row.key} ref={open ? selectedRef : undefined} data-open={open || undefined}>
              <Link className={styles.row} href={open ? LIST_HREF : `${LIST_HREF}&customer=${row.key}`} scroll={false} aria-expanded={open}>
                <span className={styles.who}><strong>{row.name}</strong><small>{row.email}</small></span>
                <span className={styles.status} data-status={row.status}>{row.label}</span>
                <span className={styles.meta}>{row.plan}</span>
                <span className={styles.meta}>{row.since}</span>
              </Link>
              {open ? detail : null}
            </li>
          );
        })}
      </ul>
      {matches.length > limit ? (
        <button type="button" className={styles.moreButton} onClick={() => setLimit(limit + PAGE)}>
          Weitere anzeigen ({matches.length - limit})
        </button>
      ) : null}
    </>
  );
}
