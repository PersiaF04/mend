import { useState } from "react";
import styles from "./ShowQuery.module.css";

/** Lane N's /api/incidents/:id/memory contract (#667). */
export interface Memory {
  incidentId: string;
  method: "rankFusion" | "app-rrf" | "text-only";
  note: string;
  pipelines: Record<string, unknown>;
  top?: { fixId: string; workflowId: string; summary: string; score: number; label: string }[];
  matchedFix?: { fixId: string } | null;
  sentToClaude?: string;
}

/**
 * "Show query" — expands the real aggregate Mend sent to Atlas (the `pipelines`
 * block, verbatim JSON) and the fused scores on the top fixes. 404 means the
 * match hasn't been recorded yet. `fixture` keeps the demo alive offline.
 */
export function ShowQuery({ incidentId, fixture }: { incidentId: string; fixture?: Memory }) {
  const [open, setOpen] = useState(false);
  const [mem, setMem] = useState<Memory | null>(null);
  const [missing, setMissing] = useState(false);
  const [example, setExample] = useState(false);

  const load = async () => {
    const next = !open;
    setOpen(next);
    if (!next || mem || missing) return;
    try {
      const res = await fetch(`/api/incidents/${incidentId}/memory`, { credentials: "same-origin" });
      if (res.status === 404) return setMissing(true);
      if (!res.ok) throw new Error(String(res.status));
      setMem(await res.json());
    } catch {
      if (fixture) { setMem(fixture); setExample(true); }
      else setMissing(true);
    }
  };

  return (
    <div className={styles.wrap}>
      <button className={styles.toggle} onClick={load} aria-expanded={open}>
        <span className={styles.caret} data-open={open || undefined}>▸</span>
        Show query — the real $vectorSearch Mend sent
      </button>
      {open && (
        <div className={styles.body}>
          {mem && <p className={styles.note}>{mem.note} {example && <span className="ex">Example data</span>}</p>}
          {mem && (
            <pre className={styles.pipeline} data-testid="pipeline">
              {JSON.stringify(mem.pipelines, null, 2)}
            </pre>
          )}
          {mem?.top && mem.top.length > 0 && (
            <ul className={styles.top}>
              {mem.top.map((t) => (
                <li className={styles.hit} key={t.fixId} data-matched={t.fixId === mem.matchedFix?.fixId || undefined}>
                  <span className={styles.score}>{t.score.toFixed(4)}</span>
                  <span>{t.summary}</span>
                  <span className={styles.label}>{t.label}</span>
                </li>
              ))}
            </ul>
          )}
          {missing && <p className={styles.none}>No match recorded for this incident yet.</p>}
        </div>
      )}
    </div>
  );
}
