/**
 * Posts a message to a Slack channel with `chat.postMessage` (#372, #371).
 * Without `SLACK_BOT_TOKEN` it dry-runs and logs the channel and the fallback text only,
 * so the demo never depends on a live Slack workspace.
 */
export interface SlackMessage {
  /** A channel id ("C0123ABCD") or a public channel name ("#client-alerts"). */
  channel: string;
  /** Fallback text for notifications and screen readers. */
  text: string;
  blocks?: unknown[];
}

export interface SlackDeps {
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  log?: (line: string) => void;
}

export type SlackResult = { status: "sent"; ts: string; channel: string } | { status: "dry-run" };

const API = "https://slack.com/api/chat.postMessage";

export async function postToSlack(msg: SlackMessage, deps: SlackDeps = {}): Promise<SlackResult> {
  const env = deps.env ?? process.env;
  const token = env.SLACK_BOT_TOKEN;
  if (!token) {
    const text = msg.text.length > 160 ? `${msg.text.slice(0, 159)}…` : msg.text;
    (deps.log ?? ((l: string) => console.log(l)))(JSON.stringify({ level: "info", msg: "slack dry-run (SLACK_BOT_TOKEN not set)", channel: msg.channel, text }));
    return { status: "dry-run" };
  }
  const res = await (deps.fetch ?? fetch)(API, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ channel: msg.channel, text: msg.text, ...(msg.blocks ? { blocks: msg.blocks } : {}), unfurl_links: false }),
    signal: AbortSignal.timeout(10_000),
  });
  // Slack answers 200 with { ok: false, error } for most failures, and 429 when rate limited.
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; ts?: string; channel?: string };
  if (!res.ok || !body.ok) throw new Error(`slack answered ${body.error ?? res.status}`);
  return { status: "sent", ts: body.ts ?? "", channel: body.channel ?? msg.channel };
}
