/**
 * Filter controls + CSV export for the Activity audit log (#248).
 * Slots onto the activity page: the page keeps its loaded rows in state and
 * renders `filtered`, which this component hands back via `onFiltered`.
 *
 *   const [filtered, setFiltered] = useState<AuditEventLike[]>(events);
 *   <AuditFilters events={events} onFiltered={setFiltered} />
 *
 * Filtering is client-side over the loaded rows; the API's server-side
 * `?action=` filter stays available for a later wiring pass.
 */
import { useEffect, useMemo, useState } from "react";
import styles from "./audit-filters.module.css";

/** The wire shape of GET /api/audit rows — `at` arrives as an ISO string. */
export interface AuditEventLike {
  _id: string;
  actor: string;
  action: string;
  target: { type: string; id: string };
  detail?: Record<string, unknown>;
  at: string | Date;
}

/** AuditAction values (src/core/types.ts) — kept here so the web bundle needs no zod. */
const ACTIONS = ["approve", "apply", "connect", "create", "delete", "disconnect", "invite", "join", "reject", "sign-in", "update"];

const at = (e: AuditEventLike): Date => (e.at instanceof Date ? e.at : new Date(e.at));

/** A `type="date"` value bounds the whole local day, inclusive. */
const dayStart = (d: string) => new Date(`${d}T00:00:00`);
const dayEnd = (d: string) => new Date(`${d}T23:59:59.999`);

export function filterEvents(
  events: AuditEventLike[],
  f: { actor: string; action: string; from: string; to: string },
): AuditEventLike[] {
  const actor = f.actor.trim().toLowerCase();
  return events.filter((e) => {
    if (actor && !e.actor.toLowerCase().includes(actor)) return false;
    if (f.action && e.action !== f.action) return false;
    const when = at(e).getTime();
    if (f.from && when < dayStart(f.from).getTime()) return false;
    if (f.to && when > dayEnd(f.to).getTime()) return false;
    return true;
  });
}

/** One CSV cell, always quoted so commas, quotes and newlines can't break a row. */
const cell = (v: string) => `"${v.replaceAll('"', '""')}"`;

/** Serialise audit rows to CSV: id, at (ISO), actor, action, target, detail (JSON). */
export function toCsv(events: AuditEventLike[]): string {
  const rows = events.map((e) =>
    [e._id, at(e).toISOString(), e.actor, e.action, `${e.target.type}:${e.target.id}`, JSON.stringify(e.detail ?? {})]
      .map(cell)
      .join(","),
  );
  return ["id,at,actor,action,target,detail", ...rows].join("\n");
}

/** Client-side download of the rows the user is looking at. */
function downloadCsv(events: AuditEventLike[]): void {
  const url = URL.createObjectURL(new Blob([toCsv(events)], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "mend-activity.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function AuditFilters({
  events,
  onFiltered,
}: {
  events: AuditEventLike[];
  onFiltered: (rows: AuditEventLike[]) => void;
}) {
  const [actor, setActor] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const filtered = useMemo(() => filterEvents(events, { actor, action, from, to }), [events, actor, action, from, to]);
  useEffect(() => onFiltered(filtered), [filtered, onFiltered]);

  return (
    <section className={styles.filters} aria-label="Filter activity">
      <label className={styles.field}>
        <span className={styles.label}>Actor</span>
        <input
          className={styles.input}
          type="search"
          placeholder="name, slack:… or system"
          value={actor}
          onChange={(e) => setActor(e.target.value)}
        />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>Action</span>
        <select className={styles.input} value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">All actions</option>
          {ACTIONS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </label>
      <div className={styles.dates}>
        <label className={styles.field}>
          <span className={styles.label}>From</span>
          <input className={styles.input} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>To</span>
          <input className={styles.input} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <div className={styles.foot}>
        <p className={styles.count} aria-live="polite">
          {filtered.length === events.length ? `${events.length} events` : `${filtered.length} of ${events.length} events`}
        </p>
        <button type="button" className={styles.export} onClick={() => downloadCsv(filtered)} disabled={!filtered.length}>
          Export CSV
        </button>
      </div>
    </section>
  );
}
