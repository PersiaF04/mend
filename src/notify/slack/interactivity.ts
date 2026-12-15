/**
 * Slack interactivity route (lane 5): Approve/Reject buttons POST a
 * `payload=<urlencoded JSON>` body here. The signature is verified, each
 * mend_approve/mend_reject action is looked up and funnelled into
 * `approver.decide`, and Slack gets a plain-words 200 to swap into the message.
 * Nothing internal leaks: bad signature → 401, unparseable payload → 400.
 * #205: only allowlisted Slack user ids decide, the proof must belong to the fix,
 * a decision on one fix+proof is recorded once (Slack retries and double clicks
 * are acked without deciding), stale requests are refused, bodies are capped.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Fix } from "../../core/types.ts";
import type { DecideInput } from "../../approve/approve.ts";
import { checkFresh, DEFAULT_WINDOW_MS } from "../../approve/expiry.ts";

/** Records a key once; false when seen before. `mongoNonces` in approve/phoneLink.ts fits. */
export interface Once {
  consume(key: string, scope: { fixId: string; proofId: string; expires: number }): Promise<boolean>;
}
import { verifySlackSignature } from "./verify.ts";

interface SlackPayload {
  callback_id?: string;
  user?: { id?: string; username?: string; name?: string };
  message?: { ts?: string };
  container?: { message_ts?: string };
  actions?: Array<{ action_id?: string; value?: string; block_id?: string }>;
}

const NOT_FOUND_TEXT = "Couldn't find that fix — nothing was changed.";

export function interactivityHandler({
  approver,
  secret,
  getFix,
  getProof,
  approvers,
  once,
  now = () => new Date(),
}: {
  approver: { decide(input: DecideInput): Promise<unknown> };
  /** Slack signing secret — always injected, never hardcoded. */
  secret: string;
  /** Resolves the fix id carried in the button's `value`. */
  getFix: (fixId: string) => Promise<Fix | undefined>;
  /** Resolves `callback_id`; a proof of another fix is refused. */
  getProof: (proofId: string) => Promise<{ fixId: string } | undefined>;
  /** Slack user ids allowed to decide; anyone else is told no. */
  approvers: readonly string[];
  /** Records `slack:<fix>:<proof>` once (Atlas-backed in production). */
  once: Once;
  now?: () => Date;
}): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 64_000) return void res.writeHead(413).end();
    }

    const header = (name: string) => {
      const v = req.headers[name];
      return Array.isArray(v) ? v[0] : v;
    };
    const signature = header("x-slack-signature");
    const timestamp = header("x-slack-request-timestamp");
    if (
      !signature ||
      !timestamp ||
      !verifySlackSignature(secret, timestamp, raw, signature, { now: now() })
    ) {
      res.writeHead(401);
      res.end();
      return;
    }

    let payload: SlackPayload;
    try {
      const parsed: unknown = JSON.parse(new URLSearchParams(raw).get("payload") ?? "");
      if (typeof parsed !== "object" || parsed === null) throw new Error("not an object");
      payload = parsed as SlackPayload;
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }

    const reply = (text: string) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ text }));
    };
    // A retry means Slack didn't see our first answer in time; that delivery is already being handled.
    if (header("x-slack-retry-num")) return reply("");
    if (!payload.user?.id || !approvers.includes(payload.user.id)) return reply("You're not on this workspace's approver list — nothing was changed.");
    const asked = Number(payload.message?.ts ?? payload.container?.message_ts);
    if (!Number.isFinite(asked) || !checkFresh({ fixId: "", proofId: "", requestedAt: new Date(asked * 1000) }, { now: now() }).fresh)
      return reply("This request has expired — nothing was changed.");

    const by = payload.user.username ?? payload.user.name ?? payload.user.id;
    let text = "";
    for (const action of payload.actions ?? []) {
      const decision =
        action.action_id === "mend_approve"
          ? ("approved" as const)
          : action.action_id === "mend_reject"
            ? ("rejected" as const)
            : undefined;
      if (!decision) continue;
      // Block Kit buttons carry the proof in their block_id (message.ts); legacy attachments in callback_id.
      const proofId = payload.callback_id ?? action.block_id ?? "unknown";
      const fix = action.value !== undefined ? await getFix(action.value) : undefined;
      const proof = fix ? await getProof(proofId) : undefined;
      if (!fix || proof?.fixId !== fix._id) {
        text = NOT_FOUND_TEXT;
        continue;
      }
      if (!(await once.consume(`slack:${fix._id}:${proofId}`, { fixId: fix._id, proofId, expires: now().getTime() + DEFAULT_WINDOW_MS }))) {
        text = "Already decided — nothing more was changed.";
        continue;
      }
      await approver.decide({ fix, proofId, decision, by, channel: "slack" });
      text =
        decision === "approved"
          ? "Approved — Mend is applying the fix."
          : "Rejected — nothing was changed.";
    }

    reply(text);
  };
}
