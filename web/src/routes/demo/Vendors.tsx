import { useMemo } from "react";
import { Link } from "react-router-dom";
import { demoChange, demoImpacts } from "../../fixtures/demo.ts";
import { useImpacts } from "../../lib/hooks.ts";
import { useApi } from "../../lib/useApi.ts";
import { CountUp, useStagger } from "../../components/motion/index.ts";
import styles from "./Vendors.module.css";

/** One upcoming vendor change on the calendar (#466). Severity is the worst hit it
 *  could cause: high = reads a removed field raw; medium = removed via a native
 *  node, or changed via HTTP; low = changed via a native node. */
export interface VendorEntry {
  vendor: string;
  title: string;
  date: string; // YYYY-MM-DD the change reaches customers
  severity: "high" | "medium" | "low";
  note: string;
  /** The vendor change's id; impacts join on it (Impact.changeId, #881). */
  changeId?: string;
}

const demoVendorChanges: VendorEntry[] = [
  {
    vendor: "Stripe",
    title: "invoice.subscription moves under subscription_details",
    date: "2026-01-05",
    severity: "high",
    note: "Reads invoice.subscription directly — the renewal alerts would say undefined.",
    changeId: demoChange._id,
  },
  {
    vendor: "n8n",
    title: "Webhook payload v2 ships in the next n8n release",
    date: "2026-01-12",
    severity: "medium",
    note: "Header/body split changes; Mend watches the first runs after upgrade.",
  },
  {
    vendor: "Slack",
    title: "chat.postMessage rate limit tightens to 1 msg/sec/channel",
    date: "2026-01-20",
    severity: "low",
    note: "Burst sends queue instead of failing; only batch reports feel it.",
  },
];

const SEVERITY: Record<VendorEntry["severity"], string> = {
  high: "Could break",
  medium: "Watch",
  low: "Fine",
};

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/** /vendors — the upcoming vendor-changes calendar, newest date first, grouped by day. */
export function Vendors() {
  const { data, state } = useApi("/api/changes", demoVendorChanges);
  const { data: impacts } = useImpacts(demoImpacts);
  // #881: automations a change would break, counted once per workflow.
  const hitCount = useMemo(() => {
    const byChange = new Map<string, Set<string>>();
    for (const i of impacts) byChange.set(i.changeId, (byChange.get(i.changeId) ?? new Set<string>()).add(i.workflowId));
    return byChange;
  }, [impacts]);
  // #988: rows rise in 20ms apart down the calendar as it first shows.
  const { row } = useStagger();
  let n = 0;
  const groups = new Map<string, VendorEntry[]>();
  for (const e of [...data].sort((a, b) => a.date.localeCompare(b.date))) {
    groups.set(e.date, [...(groups.get(e.date) ?? []), e]);
  }
  return (
    <section className={styles.page}>
      <h1 className={styles.h1}>What's changing on your vendors.</h1>
      <p className={styles.lede}>
        Mend reads every change note your platforms publish and shows when it lands.
        {state === "fixture" && <span className="ex">Example data</span>}
      </p>
      {[...groups.entries()].map(([date, entries]) => (
        <section key={date} className={styles.day} aria-label={dayLabel(date)}>
          <h2 className={styles.date}>{dayLabel(date)}</h2>
          <ul className={styles.list}>
            {entries.map((e) => {
              const hits = e.changeId ? (hitCount.get(e.changeId)?.size ?? 0) : 0;
              const s = row(n++);
              return (
                <li key={e.title} className={`${styles.row} ${s.className}`} style={s.style}>
                  <span className={styles.badge} data-sev={e.severity}>{SEVERITY[e.severity]}</span>
                  <div className={styles.main}>
                    <p className={styles.vendor}>{e.vendor}</p>
                    <p className={styles.title}>{e.title}</p>
                    <p className={styles.note}>{e.note}</p>
                    {hits > 0 && (
                      <Link className={styles.impact} to="/workflows?risk=1">
                        <CountUp value={hits} /> {hits === 1 ? "automation" : "automations"} would break
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </section>
  );
}
