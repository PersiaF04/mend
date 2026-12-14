/**
 * The client proof report as one printable page. Light paper styling from design/mend.css,
 * readable at 390 px, every piece of text escaped.
 */
import type { Report } from "./report.ts";

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]!);

export const fmt = (d: Date | undefined) =>
  d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "–";

export const CSS = `
:root{--paper:oklch(98.5% 0.004 250);--ink:oklch(22% 0.03 262);--ink-2:oklch(42% 0.02 262);--rule:oklch(88% 0.01 262);
--held:oklch(52% 0.13 152);--torn:oklch(55% 0.17 25);--thread:oklch(70% 0.15 82);--sans:Onest,system-ui,sans-serif}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:var(--paper);color:var(--ink);font:400 16px/1.5 var(--sans)}
main{max-width:760px;margin:0 auto;padding:32px 16px 48px}
h1{font:800 clamp(1.75rem,1.4rem + 1.5vw,2.5rem)/1.1 var(--sans);letter-spacing:-.02em}
h2{font:600 18px/1.3 var(--sans);margin:28px 0 8px}
.lede{color:var(--ink-2);margin-top:8px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-top:24px}
.stat{border:1px solid var(--rule);border-radius:12px;padding:12px 14px}
.stat b{display:block;font:800 32px/1.1 var(--sans)}
.stat span{color:var(--ink-2);font-size:14px}
.zero b{color:var(--held)}.bad b{color:var(--torn)}
ul{list-style:none}li{border-top:1px solid var(--rule);padding:10px 0}
li small{display:block;color:var(--ink-2)}
footer{margin-top:32px;color:var(--ink-2);font-size:13px;border-top:2px solid var(--thread);padding-top:8px}
@media print{main{padding:0}.stat{break-inside:avoid}}`;

export function renderReportHtml(r: Report, agency = "Your automation team"): string {
  const who = r.client ?? "all clients";
  const stat = (n: number, label: string, cls = "") => `<div class="stat ${cls}"><b>${esc(n)}</b><span>${esc(label)}</span></div>`;
  const fixes = r.fixesProven.length
    ? `<ul>${r.fixesProven
        .map((f) => `<li><strong>${esc(f.workflow)}</strong>: ${esc(f.summary)}<small>Replayed on ${esc(f.replayed)} real runs, ${esc(f.passed)} passed. Approved by ${esc(f.approvedBy)} on ${esc(fmt(f.approvedAt))}.</small></li>`)
        .join("")}</ul>`
    : `<p class="lede">No fixes were needed in this period.</p>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Proof report · ${esc(who)}</title><style>${CSS}</style></head>
<body><main>
<p class="lede">${esc(agency)} · proof report</p>
<h1>Your automations, ${esc(who)}</h1>
<p class="lede">${esc(fmt(r.from))} to ${esc(fmt(r.to))}. What Mend watched, what it caught, and what reached your records.</p>
<div class="stats">
${stat(r.workflowsWatched, "workflows watched")}
${stat(r.runsWatched, "runs watched")}
${stat(r.breaksCaughtBefore, "breaks caught before they hit")}
${stat(r.silentBreaksCaught, "silent wrong-data runs caught")}
${stat(r.badRecordsAfterFix, "bad records after a fix", r.badRecordsAfterFix ? "bad" : "zero")}
</div>
<h2>Fixes, each proven before it went live</h2>
${fixes}
${r.breaksAfter ? `<h2>Caught late</h2><p>${esc(r.breaksAfter)} workflow(s) failed before Mend flagged them. Each was fixed and proven as above.</p>` : ""}
<footer>Every fix was replayed on recorded runs in a sandbox, with no real records created, and approved by a person.</footer>
</main></body></html>`;
}
