/**
 * The digest (#371) as an email (text and HTML) and as Slack blocks. Plain words; a
 * quiet window says so, because "nothing broke" is the result an agency pays for.
 */
import type { Digest } from "./digest.ts";

export interface RenderedDigest { subject: string; text: string; html: string; blocks: unknown[] }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const slackEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function renderDigest(d: Digest, workspaceName: string): RenderedDigest {
  const span = `${day(d.from)} to ${day(d.to)}`;
  const quiet = d.changes.length === 0 && d.breaks + d.silentBreaks === 0;
  const lines = quiet
    ? ["A quiet stretch: no vendor change touched your clients' workflows, and nothing broke."]
    : [
        `${n(d.changes.length, "vendor change")} caught, touching ${n(d.workflowsFlagged, "workflow")}.`,
        `${n(d.breaks, "break")}${d.silentBreaks ? ` and ${n(d.silentBreaks, "silent wrong-data run")}` : ""} seen.`,
        `${n(d.fixesProven, "fix", "fixes")} proven on ${n(d.runsReplayed, "replayed run")}.`,
        `${n(d.approved, "fix", "fixes")} approved (${d.applied} applied), ${d.rejected} rejected.`,
      ];
  const changes = d.changes.slice(0, 10).map((c) => `${c.title}: ${n(c.workflows, "workflow")} for ${c.clients.join(", ")}`);
  const more = d.changes.length > 10 ? [`…and ${d.changes.length - 10} more`] : [];
  const subject = `Mend digest for ${workspaceName}, ${span}`;

  const text = [subject, "", ...lines, ...(changes.length ? ["", "Changes caught:", ...changes.map((c) => `- ${c}`), ...more] : [])].join("\n");
  const html = [
    `<h2>${esc(subject)}</h2>`,
    ...lines.map((l) => `<p>${esc(l)}</p>`),
    ...(changes.length ? ["<p><strong>Changes caught</strong></p>", `<ul>${[...changes, ...more].map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`] : []),
  ].join("\n");
  const blocks: unknown[] = [
    { type: "header", text: { type: "plain_text", text: `Mend digest, ${span}`, emoji: true } },
    { type: "section", text: { type: "mrkdwn", text: lines.map(slackEsc).join("\n") } },
    ...(changes.length ? [{ type: "section", text: { type: "mrkdwn", text: [...changes, ...more].map((c) => `• ${slackEsc(c)}`).join("\n") } }] : []),
  ];
  return { subject, text, html, blocks };
}
