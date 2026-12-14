import type { AuditAction } from "@core/types";
import styles from "./audit-filters.module.css";

export type { AuditAction };

export interface AuditRow {
  _id: string;
  actor: string;
  action: AuditAction;
  target: { type: string; id: string };
  at: string;
  detail?: Record<string, unknown>;
}
export interface AuditPage { events: AuditRow[]; nextCursor: string | null; }
export interface AuditFiltersProps {
  action: AuditAction | "";
  actor: string;
  onActionChange: (action: AuditAction | "") => void;
  onActorChange: (actor: string) => void;
  events: readonly AuditRow[];
  onExport?: (csv: string) => void;
  loading?: boolean;
}

export const AUDIT_ACTIONS: readonly { value: AuditAction; label: string }[] = [
  ["approve", "Approve"], ["apply", "Apply"], ["reject", "Reject"], ["connect", "Connect"],
  ["disconnect", "Disconnect"], ["invite", "Invite"], ["join", "Join"], ["create", "Create"],
  ["update", "Update"], ["delete", "Delete"], ["sign-in", "Sign in"],
].map(([value, label]) => ({ value: value as AuditAction, label }));

export function buildAuditUrl(p: { action?: AuditAction | ""; cursor?: string | null; limit?: number } = {}): string {
  const qs = new URLSearchParams();
  if (p.action) qs.set("action", p.action);
  if (p.cursor) qs.set("cursor", p.cursor);
  if (p.limit !== undefined) qs.set("limit", String(p.limit));
  const q = qs.toString();
  return q ? `/api/audit?${q}` : "/api/audit";
}

export async function fetchAuditPage(
  p: { action?: AuditAction | ""; cursor?: string | null; limit?: number; signal?: AbortSignal } = {},
): Promise<AuditPage> {
  const res = await fetch(buildAuditUrl(p), { credentials: "include", signal: p.signal });
  if (!res.ok) throw new Error(`Could not load activity (${res.status})`);
  return (await res.json()) as AuditPage;
}

export function filterAuditEvents(events: readonly AuditRow[], query: { action?: AuditAction | ""; actor?: string }): AuditRow[] {
  const needle = query.actor?.trim().toLowerCase() ?? "";
  return events.filter((e) => (!query.action || e.action === query.action) && (!needle || e.actor.toLowerCase().includes(needle)));
}

const csvCell = (raw: string) => (/[",\r\n]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw);

export function toCsv(events: readonly AuditRow[]): string {
  const rows = events.map((e) =>
    [e.at, e.actor, e.action, e.target.type, e.target.id, e.detail ? JSON.stringify(e.detail) : ""].map(csvCell).join(","),
  );
  return ["at,actor,action,target_type,target_id,detail", ...rows].join("\r\n");
}

export function downloadCsv(events: readonly AuditRow[], filename = "mend-audit.csv"): void {
  const url = URL.createObjectURL(new Blob([toCsv(events)], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: filename }).click();
  URL.revokeObjectURL(url);
}

export function AuditFilters({ action, actor, onActionChange, onActorChange, events, onExport, loading }: AuditFiltersProps) {
  const hasFilter = action !== "" || actor !== "";
  const exportRows = () => (onExport ? onExport(toCsv(events)) : downloadCsv(events));
  return (
    <section className={styles.bar} aria-label="Filter activity">
      <div className={styles.fieldGroup}>
        <label className={styles.label} htmlFor="audit-action">Action</label>
        <select id="audit-action" className={styles.control} value={action} onChange={(e) => onActionChange(e.target.value as AuditAction | "")}>
          <option value="">All actions</option>
          {AUDIT_ACTIONS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
        </select>
      </div>
      <div className={styles.fieldGroup}>
        <label className={styles.label} htmlFor="audit-actor">Person</label>
        <input id="audit-actor" type="search" className={styles.control} placeholder="Filter by person" value={actor} onChange={(e) => onActorChange(e.target.value)} />
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.export} disabled={loading || events.length === 0} onClick={exportRows}>Export CSV</button>
        {hasFilter && (
          <button type="button" className={styles.clear} onClick={() => { onActionChange(""); onActorChange(""); }}>Clear</button>
        )}
      </div>
    </section>
  );
}
