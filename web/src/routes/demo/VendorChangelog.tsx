import { useEffect, useState } from "react";
import { apiBase } from "../../lib/api.ts";
import styles from "./VendorChangelog.module.css";

/** One changelog entry as GET /api/vendor/changelog returns it (#949). */
interface Entry { version: string; status: "scheduled" | "released"; date: string | null; title: string; note?: string; removed?: string; replacement?: string }

/* Fallback = the changelog as it reads before the judge's tap, for when the API can't be reached. */
const FALLBACK: Entry[] = [
  { version: "v2", status: "scheduled", date: null, title: "v2 — customer_name moved under customer", removed: "renewal.customer_name", replacement: "renewal.customer.display_name" },
  { version: "v1.1", status: "released", date: "2026-12-01", title: "Renewal records gained a due date", note: "Each renewal now reports the date its payment falls due." },
  { version: "v1", status: "released", date: "2026-11-14", title: "First release of the renewals API", note: "The first public shape of renewal records." },
];

const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));

/** /vendor/changelog — the demo vendor's public Billing API changelog. No sign-in, no app
 *  chrome: a plain, docs-like page AutoCua reads on a live break to learn the v2 rename. */
export function VendorChangelog() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [live, setLive] = useState<boolean | null>(null);
  useEffect(() => {
    fetch(`${apiBase()}/api/vendor/changelog`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: { entries: Entry[] }) => (setEntries(d.entries), setLive(true)))
      .catch(() => (setEntries(FALLBACK), setLive(false)));
  }, []);

  return (
    <section className={styles.page}>
      <header className={styles.head}>
        <p className={styles.kicker}>Demo vendor · mend-demo-vendor</p>
        <h1 className={styles.h1}>Billing API changelog</h1>
        <p className={styles.lede}>Every change to the renewals API, newest first.</p>
      </header>
      {live === false && <p className={styles.offline}>Live status unavailable — showing the scheduled state.</p>}
      {live === null ? (
        <p className={styles.body} aria-busy="true">Loading the changelog…</p>
      ) : (
        <ol className={styles.list}>
          {entries.map((e) => (
            <li key={e.version} className={styles.entry}>
              <header className={styles.row}>
                <span className={styles.version}>{e.version}</span>
                {e.status === "scheduled" ? (
                  <span className={styles.scheduled}>Scheduled</span>
                ) : (
                  <span className={styles.released}>Released {e.date && <time dateTime={e.date}>{when(e.date)}</time>}</span>
                )}
              </header>
              <h2 className={styles.title}>{e.title}</h2>
              {e.removed && e.replacement && (
                <p className={styles.body}>
                  <code>{e.removed}</code> was removed and replaced by <code>{e.replacement}</code>.
                </p>
              )}
              {e.note && <p className={styles.body}>{e.note}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
