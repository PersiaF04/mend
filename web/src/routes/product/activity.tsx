import { Fragment, useState } from "react";
import type { AuditEvent } from "@core/types";
import { apiGet } from "../../lib/api.ts";
import { useAudit } from "../../lib/hooks.ts";
import { Skeleton, useStagger } from "../../components/motion/index.ts";
import styles from "./activity.module.css";

export const PAGE_SIZE = 8;

const t = (day: number, h: number, m: number) => new Date(2026, 0, day, h, m);

/** Short fixture builder: the display sentence lives in detail.summary. */
// fix-lifecycle events share a fix id so the rail can group them into chains;
// everything else gets the target type the real API would use.
const NONFIX_TARGET: Partial<Record<AuditEvent["action"], string>> = {
  connect: "connection", disconnect: "connection", invite: "invite", join: "member",
  "sign-in": "session", update: "scan", delete: "scan",
};
const ev = (n: number, actor: string, action: AuditEvent["action"], summary: string, at: Date, fixId?: string): AuditEvent => ({
  _id: `audit-${n}`,
  workspaceId: "ws-acme",
  actor,
  action,
  target: fixId ? { type: "fix", id: fixId } : { type: NONFIX_TARGET[action] ?? action, id: `${action}-${n}` },
  detail: { summary },
  at,
});

