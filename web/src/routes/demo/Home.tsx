import { Link } from "react-router-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Approval, Impact, Workflow } from "@core/types";
import { demoApproval, demoImpacts, demoWorkflows } from "../../fixtures/demo.ts";
import { useApprovals, useImpacts, useMe, useWorkflows } from "../../lib/hooks.ts";
import { useEvents, type StageEvent } from "../../lib/useEvents.ts";
import styles from "./Home.module.css";

const plural = (n: number, word: string) =>
  `${new Intl.NumberFormat("en-GB").format(n)} ${new Intl.PluralRules("en-GB").select(n) === "one" ? word : `${word}s`}`;

/** Round 5's greeting speaks to the person: a daypart and their name when we know it. */
const greeting = (login?: string) => {
  const h = new Date().getHours();
  const part = h < 12 ? "Morning" : h < 18 ? "Afternoon" : "Evening";
  const name = login && login !== "demo" ? `, ${login}` : "";
  return `${part}${name}.`;
};

const FIXTURE_FIXED = [demoApproval, { ...demoApproval, _id: "ap-2" }, { ...demoApproval, _id: "ap-3" }];

type Card = { workflow: Pick<Workflow, "_id" | "name" | "client">; impact: Impact; fixed: boolean };

/** SSE frames → the impacts a break just landed and the workflowIds Approve settled. */
function livePipeline(events: StageEvent[]) {
  const landed = new Map<string, Impact>();
  const fixFor = new Map<string, string>(); // matched/proved docs carry fixId → workflowId
  const settled = new Set<string>();
  for (const e of [...events].reverse()) {
    const d = e.doc as Partial<Impact & Approval & { workflowId?: string }>;
    if (e.stage === "flagged" && d.workflowId) landed.set(d.workflowId, d as Impact);
    if ((e.stage === "matched" || e.stage === "proved") && d.fixId && d.workflowId) fixFor.set(d.fixId, d.workflowId);
    if (e.stage === "approved" && d.decision === "approved" && d.fixId) {
      const w = fixFor.get(d.fixId);
      if (w) settled.add(w);
    }
  }
  return { landed, settled };
}

