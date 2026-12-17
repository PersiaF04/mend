import { useSearchParams } from "react-router-dom";
import type { Client } from "@core/types";
import { useClients } from "../../lib/hooks.ts";
import { useApi } from "../../lib/useApi.ts";
import { CountUp, useStagger } from "../../components/motion/index.ts";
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

/** Demo workspace clients (#880): only picks the default subject when the URL names none. */
const CLIENTS: Client[] = [
  { _id: "cl-acme", workspaceId: "ws-demo", name: "Acme Ltd", createdAt: new Date("2026-01-05") },
  { _id: "cl-bronte", workspaceId: "ws-demo", name: "Brontë Bakery", createdAt: new Date("2026-01-12") },
  { _id: "cl-castor", workspaceId: "ws-demo", name: "Castor & Finch", createdAt: new Date("2026-02-02") },
];

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function Report() {
  const [params] = useSearchParams();
  const { data: clients } = useClients(CLIENTS);
  // /clients links to its detail view with ?id= (clients.tsx); accept ?client= too.
  // No id → the first workspace client; the fixture list keeps that cl-acme offline.
  const clientId = params.get("id") ?? params.get("client") ?? clients[0]?._id ?? demoReport.client.id;
  const { data: r, state } = useApi(`/api/clients/${encodeURIComponent(clientId)}/report`, demoReport);
  const stats: [string, number][] = [
    ["Workflows watched", r.stats.workflowsWatched],
    ["Runs watched", r.stats.runsWatched],
    ["Breaks caught first", r.stats.breaksCaughtBefore],
    ["Breaks that reached you", r.stats.breaksAfter],
    ["Silent breaks caught", r.stats.silentBreaksCaught],
    ["Bad records after a fix", r.stats.badRecordsAfterFix],
  ];
  // #988: the tiles then the proven fixes rise in 20ms apart as the page first shows.
  const { row } = useStagger();

  return (
    <section className={styles.page}>
      <p className="label">Mend</p>
      <h1 className={styles.h1}>{r.client.name} — {r.month}</h1>
      <p className={styles.say}>
        The month, in one page. What Mend watched, caught and proved.{" "}
        {state === "fixture" && <span className="ex">Example data</span>}
      </p>

      <div className={styles.grid}>
        {stats.map(([label, n], i) => (
          <div className={`${styles.stat}${label === "Breaks caught first" ? ` ${styles.primary}` : ""} ${row(i).className}`} style={row(i).style} key={label}>
            <span className={styles.n}><CountUp value={n} /></span>
            <span className={styles.statLabel}>{label}</span>
          </div>
        ))}
      </div>

      <h2 className={styles.h2}>Fixes proven this month</h2>
      <div className={styles.table} role="table" aria-label="Fixes proven">
        {r.fixesProven.map((f, i) => (
          <div className={`${styles.tr} ${row(stats.length + i).className}`} style={row(stats.length + i).style} role="row" key={f.workflow}>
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