// TODO: wire GET /api/audit?cursor= — this fixture stands in for the API pages.
export const EVENTS: AuditEvent[] = [
  ev(30, "system", "apply", "applied the invoice fix on n8n, Make and Zapier", t(12, 14, 32), "fix-invoice"),
  ev(29, "persia", "approve", "approved the invoice fix", t(12, 14, 31), "fix-invoice"),
  ev(28, "system", "create", "opened a fix for the Stripe v2026 webhook rename", t(12, 14, 18), "fix-stripe-webhook"),
  ev(27, "amelia", "reject", "rejected the CRM sync fix — asked to see it work again first", t(12, 13, 55), "fix-crm-sync"),
  ev(26, "system", "connect", "connected Zapier for Northwind", t(12, 13, 40)),
  ev(25, "persia", "invite", "invited amelia@northwind.agency", t(12, 13, 12)),
  ev(24, "amelia", "join", "joined the workspace", t(12, 13, 9)),
  ev(23, "system", "update", "updated the blast-radius map after the Shopify deprecations", t(12, 12, 48)),
  ev(22, "persia", "sign-in", "signed in", t(12, 12, 2)),
  ev(21, "system", "apply", "applied the rate-limit retry on all three platforms", t(12, 11, 57), "fix-rate-limit"),
  ev(20, "persia", "approve", "approved the warehouse sync patch", t(12, 11, 20), "fix-warehouse-sync"),
  ev(19, "system", "create", "drafted a fix for the Shopify orders webhook", t(12, 11, 4), "fix-shopify-orders"),
  ev(18, "amelia", "approve", "approved the fulfilment fix", t(12, 10, 47), "fix-fulfilment"),
  ev(17, "system", "apply", "applied the fulfilment fix on Make", t(12, 10, 46), "fix-fulfilment"),
  ev(16, "system", "connect", "connected Make for Lighthouse Co", t(12, 10, 15)),
  ev(15, "persia", "reject", "rejected the Zendesk fix — too broad", t(12, 9, 58), "fix-zendesk"),
  ev(14, "system", "create", "opened a fix for the Zendesk ticket trigger", t(12, 9, 51), "fix-zendesk"),
  ev(13, "system", "apply", "applied the fix on n8n, Make and Zapier", t(12, 9, 42), "fix-invoice"),
  ev(12, "persia", "approve", "approved the invoice fix", t(12, 9, 41), "fix-invoice"),
  ev(11, "amelia", "connect", "connected n8n for Acme", t(12, 9, 30)),
  ev(10, "system", "update", "re-scanned 14 workflows after the Airtable changelog", t(12, 9, 12)),
  ev(9, "persia", "invite", "invited sam@lighthouse.co", t(12, 8, 58)),
  ev(8, "sam", "join", "joined the workspace", t(12, 8, 55)),
  ev(7, "system", "create", "opened a fix for the Slack message action", t(12, 8, 40), "fix-slack-action"),
  ev(6, "system", "disconnect", "disconnected the old Zapier account", t(12, 8, 22)),
  ev(5, "persia", "connect", "connected Zapier for Acme", t(12, 8, 5)),
  ev(4, "system", "delete", "removed the archived staging scan", t(11, 17, 44)),
  ev(3, "amelia", "approve", "approved the billing fix", t(11, 16, 31), "fix-billing"),
  ev(2, "system", "apply", "applied the billing fix on n8n", t(11, 16, 30), "fix-billing"),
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
  const { data, state } = useAudit(EVENTS);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [extra, setExtra] = useState<AuditEvent[]>([]);
  const [busy, setBusy] = useState(false);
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
    setBusy(true);
    try {
      if (live && nextCursor) {
        const page = await apiGet<AuditPage>(`/api/audit?cursor=${encodeURIComponent(nextCursor)}`).catch(() => null);
        if (page) {
          setExtra((xs) => [...xs, ...page.events.map(norm)]);
          setCursor(page.nextCursor);
        }
      }
      setShown((n) => n + PAGE_SIZE);
    } finally {
      setBusy(false);
    }
  }

  // #988: each page of rows rises in 20ms apart as it lands — the first page on
  // load, the next on Load more; rows already shown never replay.
  const { row } = useStagger();
  const at = new Map(rows.map((e, i) => [e._id, row(i % PAGE_SIZE)]));

  const groups: { day: string; items: AuditEvent[] }[] = [];
  for (const e of rows) {
    const day = dayName(e.at);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.items.push(e);
    else groups.push({ day, items: [e] });
  }

  // #811 — right rail: each fix as an opened → approved → applied chain, every
  // step an anchor link to its entry in the timeline.
  const stepLabel: Record<string, string> = { create: "opened", approve: "approved", apply: "applied", reject: "rejected" };
  // chain status glyph: done ✓, rejected ✗, still moving ↺ — always next to the word (#942)
  const chainGlyph: Record<string, string> = { apply: "✓", reject: "✗" };
  const byFix = new Map<string, AuditEvent[]>();
  for (const e of rows) {
    if (e.target.type !== "fix") continue;
    const chain = byFix.get(e.target.id);
    if (chain) chain.push(e);
    else byFix.set(e.target.id, [e]);
  }
  const chains = [...byFix.values()]
    .map((es) => [...es].sort((a, b) => a.at.getTime() - b.at.getTime()))
    .sort((a, b) => (b[b.length - 1]?.at.getTime() ?? 0) - (a[a.length - 1]?.at.getTime() ?? 0));

  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Activity</h1>
      <p className={styles.lede}>everything Mend did, in order</p>
      <div className={styles.cols}>
      <ol className={styles.list} aria-label="Activity timeline" aria-busy={busy}>
        {groups.length === 0 && (
          <li role="presentation" className={styles.empty}>
            Nothing logged yet — what Mend does will land here.
          </li>
        )}
        {groups.map((g) => (
          <Fragment key={g.day}>
            <li role="presentation" className={styles.day}>
              {g.day}
            </li>
            {g.items.map((e) => (
              <li className={`${styles.item} ${at.get(e._id)!.className}`} style={at.get(e._id)!.style} key={e._id} id={`ev-${e._id}`}>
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
        {/* While the next page is on its way, its first rows hold their space. */}
        {busy && [0, 1, 2].map((i) => (
          <li role="presentation" className={styles.item} key={`skeleton-${i}`}>
            <Skeleton width={i === 2 ? "60%" : "100%"} height="1.25rem" />
          </li>
        ))}
      </ol>

      <aside className={styles.rail} aria-label="Fix chains">
        <h2 className={styles.railTitle}>Fix chains</h2>
        {chains.length ? (
          <ol className={styles.chainList}>
            {chains.map((chain) => {
              const last = chain[chain.length - 1];
              return (
                <li key={chain[0].target.id} className={styles.chain}>
                  <p className={styles.chainHead}>
                    <code className={styles.chainId}>{chain[0].target.id}</code>
                    <span className={styles.chainState} data-step={last.action}>
                      <span aria-hidden="true">{chainGlyph[last.action] ?? "↺"}</span>{" "}
                      {stepLabel[last.action] ?? last.action}
                    </span>
                  </p>
                  <p className={styles.chainName}>{summary(chain.find((s) => s.action === "create") ?? chain[0])}</p>
                  <p className={styles.chainSteps}>
                    {chain.map((s, i) => (
                      <Fragment key={s._id}>
                        {i > 0 && <span aria-hidden="true"> → </span>}
                        <a className={styles.chainLink} data-step={s.action} href={`#ev-${s._id}`}>{stepLabel[s.action] ?? s.action}</a>
                      </Fragment>
                    ))}
                  </p>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className={styles.railNote}>No fixes tracked yet — each fix Mend opens will chain here.</p>
        )}
      </aside>
      </div>
      {done ? (
        <p className={styles.end}>That&apos;s everything</p>
      ) : (
        <button type="button" className={styles.more} data-primary disabled={busy} onClick={() => void loadMore()}>
          {busy ? "Loading more…" : "Load more"}
        </button>
      )}
    </section>
  );
}
