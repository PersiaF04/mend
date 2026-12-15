import { Fragment, useState } from "react";
import type { AuditEvent } from "@core/types";
import { apiGet } from "../../lib/api.ts";
import { useApi } from "../../lib/useApi.ts";
import styles from "./activity.module.css";

export const PAGE_SIZE = 8;

const t = (day: number, h: number, m: number) => new Date(2026, 0, day, h, m);

/** Short fixture builder: the display sentence lives in detail.summary. */
const ev = (n: number, actor: string, action: AuditEvent["action"], summary: string, at: Date): AuditEvent => ({
  _id: `audit-${n}`,
  workspaceId: "ws-acme",
  actor,
  action,
  target: { type: "fix", id: `fix-${n}` },
  detail: { summary },
  at,
});

// TODO: wire GET /api/audit?cursor= — this fixture stands in for the API pages.
export const EVENTS: AuditEvent[] = [
  ev(30, "system", "apply", "applied the invoice fix on n8n, Make and Zapier", t(12, 14, 32)),
  ev(29, "persia", "approve", "approved the invoice fix", t(12, 14, 31)),
  ev(28, "system", "create", "opened a fix for the Stripe v2026 webhook rename", t(12, 14, 18)),
  ev(27, "amelia", "reject", "rejected the CRM sync fix — wants a replay first", t(12, 13, 55)),
  ev(26, "system", "connect", "connected Zapier for Northwind", t(12, 13, 40)),
  ev(25, "persia", "invite", "invited amelia@northwind.agency", t(12, 13, 12)),
  ev(24, "amelia", "join", "joined the workspace", t(12, 13, 9)),
  ev(23, "system", "update", "updated the blast-radius map after the Shopify deprecations", t(12, 12, 48)),
  ev(22, "persia", "sign-in", "signed in", t(12, 12, 2)),
  ev(21, "system", "apply", "applied the rate-limit retry on all three platforms", t(12, 11, 57)),
  ev(20, "persia", "approve", "approved the warehouse sync patch", t(12, 11, 20)),
  ev(19, "system", "create", "drafted a fix for the Shopify orders webhook", t(12, 11, 4)),
  ev(18, "amelia", "approve", "approved the fulfilment fix", t(12, 10, 47)),
  ev(17, "system", "apply", "applied the fulfilment fix on Make", t(12, 10, 46)),
  ev(16, "system", "connect", "connected Make for Lighthouse Co", t(12, 10, 15)),
  ev(15, "persia", "reject", "rejected the Zendesk fix — too broad", t(12, 9, 58)),
  ev(14, "system", "create", "opened a fix for the Zendesk ticket trigger", t(12, 9, 51)),
  ev(13, "system", "apply", "applied the fix on n8n, Make and Zapier", t(12, 9, 42)),
  ev(12, "persia", "approve", "approved the invoice fix", t(12, 9, 41)),
  ev(11, "amelia", "connect", "connected n8n for Acme", t(12, 9, 30)),
  ev(10, "system", "update", "re-scanned 14 workflows after the Airtable changelog", t(12, 9, 12)),
  ev(9, "persia", "invite", "invited sam@lighthouse.co", t(12, 8, 58)),
  ev(8, "sam", "join", "joined the workspace", t(12, 8, 55)),
  ev(7, "system", "create", "opened a fix for the Slack message action", t(12, 8, 40)),
  ev(6, "system", "disconnect", "disconnected the old Zapier account", t(12, 8, 22)),
  ev(5, "persia", "connect", "connected Zapier for Acme", t(12, 8, 5)),
  ev(4, "system", "delete", "removed the archived staging scan", t(11, 17, 44)),
  ev(3, "amelia", "approve", "approved the billing fix", t(11, 16, 31)),
  ev(2, "system", "apply", "applied the billing fix on n8n", t(11, 16, 30)),
  ev(1, "persia", "sign-in", "signed in", t(11, 9, 2)),
];

const actorName = (actor: string) =>
  actor === "system" ? "Mend" : actor.replace(/^slack:/, "").replace(/^./, (c) => c.toUpperCase());

const timeOf = (at: Date) => `${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")}`;

const summary = (e: AuditEvent) =>
  typeof e.detail?.summary === "string" ? e.detail.summary : `${e.action} ${e.target.type} ${e.target.id}`;

const sorted = [...EVENTS].sort((a, b) => b.at.getTime() - a.at.getTime());

type AuditPage = { events: AuditEvent[]; nextCursor: string | null };

/** API events arrive with ISO strings; the fixture already holds Date objects. */
const norm = (e: AuditEvent) => ({ ...e, at: e.at instanceof Date ? e.at : new Date(e.at) });
const dayName = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const auto = (e: AuditEvent) => (typeof e.detail?.automation === "string" ? e.detail.automation : null);

export function Activity() {
  const { data, state } = useApi<AuditPage>("/api/audit", { events: EVENTS, nextCursor: null });
  const [shown, setShown] = useState(PAGE_SIZE);
  const [extra, setExtra] = useState<AuditEvent[]>([]);
  // undefined until the user has paged — before that, the first response's cursor rules.
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const live = state === "live";
  const nextCursor = cursor === undefined ? data.nextCursor : cursor;
  const fetched = data.events.length + extra.length;
  const done = live ? nextCursor === null && shown >= fetched : shown >= sorted.length;
  const rows = [...data.events.map(norm), ...extra]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, shown);

  async function loadMore() {
    if (live && nextCursor) {
      const page = await apiGet<AuditPage>(`/api/audit?cursor=${encodeURIComponent(nextCursor)}`).catch(() => null);
      if (page) {
        setExtra((xs) => [...xs, ...page.events.map(norm)]);
        setCursor(page.nextCursor);
      }
    }
    setShown((n) => n + PAGE_SIZE);
  }

  const groups: { day: string; items: AuditEvent[] }[] = [];
  for (const e of rows) {
    const day = dayName(e.at);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.items.push(e);
    else groups.push({ day, items: [e] });
  }

  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Activity</h1>
      <p className={styles.lede}>everything Mend did, in order</p>
      <ol className={styles.list}>
        {groups.map((g) => (
          <Fragment key={g.day}>
            <li role="presentation" className={styles.day}>
              {g.day}
            </li>
            {g.items.map((e) => (
              <li className={styles.item} key={e._id}>
                <span className={`${styles.dot} ${e.actor === "system" ? styles.mend : styles.person}`} aria-hidden="true" />
                <span className={styles.body}>
                  <strong>{actorName(e.actor)}</strong> {summary(e)} {auto(e) ? <span className={styles.auto}>{auto(e)}</span> : null}
                </span>
                <span aria-hidden="true">·</span>{" "}
                <time className={styles.time} dateTime={e.at.toISOString()}>{timeOf(e.at)}</time>
              </li>
            ))}
          </Fragment>
        ))}
      </ol>
      {done ? (
        <p className={styles.end}>That&apos;s everything</p>
      ) : (
        <button type="button" className={styles.more} onClick={() => void loadMore()}>
          Load more
        </button>
      )}
    </section>
  );
}
