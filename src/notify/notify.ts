/**
 * Sends the "new break detected" alert (#372) where the workspace's settings say:
 * its Slack channel and its email recipients. Never throws: a notification problem
 * is logged and reported, and must never stop the demo path.
 */
import type { Db } from "mongodb";
import { breakAlert, type BreakAlertInput } from "./alert.ts";
import { sendEmail, type EmailResult } from "./email.ts";
import { loadSettings } from "./settings.ts";
import { postToSlack, type SlackResult } from "./slack/post.ts";

export interface NotifyDeps {
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  log?: (line: string) => void;
}

type Outcome<T> = T | { status: "error"; error: string } | { status: "skipped"; reason: string };
export interface NotifyResult { slack: Outcome<SlackResult>; email: Outcome<EmailResult> }

async function attempt<T>(channel: string, log: (l: string) => void, run: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return await run();
  } catch (err) {
    const error = (err as Error).message;
    log(JSON.stringify({ level: "warn", msg: `break alert: ${channel} failed`, error }));
    return { status: "error", error };
  }
}

export async function notifyBreak(db: Db, workspaceId: string, input: BreakAlertInput, deps: NotifyDeps = {}): Promise<NotifyResult> {
  const log = deps.log ?? ((l: string) => console.log(l));
  const settings = await loadSettings(db, workspaceId).catch((err: Error) => {
    log(JSON.stringify({ level: "warn", msg: "break alert: settings unavailable", error: err.message }));
    return null;
  });
  if (!settings) return { slack: { status: "error", error: "settings unavailable" }, email: { status: "error", error: "settings unavailable" } };
  if (!settings.breakAlerts) return { slack: { status: "skipped", reason: "break alerts are off" }, email: { status: "skipped", reason: "break alerts are off" } };

  const alert = breakAlert(input);
  const channel = settings.slackChannel;
  const to = settings.emailRecipients;
  const [slack, email] = await Promise.all([
    channel
      ? attempt("slack", log, () => postToSlack({ channel, text: alert.subject, blocks: alert.blocks }, deps))
      : ({ status: "skipped", reason: "no Slack channel set" } as const),
    to.length
      ? attempt("email", log, () => sendEmail({ to, subject: alert.subject, text: alert.text, html: alert.html, idempotencyKey: `break:${input.failure._id}` }, deps))
      : ({ status: "skipped", reason: "no email recipients set" } as const),
  ]);
  return { slack, email };
}
