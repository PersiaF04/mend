import { useMemo, useRef, useState } from "react";
import type { Approval, Impact, Match, Proof } from "@core/types";
import { useEvents, type StageEvent } from "../../lib/useEvents.ts";
import styles from "./evidence.module.css";

type Row = {
  id: string;
  state: "done" | "live" | "pending";
  label: string;
  time?: string;
  meta?: string;
  doc?: unknown;
};

const time = (d: unknown): string | undefined => {
  const t = new Date(String(d));
  return Number.isNaN(t.getTime()) ? undefined : t.toLocaleTimeString("en-GB");
};
const docId = (e: StageEvent) => (e.doc as { _id?: string })?._id ?? JSON.stringify(e.doc);
const elapsed = (a: number | undefined, b: number | undefined) =>
  a !== undefined && b !== undefined && b >= a ? `${((b - a) / 1000).toFixed(1)}s` : undefined;

/** Pipeline stage frames → timeline rows, in arrival order. */
function buildRows(events: StageEvent[], arrived: Map<string, number>): Row[] {
  const rows: Row[] = [];
  const flagged = new Map<string, number>(); // workflowId → arrivedAt
  const fixFor = new Map<string, string>(); // fixId → workflowId
  for (const e of [...events].reverse()) {
    const at = arrived.get(docId(e));
    if (e.stage === "flagged") {
      const i = e.doc as Impact;
      if (!i?.workflowId) continue;
      flagged.set(i.workflowId, at ?? 0);
      rows.push({
        id: `d-${i._id}`, state: "done",
        label: `Detected — ${i.client} · ${i.node}`,
        time: time(i.detectedAt), doc: e.doc,
      });
      rows.push({
        id: `e-${i._id}`, state: "done",
        label: `Evidence — ${i.node} reads ${i.fieldPath}`,
        doc: i.hits ?? e.doc,
      });
    }
    if ((e.stage === "matched" || e.stage === "proved") && (e.doc as Match)?.fixId && (e.doc as Match)?.workflowId)
      fixFor.set((e.doc as Match).fixId!, (e.doc as Match).workflowId!);
    if (e.stage === "matched") {
      const m = e.doc as Match;
      const score = m.score !== undefined ? ` · score ${m.score.toFixed(2)}` : "";
      const took = m.workflowId ? elapsed(flagged.get(m.workflowId), at) : undefined;
      rows.push({
        id: `m-${m._id}`, state: "done",
        label: `Matched past fix${score}`,
        meta: took ? `matched in ${took}` : undefined,
        doc: e.doc,
      });
    }
    if (e.stage === "proved") {
      const p = e.doc as Proof;
      const silent = p.mode === "offline" ? " · 0 messages sent" : "";
      rows.push({
        id: `p-${p._id}`, state: "done",
        label: `Proved ${p.passed}/${p.runs.length}${silent}`,
        time: time(p.createdAt), doc: e.doc,
      });
    }
    if (e.stage === "approved") {
      const a = e.doc as Approval;
      const w = fixFor.get(a.fixId);
      if (a.decision !== "approved") continue;
      rows.push({
        id: `a-${a._id}`, state: "done",
        label: `Approved by ${a.by}${a.channel ? ` (${a.channel})` : ""}`,
        time: time(a.decidedAt), doc: e.doc,
      });
      if (w) rows.push({ id: `f-${w}`, state: "pending", label: "Fresh run — waiting" });
    }
  }
  return rows;
}

/** Mend's work as a vertical evidence timeline, filled live from /api/events. */
export function EvidenceTimeline({ events: given }: { events?: StageEvent[] }) {
  const live = useEvents(50);
  const events = given ?? live.events;
  const [open, setOpen] = useState<Set<string>>(new Set());
  const arrived = useRef(new Map<string, number>());
  const seen = useRef(new Set<string>());
  for (const e of events) {
    const id = docId(e);
    if (!arrived.current.has(id)) arrived.current.set(id, Date.now());
  }
  const rows = useMemo(() => buildRows(events, arrived.current), [events]);
  const fresh = new Set(rows.map((r) => r.id).filter((id) => !seen.current.has(id)));
  for (const r of rows) seen.current.add(r.id);

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <ol className={styles.track} aria-label="Mend's evidence, as it happens">
      {rows.map((r) => (
        <li key={r.id} className={`${styles.row} ${styles[r.state]} ${fresh.has(r.id) ? styles.fresh : ""}`}>
          {r.doc ? (
            <button
              className={styles.head}
              type="button"
              aria-expanded={open.has(r.id)}
              onClick={() => toggle(r.id)}
            >
              <span className={styles.label}>{r.label}</span>
              {r.meta && <span className={styles.stopwatch}>{r.meta}</span>}
              {r.time && <time className={styles.time}>{r.time}</time>}
              <span className={styles.caret} aria-hidden="true">▾</span>
            </button>
          ) : (
            <span className={styles.head}>
              <span className={styles.label}>{r.label}</span>
              {r.time && <time className={styles.time}>{r.time}</time>}
            </span>
          )}
          {r.doc !== undefined && open.has(r.id) && <pre className={styles.raw}>{JSON.stringify(r.doc, null, 2)}</pre>}
        </li>
      ))}
      {rows.length === 0 && (
        <li className={`${styles.row} ${styles.pending}`}>
          <span className={styles.head}><span className={styles.label}>Waiting for the first event…</span></span>
        </li>
      )}
    </ol>
  );
}
