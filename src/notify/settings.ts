/**
 * Per-workspace notification settings (#368): where break alerts and digests go.
 * `GET` returns the saved settings or the defaults; `PUT` replaces them (engineer+, audited).
 */
import type { Db } from "mongodb";
import { NotificationSettingsInputSchema, NotificationSettingsSchema, type NotificationSettings } from "../core/types.ts";
import { recordAudit } from "../product/audit.ts";
import { sendJson } from "../product/http.ts";
import type { Route } from "../server/routes/product.ts";

export const NOTIFICATION_SETTINGS = "notification_settings";

const settings = (db: Db) => db.collection<NotificationSettings>(NOTIFICATION_SETTINGS);

/** What a workspace gets before anyone saves: weekly digest, break alerts on, nowhere to send yet. */
export function defaultSettings(workspaceId: string, now = new Date(0)): NotificationSettings {
  return NotificationSettingsSchema.parse({ _id: workspaceId, workspaceId, updatedAt: now });
}

/** The workspace's settings, or the defaults. Used by the alert and digest senders too. */
export async function loadSettings(db: Db, workspaceId: string): Promise<NotificationSettings> {
  const saved = await settings(db).findOne({ _id: workspaceId });
  return saved ? NotificationSettingsSchema.parse(saved) : defaultSettings(workspaceId);
}

export const notificationSettingsRoutes: Route[] = [
  [
    "GET",
    /^\/api\/settings\/notifications$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      sendJson(ctx.res, 200, await loadSettings(ctx.db, session.ws));
    },
  ],
  [
    "PUT",
    /^\/api\/settings\/notifications$/,
    async (ctx) => {
      const { session } = await ctx.auth("engineer");
      const body = await ctx.body(NotificationSettingsInputSchema);
      const doc = NotificationSettingsSchema.parse({
        ...body,
        emailRecipients: [...new Set(body.emailRecipients.map((e) => e.toLowerCase()))],
        _id: session.ws,
        workspaceId: session.ws,
        updatedAt: ctx.now(),
        updatedBy: session.uid,
      });
      await settings(ctx.db).replaceOne({ _id: session.ws }, doc, { upsert: true });
      await recordAudit(ctx.db, {
        workspaceId: session.ws,
        actor: session.uid,
        action: "update",
        target: { type: "notification_settings", id: session.ws },
        detail: { digest: doc.digest, breakAlerts: doc.breakAlerts, slack: Boolean(doc.slackChannel), recipients: doc.emailRecipients.length },
      });
      sendJson(ctx.res, 200, doc);
    },
  ],
];
