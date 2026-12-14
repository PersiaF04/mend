/**
 * Slack interactivity route (lane 5): Approve/Reject buttons POST a
 * `payload=<urlencoded JSON>` body here. The signature is verified, each
 * mend_approve/mend_reject action is looked up and funnelled into
 * `approver.decide`, and Slack gets a plain-words 200 to swap into the message.
 * Nothing internal leaks: bad signature → 401, unparseable payload → 400.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Fix } from "../../core/types.ts";
import type { DecideInput } from "../../approve/approve.ts";
import { verifySlackSignature } from "./verify.ts";

interface SlackPayload {
  callback_id?: string;
  user?: { username?: string; name?: string };
  actions?: Array<{ action_id?: string; value?: string }>;
}

const NOT_FOUND_TEXT = "Couldn't find that fix — nothing was changed.";

export function interactivityHandler({
  approver,
  secret,
  getFix,
  now = () => new Date(),
}: {
  approver: { decide(input: DecideInput): Promise<unknown> };
  /** Slack signing secret — always injected, never hardcoded. */
  secret: string;
  /** Resolves the fix id carried in the button's `value`. */
  getFix: (fixId: string) => Promise<Fix | undefined>;
  now?: () => Date;
}): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;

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

    const by = payload.user?.username ?? payload.user?.name ?? "slack";
    const proofId = payload.callback_id ?? "unknown";
    let text = "";
    for (const action of payload.actions ?? []) {
      const decision =
        action.action_id === "mend_approve"
          ? ("approved" as const)
          : action.action_id === "mend_reject"
            ? ("rejected" as const)
            : undefined;
      if (!decision) continue;
      const fix = action.value !== undefined ? await getFix(action.value) : undefined;
      if (!fix) {
        text = NOT_FOUND_TEXT;
        continue;
      }
      await approver.decide({ fix, proofId, decision, by, channel: "slack" });
      text =
        decision === "approved"
          ? "Approved — Mend is applying the fix."
          : "Rejected — nothing was changed.";
    }

    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ text }));
  };
}
