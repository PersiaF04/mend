import { Link } from "react-router-dom";
import { demoImpacts, demoWorkflows } from "../../fixtures/demo.ts";
import { useApi } from "../../lib/useApi.ts";
import styles from "./Home.module.css";

const plural = (n: number, word: string) =>
  `${new Intl.NumberFormat("en-GB").format(n)} ${new Intl.PluralRules("en-GB").select(n) === "one" ? word : `${word}s`}`;

export function Home() {
  const { data: workflows } = useApi("/api/workflows", demoWorkflows);
  const { data: impacts } = useApi("/api/impacts", demoImpacts);
  const affected = new Set(impacts.map((i) => i.workflowId));
  const healthy = workflows.filter((w) => !affected.has(w._id));
  const first = impacts.length ? workflows.find((w) => w._id === impacts[0].workflowId) : undefined;

  return (
    <section>
      <div className={styles.hello}>
        <div>
          <h1 className={styles.h1}>{affected.size ? `${plural(affected.size, "automation")} need you` : "Everything is healthy"}</h1>
          <p className="lede">
            Mend looks after the {plural(workflows.length, "automation")} that do jobs for you on their own,
            like posting alerts and sending reminders.
          </p>
        </div>
        <div className={styles.tally}>
          <div className={styles.m}><b>3</b><span>Mend fixed</span></div>
          <div><b>1</b><span>You fixed</span></div>
          <div><b>{affected.size}</b><span>Needs you</span></div>
        </div>
        <p className={styles.note}>This month · <span className="ex">Example data</span></p>
      </div>

      <div className={styles.cols}>
        <section className={styles.need} aria-labelledby="need-t">
          <h2 className={styles.section} id="need-t">Needs you</h2>
          {first ? (
            <>
              <p className={styles.what}>
                Since Tuesday <b>{first.name}</b> for <b>{first.client}</b> has posted this in Slack <b>#renewals</b> every morning:
              </p>
              <div className="msg" role="img" aria-label="Slack message from Renewals alert: Renewal due: undefined">
                <span className="av" aria-hidden="true">R</span>
                <p className="who">Renewals alert <small>Today 8:00 am</small></p>
                <p className="say">Renewal due: <span className="bad">undefined</span></p>
              </div>
              <div className={styles.row}>
                <Link className="btn primary" to="/break">See the fix</Link>
                <p>Mend tested a fix on last month's real alerts.</p>
              </div>
            </>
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
          <p className={styles.foot}>Mend checks them after every vendor change.</p>
        </section>
      </div>
    </section>
  );
}