export function Home() {
  const { data: workflows, state } = useWorkflows(demoWorkflows);
  const { data: impacts, state: impactState, reload } = useImpacts(demoImpacts);
  const { data: fixed, state: fixedState, reload: reloadFixed } = useApprovals(FIXTURE_FIXED);
  const { data: me } = useMe();
  // A flagged impact or a new approval on the stream refreshes the page in place;
  // the same frames drive the landing/morph below.
  const { events, state: stream } = useEvents(50, () => (reload(), reloadFixed()));
  const { landed, settled } = useMemo(() => livePipeline(events), [events]);
  const example = state === "fixture" || impactState === "fixture";
  const byId = useMemo(() => new Map(impacts.map((i) => [i.workflowId, i])), [impacts]);

  const card = (id: string, isFixed: boolean): Card => {
    const impact = landed.get(id) ?? byId.get(id)!;
    const workflow = workflows.find((w) => w._id === id) ?? { _id: id, name: impact.node, client: impact.client };
    return { workflow, impact, fixed: isFixed };
  };
  // Live landings lead — the newest break is the story. Fixture impacts queue behind.
  const needs = [...new Set([...[...landed.keys()].reverse(), ...byId.keys()])].filter((id) => !settled.has(id));
  // Live only: an impact the API still lists is an open incident — show its card
  // even when an earlier approve frame already settled it locally (#687).
  const open = needs.length ? needs : impactState === "fixture" ? [] : [...byId.keys()];

  // An approved break morphs in place for a beat, then the workflow settles
  // back into the healthy list.
  const [morphing, setMorphing] = useState<Card | null>(null);
  const morphed = useRef(new Set<string>());
  useEffect(() => {
    if (morphing) return;
    const id = [...settled].find((w) => !morphed.current.has(w));
    if (id && (byId.has(id) || landed.has(id))) {
      morphed.current.add(id);
      setMorphing(card(id, true));
    }
  });
  useEffect(() => {
    if (!morphing) return;
    const t = setTimeout(() => setMorphing(null), 1600);
    return () => clearTimeout(t);
  }, [morphing]);

  // "checked Ns ago" ticks off real events.
  const [now, setNow] = useState(() => Date.now());
  const lastEvent = useRef<number | null>(null);
  const head = events[0];
  useEffect(() => {
    if (head) lastEvent.current = Date.now();
  }, [head]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const checked = lastEvent.current === null ? "just now" : `${Math.round((now - lastEvent.current) / 1000)}s ago`;

  const shown = morphing ?? (open.length ? card(open[0], false) : null);
  const healthy = workflows.filter((w) => !open.includes(w._id));
  const brokeMore = open.length - 1;
  // The "ran fine" count excludes the one that needs you — and only shows while
  // something does; "Everything ran fine" already covers the all-clear.
  const others = workflows.length - (shown ? 1 : 0);

  return (
    <section>
      <p className={styles.meta}>
        <span className={`${styles.live} ${stream === "live" ? styles.on : ""}`}>
          <span className={styles.liveDot} aria-hidden="true" />
          Watching {plural(workflows.length, "automation")} · checked {checked}
        </span>{" "}
        {example && <span className="ex">Example data</span>}
      </p>
      <div className={styles.hello}>
        <div>
          <h1 className={styles.h1}>
            {shown
              ? `${greeting(me?.user?.login)} ${shown.workflow.name} needs you — Mend has the fix.`
              : `${greeting(me?.user?.login)} Everything ran fine today.`}
          </h1>
          <p className="lede">
            Mend looks after the {plural(workflows.length, "automation")} that do jobs for you on their own,
            like posting alerts and sending reminders.
            {brokeMore > 0 ? ` ${brokeMore} more broke too — this one needs you first.` : ""}
            {shown && others > 0 ? ` The other ${plural(others, "automation")} ran fine today.` : ""}
          </p>
        </div>
        {fixed.approvals.length > 0 && (
          <div>
            <div className={styles.tally}>
              <div className={styles.m}><b>{fixed.approvals.length}</b><span>Mend fixed</span></div>
            </div>
            <p className={styles.note}>This month{fixedState === "fixture" ? <> · <span className="ex">Example data</span></> : null}</p>
          </div>
        )}
      </div>

      <div className={styles.cols}>
        <section aria-labelledby="need-t">
          <h2 className={styles.section} id="need-t">Needs you</h2>
          {shown ? (
            <article className={`${styles.need} ${styles.land}`} key={shown.workflow._id}>
              <h2 className={styles.title}>{shown.workflow.name}</h2>
              <p className={styles.what}>
                Since Tuesday it has posted this in Slack <b>#renewals</b> every morning:
              </p>
              <div className="msg" role="img" aria-label={`Slack message from Renewals alert: Renewal due: ${shown.fixed ? shown.impact.client : "undefined"}`}>
                <span className="av" aria-hidden="true">R</span>
                <p className="who">Renewals alert <small>Today 8:00 am</small></p>
                <p className="say">
                  Renewal due:{" "}
                  {shown.fixed ? (
                    <span className="good">{shown.impact.client}</span>
                  ) : (
                    <span className={`bad ${landed.has(shown.workflow._id) ? styles.pulse : ""}`}>undefined</span>
                  )}
                </p>
              </div>
              <div className={styles.row}>
                <Link className="btn primary" to="/break">See the fix</Link>
                <p>Already tested. Takes one tap to approve.</p>
              </div>
            </article>
          ) : (
            <p className={styles.what}>Nothing needs you right now.</p>
          )}
        </section>
        <section aria-labelledby="ok-t">
          <h2 className={styles.section} id="ok-t">Everything else is fine</h2>
          <ul className={styles.calm}>
            {healthy.map((w) => (
              <li key={w._id} className={settled.has(w._id) ? styles.settle : undefined}>
                <span>{w.name}<span className={styles.when}>{w.client}</span></span>
                <span className={styles.st}><span className="dot ok" aria-hidden="true"></span>Healthy</span>
              </li>
            ))}
          </ul>
          <p className={styles.foot}>
            All healthy. <Link className="textlink" to="/workflows">Show all</Link>
          </p>
        </section>
      </div>
    </section>
  );
}
