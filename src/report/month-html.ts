/** The month summary as one printable page an agency can send its client. Every piece of text escaped. */
import type { MonthSummary, SeriesPoint } from "../core/types.ts";
import { CSS, esc, fmt } from "./html.ts";

const pct = (x: number) => `${(Math.floor(x * 1000) / 10).toFixed(1)}%`;
const EXTRA = `.bars{display:block;width:100%;height:64px;margin-top:8px}.bars rect{fill:var(--rule)}.bars rect.f{fill:var(--torn)}`;

/** Daily runs as bars, failed runs stacked in red: a month at a glance, no script. */
function bars(days: SeriesPoint[]): string {
  const max = Math.max(1, ...days.map((d) => d.runs));
  const w = 100 / Math.max(1, days.length);
  const rects = days.map((d, i) => {
    const h = (d.runs / max) * 60;
    const f = (d.failed / max) * 60;
    return `<rect x="${(i * w).toFixed(2)}" y="${(64 - h).toFixed(2)}" width="${(w * 0.8).toFixed(2)}" height="${h.toFixed(2)}"/>` +
      (d.failed ? `<rect class="f" x="${(i * w).toFixed(2)}" y="${(64 - f).toFixed(2)}" width="${(w * 0.8).toFixed(2)}" height="${Math.max(f, 1).toFixed(2)}"/>` : "");
  });
  return `<svg class="bars" viewBox="0 0 100 64" preserveAspectRatio="none" role="img" aria-label="Runs per day, failed runs in red">${rects.join("")}</svg>`;
}

export function renderMonthHtml(s: MonthSummary, agency = "Your automation team"): string {
  const month = s.from.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const stat = (v: string, label: string, cls = "") => `<div class="stat ${cls}"><b>${esc(v)}</b><span>${esc(label)}</span></div>`;
  const trend = s.previousUptime === null ? "succeeded" : `succeeded (${pct(s.previousUptime)} the month before)`;
  const fixes = s.fixes.length
    ? `<ul>${s.fixes.map((f) => `<li><strong>${esc(f.workflow)}</strong>: ${esc(f.vendor)} changed. ${esc(f.change)}.<small>${f.caughtBeforeCustomers ? `Caught before it reached you. Fix proven in ${esc(f.minutesToProvenFix)} min` : `${esc(f.failedRuns)} runs failed before the fix`}. Written by ${esc(f.fixedBy)}, approved by ${esc(f.approvedBy)} on ${esc(fmt(f.approvedAt))}.</small></li>`).join("")}</ul>`
    : `<p class="lede">No vendor change touched your workflows this month.</p>`;
  const upcoming = s.upcoming.length
    ? `<h2>Coming up</h2><ul>${s.upcoming.map((u) => `<li><strong>${esc(u.vendor)}</strong>, ${esc(u.effectiveAt)} (${esc(u.daysLeft)} days): ${esc(u.title)}<small>Affects ${esc(u.workflows.join(", "))}. We'll have the fix proven before then.</small></li>`).join("")}</ul>`
    : "";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(s.client.name)} · ${esc(month)}</title><style>${CSS}${EXTRA}</style></head>
<body><main>
<p class="lede">${esc(agency)} · monthly report</p>
<h1>${esc(s.client.name)}, ${esc(month)}</h1>
<p class="lede">${esc(s.headline)}</p>
<div class="stats">
${stat(s.runs.toLocaleString("en-GB"), "runs")}
${stat(pct(s.uptime), trend)}
${stat(String(s.breaksCaughtBeforeCustomers), "breaks caught before they hit", "zero")}
${stat(String(s.breaksReachedCustomers), "breaks that reached you", s.breaksReachedCustomers ? "bad" : "zero")}
</div>
${bars(s.series)}
<h2>Vendor changes this month</h2>
${fixes}
${upcoming}
<footer>${esc(fmt(s.from))} to ${esc(fmt(new Date(s.to.getTime() - 1)))}. Every fix was replayed on recorded runs in a sandbox, with no real records created, and approved by a person.</footer>
</main></body></html>`;
}
