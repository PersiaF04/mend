/**
 * The "new break detected" alert (#372), in plain words for Slack and email.
 * Pure: it builds the message; the caller decides where it goes (settings) and sends it.
 */
import type { Failure } from "../core/types.ts";

export interface BreakAlertInput {
  failure: Failure;
  /** The workflow's human name, e.g. "Send invoice"; falls back to its id. */
  workflowName?: string;
  /** Where to see it in Mend, e.g. `${MEND_PUBLIC_URL}/break`. Only https links are shown. */
  link?: string;
}

export interface BreakAlert {
  subject: string;
  text: string;
  html: string;
  blocks: unknown[];
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Slack mrkdwn: escape the three control characters, and keep backticks out of inline code. */
const slackEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const PLATFORM: Record<Failure["platform"], string> = { n8n: "n8n", make: "Make", zapier: "Zapier" };

export function breakAlert({ failure: f, workflowName, link }: BreakAlertInput): BreakAlert {
  const name = workflowName ?? f.workflowId;
  const silent = f.kind === "silent-wrong-data";
  const message = f.message.length > 300 ? `${f.message.slice(0, 299)}…` : f.message;
  const safeLink = link && /^https:\/\//.test(link) ? link : undefined;
  const headline = silent
    ? `${f.client}: "${name}" reported success but wrote wrong data`
    : `${f.client}: "${name}" broke`;
  const where = `on ${PLATFORM[f.platform]}, at the "${f.node}" step${f.fieldPath ? `, reading ${f.fieldPath}` : ""}`;
  const next = "Mend is finding out why and will send a proven fix for approval. Nothing changes until someone approves it.";

  const text = [headline, `It happened ${where}.`, `${silent ? "What Mend's check saw" : "The platform says"}: ${message}`, next, ...(safeLink ? [`See it: ${safeLink}`] : [])].join("\n\n");
  const html = [
    `<p><strong>${esc(headline)}</strong></p>`,
    `<p>It happened ${esc(where)}.</p>`,
    `<p>${silent ? "What Mend's check saw" : "The platform says"}: <code>${esc(message)}</code></p>`,
    `<p>${esc(next)}</p>`,
    ...(safeLink ? [`<p><a href="${esc(safeLink)}">See it in Mend</a></p>`] : []),
  ].join("\n");

  const blocks: unknown[] = [
    { type: "header", text: { type: "plain_text", text: silent ? "Mend: wrong data caught" : "Mend: new break detected", emoji: true } },
    {
      type: "section",
      text: { type: "mrkdwn", text: `*${slackEsc(headline)}*\nIt happened ${slackEsc(where)}.\n\`${slackEsc(message).replace(/`/g, "'")}\`` },
    },
    { type: "context", elements: [{ type: "mrkdwn", text: slackEsc(next) }] },
    ...(safeLink ? [{ type: "actions", elements: [{ type: "button", action_id: "mend_open_break", text: { type: "plain_text", text: "See it in Mend" }, url: safeLink }] }] : []),
  ];

  return { subject: `Mend: ${headline}`, text, html, blocks };
}
