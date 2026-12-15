import { useEffect, useRef, useState } from "react";
import styles from "./StageClocks.module.css";

/** #799 — the #798 contract: server-measured timings on /api/stage/status.
 * Lane U ships the field; until it lands the board renders nothing. */
export interface StageTimings {
  first?: { incidentId: string; detectedAt: string; verifiedAt?: string; approvedBy?: string };
  second?: { incidentId: string; detectedAt: string; verifiedAt?: string; fromMemory: true; fixId: string; method: "rankFusion" | "app-rrf"; queryMs?: number };
}

type Entry = { detectedAt: string; verifiedAt?: string };

const fmtMs = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** verifiedAt − detectedAt, or the open count-up against the server clock —
 * never a value that wasn't measured. */
function slotMs(entry: Entry | undefined, serverNow: number): number | null {
  if (!entry) return null;
  const det = Date.parse(entry.detectedAt);
  const end = entry.verifiedAt ? Date.parse(entry.verifiedAt) : serverNow;
  return Number.isFinite(det) && Number.isFinite(end) ? Math.max(0, end - det) : null;
}

/** Paired FIRST FIX / SECOND FIX clocks — the demo's closing beat. Values are
 * server timestamps only; an open fix counts up against the server-clock
 * offset the last status poll carried, never a browser stopwatch. When the
 * second fix verifies, the board freezes on that reading until reset. */
export function StageClocks({ timings, checkedAt }: { timings?: StageTimings | null; checkedAt?: string | null }) {
  const [held, setHeld] = useState<StageTimings | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  // The closing freeze: keep the first complete second-fix reading even if
  // later events move the timings; the operator's reset remounts the board.
  useEffect(() => {
    if (!held && timings?.second?.verifiedAt) setHeld(timings);
  }, [timings, held]);
  const shown = held ?? timings ?? null;
  const open = Boolean(shown && [shown.first, shown.second].some((e) => e && !e.verifiedAt));
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [open]);
  // Server-clock offset: the poll's checkedAt against when it arrived. The
  // offset is display-only — every shown value still comes from server stamps.
  const anchor = useRef<{ at: number; got: number } | null>(null);
  const c = checkedAt ? Date.parse(checkedAt) : NaN;
  if (!Number.isFinite(c)) anchor.current = null;
  else if (anchor.current?.at !== c) anchor.current = { at: c, got: Date.now() };
  if (!shown) return null;
  const serverNow = anchor.current ? anchor.current.at + (nowMs - anchor.current.got) : nowMs;
  const slot = (name: string, tag: string, e: Entry | undefined) => {
    const ms = slotMs(e, serverNow);
    return (
      <div className={styles.slot} key={name} aria-label={`${name}: ${ms == null ? "not measured yet" : fmtMs(ms)}`}>
        <p className={styles.slotName}>{name}</p>
        <p className={styles.slotTime}>{ms == null ? "—:—" : fmtMs(ms)}</p>
        <p className={styles.slotTag}>{tag}</p>
      </div>
    );
  };
  return (
    <section className={`${styles.clocks} ${held ? styles.closed : ""}`} aria-label="Fix times, measured on the server">
      {slot("First fix", "with approval", shown.first)}
      {slot("Second fix", "from memory", shown.second)}
      {shown.second ? (
        <p className={styles.query}>
          Atlas {shown.second.method === "rankFusion" ? "$rankFusion" : "app RRF"} · vector + text → fix #{shown.second.fixId}
          {shown.second.queryMs != null ? ` · ${Math.round(shown.second.queryMs)} ms` : ""}
        </p>
      ) : null}
    </section>
  );
}
