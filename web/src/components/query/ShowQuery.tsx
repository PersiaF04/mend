import { useState } from "react";
import styles from "./ShowQuery.module.css";

/** Lane O's /api/incidents/:id/memory contract (#667, extended by #707). */
export interface Memory {
  incidentId: string;
  method: "rankFusion" | "app-rrf" | "text-only";
  note: string;
  pipelines: Record<string, unknown>;
  vectorSearch?: { filter?: { $and?: Record<string, Record<string, unknown>>[] } };
  top?: {
    fixId: string; workflowId: string; summary: string; score: number; fused?: number; label: string;
    pipelines?: { pipeline: string; rank: number; weight?: number; contribution?: number }[];
    proof?: { proofId: string; passed: number; total: number; label: string; href: string } | null;
  }[];
  excluded?: { fixId: string; workflowId?: string; summary: string; workspaceId?: string; vendor?: string; reason: string } | null;
  kinds?: { kind: string; label: string; collection: string; id: string; detail: string; runIds?: string[]; proofId?: string; status?: string }[];
  matchedFix?: { fixId: string } | null;
  sentToClaude?: string;
}

/** One eligibility clause → a chip in the user's words (#707). */
const chipText = (clause: Record<string, Record<string, unknown>>): string => {
  const entry = Object.entries(clause)[0];
  if (!entry) return "";
  const [field, cond] = entry;
  const val = cond?.$eq;
  if (field === "approved" && val === true) return "Approved";
  if (field === "rolledBack" && val === false) return "Not rolled back";
  if (field === "workspaceId") return "This workspace";
  if (field === "vendor") return `Vendor: ${String(val)}`;
  return `${field}: ${String(val)}`;
};

const rankIn = (t: NonNullable<Memory["top"]>[number], name: string) =>
  t.pipelines?.find((p) => p.pipeline === name)?.rank;

/**
 * "Show query" — the real memory query behind the match: eligibility chips,
 * the semantic and text lists side by side, the fused order with proof
 * receipts, the candidate that was filtered out, and the memory kinds in
 * plain words. The verbatim pipeline sits at the bottom. 404 means the match
 * hasn't been recorded yet; `fixture` keeps the demo alive offline.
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

  const chips = mem?.vectorSearch?.filter?.$and?.map(chipText).filter(Boolean) ?? [];
  const semantic = mem?.top?.filter((t) => rankIn(t, "semantic") != null).sort((a, b) => rankIn(a, "semantic")! - rankIn(b, "semantic")!) ?? [];
  const text = mem?.top?.filter((t) => rankIn(t, "lexical") != null).sort((a, b) => rankIn(a, "lexical")! - rankIn(b, "lexical")!) ?? [];

  return (
    <div className={styles.wrap}>
      <button className={styles.toggle} onClick={load} aria-expanded={open}>
        <span className={styles.caret} data-open={open || undefined}>▸</span>
        Show query — how Mend matched this fix from memory
      </button>
      {open && (
        <div className={styles.body}>
          {mem && <p className={styles.note}>{mem.note} {example && <span className="ex">Example data</span>}</p>}

          {chips.length > 0 && (
            <ul className={styles.chips} aria-label="Only fixes that pass these checks are considered">
              {chips.map((c) => <li className={styles.chip} key={c}>{c}</li>)}
            </ul>
          )}

          {(semantic.length > 0 || text.length > 0) && (
            <div className={styles.lists}>
              {([["Semantic", semantic], ["Text", text]] as const).map(([name, list]) => (
                <div className={styles.col} key={name}>
                  <h3 className={styles.colT}>{name}</h3>
                  <ul className={styles.colL}>
                    {list.map((t) => <li key={t.fixId}><span className={styles.rank}>#{rankIn(t, name === "Semantic" ? "semantic" : "lexical")}</span> {t.summary}</li>)}
                    {list.length === 0 && <li className={styles.colNone}>no hits</li>}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {mem?.top && mem.top.length > 0 && (
            <>
              <h3 className={styles.fusedT}>Fused order</h3>
              <ul className={styles.top}>
                {mem.top.map((t) => (
                  <li className={styles.hit} key={t.fixId} data-matched={t.fixId === mem.matchedFix?.fixId || undefined}>
                    <span className={styles.score}>{t.score.toFixed(4)}</span>
                    <span>{t.summary}</span>
                    {t.proof ? (
                      <a className={styles.receipt} href={t.proof.href}>Proof {t.proof.label}</a>
                    ) : null}
                    <span className={styles.label}>{t.label}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {mem?.excluded && (
            <p className={styles.excl}>
              <s>{mem.excluded.summary}</s>{" "}
              <span className={styles.exclWhy}>Filtered out — {mem.excluded.reason}</span>
            </p>
          )}

          {mem?.kinds && mem.kinds.length > 0 && (
            <ul className={styles.kinds}>
              {mem.kinds.map((k) => (
                <li className={styles.kind} key={k.kind}>
                  <b>{k.label}</b>
                  <span>{k.detail}{k.status ? ` — ${k.status}` : ""}</span>
                </li>
              ))}
            </ul>
          )}

          {mem && (
            <pre className={styles.pipeline} data-testid="pipeline">
              {JSON.stringify(mem.pipelines, null, 2)}
            </pre>
          )}
          {missing && <p className={styles.none}>No match recorded for this incident yet.</p>}
        </div>
      )}
    </div>
  );
}
