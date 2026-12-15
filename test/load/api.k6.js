// k6 load test for Mend's read API: `npm run load` (needs k6 and a running server).
// BASE_URL (http://localhost:3000), VUS (10), DURATION (30s), MEND_TRIGGER_TOKEN (sent as a
// bearer: every read but /healthz needs a session or the token). Writes load-summary.md.
import http from "k6/http";
import { check, sleep } from "k6";
import { Trend } from "k6/metrics";

const BASE = __ENV.BASE_URL || "http://localhost:3000";
if (!__ENV.MEND_TRIGGER_TOKEN) throw new Error("MEND_TRIGGER_TOKEN is not set: every read would be a 401");
const headers = { authorization: `Bearer ${__ENV.MEND_TRIGGER_TOKEN}` };
const QUERIES = ["invoice.subscription", "stripe basil subscription removed", "parent.subscription_details"];

// /api/events is a never-ending SSE stream, so measure time to the first byte and hang up.
const eventsConnect = new Trend("events_connect", true);

export const options = {
  vus: Number(__ENV.VUS || 10),
  duration: __ENV.DURATION || "30s",
  thresholds: {
    "http_req_duration{endpoint:impacts}": ["p(95)<300"],
    "http_req_duration{endpoint:search}": ["p(95)<300"],
    events_connect: ["p(95)<200"],
    checks: ["rate>0.99"],
  },
};

export default function () {
  const impacts = http.get(`${BASE}/api/impacts`, { headers, tags: { endpoint: "impacts" } });
  check(impacts, { "impacts 200": (r) => r.status === 200 });

  const q = QUERIES[__ITER % QUERIES.length];
  const search = http.get(`${BASE}/api/search?q=${encodeURIComponent(q)}`, { headers, tags: { endpoint: "search" } });
  check(search, { "search 200": (r) => r.status === 200 && Array.isArray(r.json("results")) });

  const events = http.get(`${BASE}/api/events`, {
    headers,
    timeout: "300ms",
    tags: { endpoint: "events" },
    responseCallback: http.expectedStatuses(0, 200),
  });
  eventsConnect.add(events.timings.waiting);
  check(events, { "events opened": (r) => r.timings.waiting > 0 });
  sleep(0.2);
}

const ms = (v) => (v === undefined ? "n/a" : `${v.toFixed(1)} ms`);

export function handleSummary(data) {
  const rows = [
    ["/api/impacts", "http_req_duration{endpoint:impacts}", "p95 < 300 ms"],
    ["/api/search", "http_req_duration{endpoint:search}", "p95 < 300 ms"],
    ["/api/events (first byte)", "events_connect", "p95 < 200 ms"],
  ].map(([name, key, target]) => {
    const m = data.metrics[key];
    const ok = m && Object.values(m.thresholds || {}).every((t) => t.ok);
    return `| ${name} | ${ms(m?.values.med)} | ${ms(m?.values["p(95)"])} | ${target} | ${ok ? "pass" : "fail"} |`;
  });
  const checks = data.metrics.checks?.values.rate ?? 0;
  const md = [
    `## Load test: ${options.vus} VUs for ${options.duration}`,
    "",
    "| Endpoint | Median | p95 | Target | Result |",
    "|---|---|---|---|---|",
    ...rows,
    "",
    `Checks passed: ${(checks * 100).toFixed(2)}% (target > 99%). Requests: ${data.metrics.http_reqs?.values.count ?? 0}.`,
    "",
  ].join("\n");
  return { stdout: `${md}\n`, "load-summary.md": md };
}
