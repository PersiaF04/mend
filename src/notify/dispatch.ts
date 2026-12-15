/**
 * Sends the "new break detected" alert (#372) when a new failure lands: to the workspace's
 * Slack channel and email recipients, per its notification settings. At most one alert per
 * change (else per workflow, field and day), so a burst of bad runs sends one message.
 * Runs after the ingest response and never throws: an alert can't delay or fail ingest.
 * `MEND_BREAK_ALERTS=0` turns it off.
 */
import type { Db } from "mongodb";
import { collections } from "../core/db.ts";
import type { Failure, NotificationSettings } from "../core/types.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { breakAlert } from "./alert.ts";
import { sendEmail } from "./email.ts";
import { loadSettings } from "./settings.ts";
import { postToSlack } from "./slack/post.ts";

export const BREAK_ALERTS = "break_alerts";
/** The server's logger shape; src/notify never imports src/server. */
type Logger = (level: "info" | "warn" | "error", msg: string, extra?: Record<string, unknown>) => void;

type Sent = "sent" | "dry-run" | "failed";
export type AlertOutcome =
  | { status: "disabled" | "off" | "no-destination" | "duplicate" }
  | { status: "sent"; key: string; slack?: Sent; email?: Sent };

export interface AlertDeps {
  settings(workspaceId: string): Promise<NotificationSettings>;
  /** True the first time a key is claimed; false when this break was already alerted. */
  claim(key: string): Promise<boolean>;
  workflowName?(workflowId: string): Promise<string | undefined>;
  slack?: typeof postToSlack;
  email?: typeof sendEmail;
  env?: NodeJS.ProcessEnv;
  log?: Logger;
}

/** One alert per change; a failure with no change is keyed on its workflow, field and UTC day. */
export const alertKey = (f: Failure, ws: string) =>
  `${ws}:${f.changeId ?? `${f.workflowId}:${f.fieldPath ?? f.node}:${f.occurredAt.toISOString().slice(0, 10)}`}`;

export async function dispatchBreakAlert(failure: Failure, deps: AlertDeps): Promise<AlertOutcome> {
  const env = deps.env ?? process.env;
  const log = deps.log ?? (() => {});
  if (env.MEND_BREAK_ALERTS === "0") return { status: "disabled" };
  const ws = failure.workspaceId ?? DEMO_WORKSPACE_ID; // unstamped documents are the demo's (#291)
  const s = await deps.settings(ws);
  if (!s.breakAlerts) return { status: "off" };
  if (!s.slackChannel && s.emailRecipients.length === 0) return { status: "no-destination" };
  const key = alertKey(failure, ws);
  if (!(await deps.claim(key))) return { status: "duplicate" };

  const base = (env.MEND_PUBLIC_URL ?? "").replace(/\/$/, "");
  const alert = breakAlert({ failure, workflowName: await deps.workflowName?.(failure.workflowId), ...(base && { link: `${base}/break` }) });
  const line = (l: string) => log("info", l);
  const attempt = async (channel: string, send: () => Promise<{ status: "sent" | "dry-run" }>): Promise<Sent> => {
    try { return (await send()).status; } catch (err) {
      return log("warn", "break alert not delivered", { channel, key, error: (err as Error).message }), "failed";
    }
  };
  const out: AlertOutcome = { status: "sent", key };
  if (s.slackChannel) out.slack = await attempt("slack", () => (deps.slack ?? postToSlack)({ channel: s.slackChannel!, text: alert.text, blocks: alert.blocks }, { env, log: line }));
  if (s.emailRecipients.length) {
    out.email = await attempt("email", () => (deps.email ?? sendEmail)({ to: s.emailRecipients, subject: alert.subject, text: alert.text, html: alert.html, idempotencyKey: `break-${key}` }, { env, log: line }));
  }
  log("info", "break alert dispatched", { failureId: failure._id, ...out });
  return out;
}

/** Atlas-backed deps: settings from notification_settings, the dedupe key as a `break_alerts` _id. */
export function mongoAlertDeps(db: Db, env: NodeJS.ProcessEnv, log: Logger): AlertDeps {
  const sent = db.collection<{ _id: string; at: Date }>(BREAK_ALERTS);
  return {
    settings: (ws) => loadSettings(db, ws),
    // A duplicate key (11000) means this break was already alerted.
    claim: (key) => sent.insertOne({ _id: key, at: new Date() }).then(() => true, (err) => ((err as { code?: number }).code === 11000 ? false : Promise.reject(err))),
    workflowName: async (id) => (await collections(db).workflows.findOne({ _id: id }, { projection: { name: 1 } }))?.name,
    env,
    log,
  };
}

/** The ingest hook: loads the stored failure and alerts on it in the background. Never throws. */
export function alertOnFailure(db: Db, deps: AlertDeps, background: (p: Promise<unknown>) => void = () => {}) {
  return (failureId: string): void => {
    const work = (async () => {
      const failure = await collections(db).failures.findOne({ _id: failureId }, { projection: { embedding: 0 } });
      if (failure) await dispatchBreakAlert(failure, deps);
    })().catch((err) => deps.log?.("warn", "break alert failed", { failureId, error: (err as Error).message }));
    background(work);
  };
}
