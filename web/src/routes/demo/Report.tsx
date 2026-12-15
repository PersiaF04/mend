import { useApi } from "../../lib/useApi.ts";
import styles from "./Report.module.css";

/** Mirrors ReportModelSchema (src/report/model.ts, #395) for the client report page. */
interface ReportModel {
  client: { id: string; name: string };
  month: string;
  stats: {
    workflowsWatched: number;
    runsWatched: number;
    breaksCaughtBefore: number;
    breaksAfter: number;
    silentBreaksCaught: number;
    badRecordsAfterFix: number;
  };
  fixesProven: {
    workflow: string;
    summary: string;
    replayed: number;
    passed: number;
    approvedBy: string;
    approvedAt: string;
  }[];
  generatedAt: string;
}

/** Fixture report so the printable page never renders blank without /api (#465). */
const demoReport: ReportModel = {
  client: { id: "cl-acme", name: "Acme Ltd" },
  month: "2026-12",
  stats: {
    workflowsWatched: 3,
    runsWatched: 148,
    breaksCaughtBefore: 1,
    breaksAfter: 0,
    silentBreaksCaught: 0,
    badRecordsAfterFix: 0,
  },
  fixesProven: [
    {
      workflow: "Send invoice",
      summary: "Read the subscription id from its new Stripe location.",
      replayed: 50,
      passed: 50,
      approvedBy: "persia",
      approvedAt: "2026-12-14T12:15:00Z",
    },
    {
      workflow: "Renewal alerts",
      summary: "Read the subscription id from its new Stripe location.",
      replayed: 12,
      passed: 12,
      approvedBy: "persia",
      approvedAt: "2026-12-14T18:40:00Z",
    },
  ],
  generatedAt: "2026-12-14T20:00:00Z",
};

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function Report() {
  const { data: r } = useApi("/api/clients/cl-acme/report", demoReport);
  const stats: [string, number][] = [
    ["Workflows watched", r.stats.workflowsWatched],
    ["Runs watched", r.stats.runsWatched],
    ["Breaks caught first", r.stats.breaksCaughtBefore],
    ["Breaks that reached you", r.stats.breaksAfter],
    ["Silent breaks caught", r.stats.silentBreaksCaught],
    ["Bad records after a fix", r.stats.badRecordsAfterFix],
  ];

  return (
    <section className={styles.page}>
      <p className="label">Mend</p>
      <h1 className={styles.h1}>{r.client.name} — {r.month}</h1>
      <p className={styles.say}>The month, in one page. What Mend watched, caught and proved.</p>

      <div className={styles.grid}>
        {stats.map(([label, n]) => (
          <div className={`${styles.stat}${label === "Breaks caught first" ? ` ${styles.primary}` : ""}`} key={label}>
            <span className={styles.n}>{n}</span>
            <span className={styles.statLabel}>{label}</span>
          </div>
        ))}
      </div>

      <h2 className={styles.h2}>Fixes proven this month</h2>
      <div className={styles.table} role="table" aria-label="Fixes proven">
        {r.fixesProven.map((f) => (
          <div className={styles.tr} role="row" key={f.workflow}>
            <div role="cell">
              <b>{f.workflow}</b>
              <small className={styles.sum}>{f.summary}</small>
            </div>
            <div role="cell" className={styles.runs}>
              {f.passed}/{f.replayed} right
            </div>
            <div role="cell" className={styles.by}>
              {f.approvedBy} · {day(f.approvedAt)}
            </div>
          </div>
        ))}
      </div>
      <p className={styles.meta}>Generated {day(r.generatedAt)} · every fix was replayed on recorded runs before approval.</p>
    </section>
  );
}
