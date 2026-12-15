import { Link } from "react-router-dom";
import { demoApproval, demoImpacts, demoWorkflows } from "../../fixtures/demo.ts";
import { useApprovals, useImpacts, useMe, useWorkflows } from "../../lib/hooks.ts";
import { useLive } from "../../lib/useEvents.ts";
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

export function Home() {
  const { data: workflows, state } = useWorkflows(demoWorkflows);
  const { data: impacts, state: impactState, reload } = useImpacts(demoImpacts);
  const { data: fixed, state: fixedState, reload: reloadFixed } = useApprovals(FIXTURE_FIXED);
  const { data: me } = useMe();
  // A flagged impact or a new approval on the stream refreshes the page in place.
  useLive(() => (reload(), reloadFixed()));
  const example = state === "fixture" || impactState === "fixture";
  const affected = new Set(impacts.map((i) => i.workflowId));
  const healthy = workflows.filter((w) => !affected.has(w._id));
  const first = impacts.length ? workflows.find((w) => w._id === impacts[0].workflowId) : undefined;

  return (
    <section>
      <p className={styles.meta}>
        Watching {plural(workflows.length, "automation")} · checked just now {example ? <span className="ex">Example data</span> : null}
      </p>
      <div className={styles.hello}>
        <div>
          <h1 className={styles.h1}>
            {affected.size
              ? `${greeting(me?.user?.login)} ${affected.size === 1 ? "One" : affected.size} of your automations broke. Mend has the fix.`
              : `${greeting(me?.user?.login)} Everything ran fine today.`}
          </h1>
          <p className="lede">
            Mend looks after the {plural(workflows.length, "automation")} that do jobs for you on their own,
            like posting alerts and sending reminders.
            {affected.size ? ` The other ${plural(healthy.length, "automation")} ran fine today.` : ""}
          </p>
        </div>
        <div>
          <div className={styles.tally}>
            <div className={styles.m}><b>{fixed.approvals.length}</b><span>Mend fixed</span></div>
            <div><b>0</b><span>You fixed</span></div>
          </div>
          <p className={styles.note}>This month{fixedState === "fixture" ? <> · <span className="ex">Example data</span></> : null}</p>
        </div>
      </div>

      <div className={styles.cols}>
        <section aria-labelledby="need-t">
          <h2 className={styles.section} id="need-t">Needs you</h2>
          {first ? (
            <article className={styles.need}>
              <h2 className={styles.title}>{first.name}</h2>
              <p className={styles.what}>
                Since Tuesday it has posted this in Slack <b>#renewals</b> every morning:
              </p>
              <div className="msg" role="img" aria-label="Slack message from Renewals alert: Renewal due: undefined">
                <span className="av" aria-hidden="true">R</span>
                <p className="who">Renewals alert <small>Today 8:00 am</small></p>
                <p className="say">Renewal due: <span className="bad">undefined</span></p>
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
              <li key={w._id}>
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
