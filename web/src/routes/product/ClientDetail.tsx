/** One client (#240): its workflows, platform connections, reliability and incidents. */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Client, ConnectionView, Workflow } from "@core/types";
import styles from "./ClientDetail.module.css";

// Fixtures until lane P grows per-client reliability and incident reads — see #149.
const RELIABILITY = { ran: 128, failed: 3 }; // last 30 days
const INCIDENTS = [{ id: "chg-1", what: "Stripe's update could break Send invoice", state: "needs a decision" }];

type Data = { client: Client; connections: ConnectionView[]; workflows: Workflow[] };

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`);
  return (await res.json()) as T;
}

function Rows({ items }: { items: [label: string, aside: string][] }) {
  return (
    <ul className={styles.list}>
      {items.map(([label, aside]) => (
        <li key={label} className={styles.row}>
          <span>{label}</span>
          <span className={styles.dim}>{aside}</span>
        </li>
      ))}
    </ul>
  );
}

export function ClientDetail() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Data | "error" | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const client = await get<Client>(`/api/clients/${id}`);
        const [connections, every] = await Promise.all([
          get<ConnectionView[]>(`/api/connections?clientId=${id}`),
          // The engine API keys workflows by the client's name, not its id.
          get<Workflow[]>("/api/workflows"),
        ]);
        if (live) setData({ client, connections, workflows: every.filter((w) => w.client === client.name) });
      } catch {
        if (live) setData("error");
      }
    })();
    return () => {
      live = false;
    };
  }, [id]);

  if (data === "error") return <p className={styles.note}>We couldn't load this client. It may have been removed.</p>;
  if (!data) return <p className={styles.note}>Loading…</p>;

  const conn = (c: ConnectionView): [string, string] => [
    c.platform,
    c.status === "connected" ? `connected · key …${c.secretLast4}` : c.status === "error" ? (c.statusDetail ?? "a problem") : "not tested yet",
  ];

  return (
    <section className={styles.page}>
      <Link className={styles.back} to="/clients">
        ← All clients
      </Link>
      <h1 className={styles.title}>{data.client.name}</h1>
      {data.client.contactEmail && <p className={styles.note}>{data.client.contactEmail}</p>}
      <Link className={styles.primary} to="/onboarding/connect">
        Connect a platform
      </Link>
      <h2 className={styles.h2}>Reliability</h2>
      <p className={styles.note}>
        {Math.round(((RELIABILITY.ran - RELIABILITY.failed) / RELIABILITY.ran) * 100)}% of runs went through in the last 30 days —{" "}
        {RELIABILITY.failed} of {RELIABILITY.ran} failed.
      </p>
      <h2 className={styles.h2}>Workflows</h2>
      {data.workflows.length ? <Rows items={data.workflows.map((w) => [w.name, w.platform])} /> : <p className={styles.note}>No workflows yet.</p>}
      <h2 className={styles.h2}>Connections</h2>
      {data.connections.length ? <Rows items={data.connections.map(conn)} /> : <p className={styles.note}>Nothing connected yet.</p>}
      <h2 className={styles.h2}>Incidents</h2>
      <Rows items={INCIDENTS.map((i) => [i.what, i.state])} />
    </section>
  );
}
