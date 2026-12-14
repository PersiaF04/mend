/**
 * Sends the digest (#371) where each workspace's settings say. Run it once a day
 * (`npm run digest`, or a daily cron): daily digests go every run, weekly ones on
 * Mondays (UTC). The idempotency key makes a re-run on the same day a no-op at the
 * email provider. Never throws for one workspace's sake.
 */
import type { Db } from "mongodb";
import type { NotificationSettings } from "../core/types.ts";
import { productCollections } from "../product/db.ts";
import { digestWindow, loadDigest } from "./digest.ts";
import { renderDigest } from "./digest-render.ts";
import { sendEmail } from "./email.ts";
import type { NotifyDeps } from "./notify.ts";
import { NOTIFICATION_SETTINGS } from "./settings.ts";
import { postToSlack } from "./slack/post.ts";

export interface DigestSent { workspaceId: string; slack: string; email: string }

/** Is a digest at this frequency due on `now`'s day? */
export const isDue = (digest: NotificationSettings["digest"], now: Date): boolean =>
  digest === "daily" || (digest === "weekly" && now.getUTCDay() === 1);

export async function sendDigest(db: Db, s: NotificationSettings, now: Date, deps: NotifyDeps = {}): Promise<DigestSent> {
  const log = deps.log ?? ((l: string) => console.log(l));
  const frequency = s.digest === "daily" ? "daily" : "weekly";
  const ws = await productCollections(db).workspaces.findOne({ _id: s.workspaceId });
  const digest = await loadDigest(db, s.workspaceId, digestWindow(frequency, now));
  const r = renderDigest(digest, ws?.name ?? "your workspace");
  const run = async (channel: string, send: () => Promise<{ status: string }>) => {
    try {
      return (await send()).status;
    } catch (err) {
      log(JSON.stringify({ level: "warn", msg: `digest: ${channel} failed`, workspaceId: s.workspaceId, error: (err as Error).message }));
      return "error";
    }
  };
  const channel = s.slackChannel;
  const [slack, email] = await Promise.all([
    channel ? run("slack", () => postToSlack({ channel, text: r.subject, blocks: r.blocks }, deps)) : "skipped",
    s.emailRecipients.length
      ? run("email", () => sendEmail({ to: s.emailRecipients, subject: r.subject, text: r.text, html: r.html, idempotencyKey: `digest:${s.workspaceId}:${frequency}:${now.toISOString().slice(0, 10)}` }, deps))
      : "skipped",
  ]);
  return { workspaceId: s.workspaceId, slack, email };
}

/** Every workspace whose digest is due today and has somewhere to send it. */
export async function sendDueDigests(db: Db, now = new Date(), deps: NotifyDeps = {}): Promise<DigestSent[]> {
  const all = await db.collection<NotificationSettings>(NOTIFICATION_SETTINGS)
    .find({ digest: { $ne: "off" }, $or: [{ slackChannel: { $exists: true } }, { "emailRecipients.0": { $exists: true } }] })
    .toArray();
  const sent: DigestSent[] = [];
  for (const s of all.filter((x) => isDue(x.digest, now))) {
    try {
      sent.push(await sendDigest(db, s, now, deps));
    } catch (err) {
      (deps.log ?? console.log)(JSON.stringify({ level: "warn", msg: "digest failed", workspaceId: s.workspaceId, error: (err as Error).message }));
    }
  }
  return sent;
}
