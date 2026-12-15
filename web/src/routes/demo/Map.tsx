import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Workflow } from "@core/types";
import { demoChange, demoImpacts, demoWorkflows } from "../../fixtures/demo.ts";
import { useChange, useImpacts, useWorkflows } from "../../lib/hooks.ts";
import { useEvents, useLive } from "../../lib/useEvents.ts";
import styles from "./Map.module.css";

type Shown = "watching" | "hit" | "fixed";
type ShownMap = Record<string, Shown>;

const PLATFORM_MARK: Record<Workflow["platform"], string> = { n8n: "n8n", make: "M", zapier: "Z" };

const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** /map — the blast-radius demo: a vendor change fans out to client automations.
   Live flag/proved events from /api/events drive the roll; when the stream isn't
   live the page replays the recorded break so the room still sees it move. */
export function Map() {
  const { data: workflows } = useWorkflows(demoWorkflows);
  const { data: impacts, reload } = useImpacts(demoImpacts);
  // The card names the change the flagged impacts came from; the fixture stands in when
  // the API is unreachable (or nothing is shipped yet), labelled like every page.
  const { data: change, state: changeState } = useChange(impacts[0]?.changeId, demoChange);
  useLive(reload);
  const { events, state: stream } = useEvents();
  const hits = useMemo(() => new Set(impacts.map((i) => i.workflowId)), [impacts]);
  const clients = useMemo(() => [...new Set(workflows.map((w) => w.client))], [workflows]);

  const [shown, setShown] = useState<ShownMap>(() =>
    prefersReducedMotion() ? Object.fromEntries([...hits].map((id) => [id, "fixed" as Shown])) : {},
  );
  const [round, setRound] = useState(0);

  // Real stream always wins: flagged turns a node torn, proved/approved heals it.
  useEffect(() => {
    setShown((prev) => {
      const next = { ...prev };
      for (const e of events) {
        const id = (e.doc as { workflowId?: string }).workflowId;
        if (!id) continue;
        if (e.stage === "flagged" || e.stage === "matched") next[id] = "hit";
        if (e.stage === "proved" || e.stage === "approved") next[id] = "fixed";
      }
      return next;
    });
  }, [events]);

  // No live stream → replay the recorded break, staggered so it reads as a wave.
  useEffect(() => {
    if (stream === "live" || prefersReducedMotion()) return;
    const order = [...hits];
    const flagAt = (i: number) => 500 + i * 550;
    const fixBase = 500 + order.length * 550 + 1000;
    const timers = order.flatMap((id, i) => [
      window.setTimeout(() => setShown((s) => ({ ...s, [id]: "hit" })), flagAt(i)),
      window.setTimeout(() => setShown((s) => ({ ...s, [id]: "fixed" })), fixBase + i * 550),
    ]);
    return () => timers.forEach(clearTimeout);
  }, [stream, round]);

  // Edges: measured per layout — curves from the change card to each node dot.
  const stageRef = useRef<HTMLDivElement>(null);
  const changeRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef(new globalThis.Map<string, HTMLElement>());
  const [edges, setEdges] = useState<{ id: string; d: string }[]>([]);
  const measure = useCallback(() => {
    const stage = stageRef.current, change = changeRef.current;
    if (!stage || !change) return;
    const s = stage.getBoundingClientRect();
    const c = change.getBoundingClientRect();
    const x1 = c.right - s.left;
    const y1 = c.top - s.top + c.height / 2;
    setEdges(
      [...hits].flatMap((id) => {
        const n = nodeRefs.current.get(id);
        if (!n) return [];
        const b = n.getBoundingClientRect();
        const x2 = b.left - s.left, y2 = b.top - s.top + b.height / 2;
        const bend = Math.max(60, (x2 - x1) / 2);
        return [{ id, d: "M " + x1 + " " + y1 + " C " + (x1 + bend) + " " + y1 + ", " + (x2 - bend) + " " + y2 + ", " + x2 + " " + y2 }];
      }),
    );
  }, [hits]);
  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure, workflows, shown]);

  const flagCount = [...hits].filter((id) => shown[id]).length;
  const replay = () => { setShown({}); setRound((r) => r + 1); };

  return (
    <section className={styles.page}>
      <div className={styles.head}>
        <p className={styles.live} data-live={stream === "live"}>
          <span className={styles.liveDot} aria-hidden="true" />
          {stream === "live" ? "Live — watching real runs" : "A recorded break — watch it spread"}
        </p>
        <h1 className={styles.h1}>
          {flagCount === 0
            ? "Stripe shipped a change. Mend is checking " + workflows.length + " client automations."
            : "Stripe\u2019s change breaks " + flagCount + " of " + workflows.length + " client automations. Mend has the fix."}
        </h1>
      </div>

      <div className={styles.stage} ref={stageRef}>
        <svg className={styles.edges} aria-hidden="true">
          {edges.map((e) => (
            <path
              key={e.id}
              className={styles.edge + " " + (shown[e.id] === "fixed" ? styles.edgeFixed : shown[e.id] ? styles.edgeHit : "") + " " + (shown[e.id] ? styles.edgeDraw : "")}
              pathLength={1}
              d={e.d}
            />
          ))}
        </svg>

        <div className={styles.change} ref={changeRef}>
          <p className={styles.changeVendor}>
            {change.vendor} · {change.version}
            {changeState === "fixture" ? <span className="ex">Example data</span> : null}
          </p>
          <h2 className={styles.changeTitle}>{change.title}</h2>
          <p className={styles.changeField}>{change.removedFieldPaths.join(", ")} — removed</p>
        </div>

        <ol className={styles.rail}>
          {clients.map((client) => (
            <li key={client}>
              <h3 className={styles.groupName}>{client}</h3>
              <ol className={styles.nodes}>
                {workflows.filter((w) => w.client === client).map((w) => {
                  const st = hits.has(w._id) ? (shown[w._id] ?? "watching") : "ok";
                  return (
                    <li
                      key={w._id}
                      className={styles.node + " " + (st === "hit" ? styles.nodeHit : st === "fixed" ? styles.nodeFixed : st === "ok" ? styles.nodeOk : "")}
                      ref={(el) => { if (el) nodeRefs.current.set(w._id, el); }}
                    >
                      <span className={styles.nodeDot} aria-hidden="true" />
                      <span className={styles.mark + " " + styles["mark_" + w.platform]}>{PLATFORM_MARK[w.platform]}</span>
                      <span className={styles.nodeName}>{w.name}</span>
                      <span className={styles.nodeState}>
                        {st === "hit" ? "Will break" : st === "fixed" ? "Fixed" : st === "ok" ? "Fine" : "Watching"}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </li>
          ))}
        </ol>
      </div>

      <div className={styles.go}>
        <Link className="btn primary" to="/break">See the fix Mend tested</Link>
        <button type="button" className={styles.replay} onClick={replay}>Watch the break again</button>
      </div>

      <details>
        <summary className={styles.summary}>Details</summary>
        <p className={styles.tech}>
          Stripe {change.version} removed <code>{change.removedFieldPaths[0]}</code>. Mend matched every
          workflow definition against the removed field and tested each fix on last month's real runs.
        </p>
      </details>
    </section>
  );
}
