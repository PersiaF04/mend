/**
 * 90 days of history for the Northlight workspace, from a seeded RNG: daily runs per
 * workflow, 12 past vendor changes, the incidents they caused, who fixed and approved
 * each, and the audit trail. Mend started guarding on day -60: the 4 changes before
 * that broke client runs for a day or two; the 8 after were caught before any customer
 * saw a failure. Never touches the demo-day collections (runs, fixes, vendor_changes).
 */
import { rng, workflows } from "../core/fixtures.ts";
import type { AuditEvent, Incident, Member, PastChange, RunDay, Workflow } from "../core/types.ts";

export const HISTORY_DAYS = 90;
export const GUARDED_SINCE_DAYS_AGO = 60;
const DAY = 86_400_000;
const HOUR = 3_600_000;

export const TEAM = [
  { userId: "github:priya-shah", login: "priya-shah", name: "Priya Shah", role: "owner" },
  { userId: "github:tom-okafor", login: "tom-okafor", name: "Tom Okafor", role: "engineer" },
  { userId: "github:lena-brandt", login: "lena-brandt", name: "Lena Brandt", role: "engineer" },
] as const;

/** [days ago, vendor, title, workflow ids]. Every workflow named here exists in the fixtures. */
const CHANGES: Array<[number, string, string, string[]]> = [
  [84, "segment", "Track API: properties.revenue renamed to properties.value", ["wf-kite-n8n-usage-export-to-bigquery"]],
  [77, "twilio", "Messages: status callback fields renamed", ["wf-bloom-make-appointment-reminder-sms"]],
  [71, "typeform", "Responses: answers keyed by field ref, not position", ["wf-acme-zapier-lead-form-to-crm", "wf-kite-zapier-churn-survey"]],
  [65, "hubspot", "Contacts v1 sunset: names moved under properties", ["wf-acme-make-new-member-welcome"]],
  [56, "intercom", "Conversations 2.11: tags paginated", ["wf-kite-make-support-ticket-triage"]],
  [49, "mindbody", "Classes: start moved to start_date_time", ["wf-acme-n8n-class-booking-to-calendar"]],
  [43, "google", "Business Profile reviews: rating is now an enum", ["wf-bloom-n8n-review-request"]],
  [36, "stripe", "Charges: amount_refunded moved to the refunds list", ["wf-acme-n8n-refund-to-slack"]],
  [29, "slack", "users.info: email needs the users:read.email scope", ["wf-kite-zapier-trial-signup-to-slack"]],
  [22, "kisi", "Groups API v2: group ids are now strings", ["wf-acme-zapier-door-access-sync"]],
  [15, "dentally", "Patients: email moved to contact_details.email", ["wf-bloom-zapier-new-patient-to-dentally"]],
  [8, "gmail", "Messages: subject only under payload.headers", ["wf-bloom-n8n-lab-order-tracker"]],
];

/** Extra failure rate on the change day and the 2 days after, for unguarded breaks. */
const SPIKE = [0.55, 0.3, 0.08];

export interface History {
  members: Member[];
  runDays: RunDay[];
  changes: PastChange[];
  incidents: Incident[];
  audit: AuditEvent[];
}

/** `now` only anchors the window (the 90 UTC days before today); the shapes are fixed by the seed. */
export function generateHistory(workspaceId: string, now: Date): History {
  const today = Math.floor(now.getTime() / DAY) * DAY;
  const dayStart = (ago: number) => today - ago * DAY;
  const wfs = new Map(workflows().map((w) => [w._id, w]));
  const r = rng(2026);
  const who = (i: number) => TEAM[i % TEAM.length]!.userId;

  const members: Member[] = TEAM.map((m, i) => ({ _id: `m-northlight-${m.login}`, workspaceId, userId: m.userId, login: m.login, name: m.name, role: m.role, joinedAt: new Date(dayStart(HISTORY_DAYS + 30 - i * 5)) }));
  const changes: PastChange[] = [];
  const incidents: Incident[] = [];
  const spikes = new Map<string, number>(); // `${workflowId}@${daysAgo}` -> extra failure rate
  CHANGES.forEach(([ago, vendor, title, ids], ci) => {
    const changeId = `past-${vendor}-${ago}d`;
    changes.push({ _id: changeId, workspaceId, vendor, title, effectiveAt: new Date(dayStart(ago) + 9 * HOUR), workflowIds: ids });
    const guarded = ago <= GUARDED_SINCE_DAYS_AGO;
    for (const workflowId of ids) {
      const w = wfs.get(workflowId) as Workflow;
      // Guarded: flagged from the changelog a few days early, proven in minutes. Unguarded: found by a failing run.
      const detectedAt = guarded ? dayStart(ago) - (2 + Math.floor(r() * 4)) * DAY + 10 * HOUR : dayStart(ago) + (9 + r() * 3) * HOUR;
      const provenAt = detectedAt + (guarded ? (6 + r() * 30) * 60_000 : (18 + r() * 30) * HOUR);
      const approvedAt = provenAt + (0.3 + r() * 2) * HOUR;
      if (!guarded) SPIKE.forEach((rate, d) => spikes.set(`${workflowId}@${ago - d}`, rate));
      incidents.push({
        _id: `inc-${changeId}-${w._id.slice(3)}`, workspaceId, changeId, workflowId, client: w.client, platform: w.platform,
        detectedAt: new Date(detectedAt), provenAt: new Date(provenAt), approvedAt: new Date(approvedAt),
        fixedBy: who(ci + 1), approvedBy: who(ci), caughtBeforeCustomers: guarded, failedRuns: 0,
        summary: `${w.client} · ${w.name}: ${title}`,
      });
    }
  });

  const runDays: RunDay[] = [];
  for (const w of wfs.values()) {
    const base = 8 + Math.floor(r() * 140);
    for (let ago = HISTORY_DAYS; ago >= 1; ago--) {
      const day = dayStart(ago);
      const weekend = [0, 6].includes(new Date(day).getUTCDay());
      const runs = Math.max(1, Math.round(base * (weekend ? 0.55 : 1) * (0.8 + r() * 0.4)));
      const noise = r() < 0.12 ? 1 + Math.floor(r() * 2) : 0; // the odd timeout
      const spike = Math.round(runs * (spikes.get(`${w._id}@${ago}`) ?? 0));
      const inc = spike ? incidents.find((i) => i.workflowId === w._id && !i.caughtBeforeCustomers) : undefined;
      if (inc) inc.failedRuns += spike;
      runDays.push({ day: new Date(day), meta: { workspaceId, workflowId: w._id, client: w.client, platform: w.platform }, runs, failed: Math.min(runs, noise + spike) });
    }
  }

  const audit: AuditEvent[] = [];
  const ev = (actor: string, action: AuditEvent["action"], target: AuditEvent["target"], at: number, detail?: Record<string, unknown>) =>
    audit.push({ _id: `ev-hist-${String(audit.length).padStart(3, "0")}`, workspaceId, actor, action, target, at: new Date(at), ...(detail ? { detail } : {}) });
  for (const m of members.slice(1)) {
    ev(TEAM[0].userId, "invite", { type: "member", id: m.userId }, m.joinedAt.getTime() - DAY, { role: m.role });
    ev(m.userId, "join", { type: "workspace", id: workspaceId }, m.joinedAt.getTime());
  }
  for (const i of incidents) {
    ev(i.approvedBy, "approve", { type: "fix", id: `fix-${i._id.slice(4)}` }, i.approvedAt.getTime(), { incidentId: i._id, fixedBy: i.fixedBy, channel: "slack" });
    ev(i.approvedBy, "apply", { type: "fix", id: `fix-${i._id.slice(4)}` }, i.approvedAt.getTime() + 90_000, { incidentId: i._id });
  }
  audit.sort((a, b) => a.at.getTime() - b.at.getTime());
  return { members, runDays, changes, incidents, audit };
}
