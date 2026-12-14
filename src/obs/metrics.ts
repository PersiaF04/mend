/**
 * Counters and histograms kept in Atlas as one document per series per minute (#536),
 * so every stateless instance adds to the same numbers and none holds them in memory.
 * `renderPrometheus` sums the retained minutes into Prometheus text for GET /api/metrics.
 */
import type { Db } from "mongodb";

export const METRICS = "metrics";
/** Upper bounds in milliseconds for duration histograms. */
export const BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 30000, 60000] as const;
/** Minute buckets live this long, then Atlas drops them by TTL. */
export const RETAIN_SECONDS = 7 * 24 * 3600;

export type Labels = Record<string, string>;
export type Sample = { kind: "counter"; name: string; labels: Labels; inc?: number } | { kind: "histogram"; name: string; labels: Labels; ms: number };

export interface MetricDoc {
  _id: string;
  kind: Sample["kind"];
  name: string;
  labels: Labels;
  minute: Date;
  count: number;
  sum?: number;
  /** Observations at or below each bound, keyed `le_<ms>`, cumulative as Prometheus wants. */
  buckets?: Record<string, number>;
}

const labelKey = (labels: Labels) => Object.keys(labels).sort().map((k) => `${k}=${labels[k]}`).join(",");
export const minuteOf = (at: Date) => new Date(Math.floor(at.getTime() / 60_000) * 60_000);

/** The upsert for one sample: `$inc` only, so concurrent instances never lose a count. */
export function metricUpdate(s: Sample, at = new Date()) {
  const minute = minuteOf(at);
  const _id = `${s.name}|${labelKey(s.labels)}|${minute.toISOString()}`;
  const inc: Record<string, number> = { count: s.kind === "counter" ? (s.inc ?? 1) : 1 };
  if (s.kind === "histogram") {
    inc.sum = s.ms;
    for (const le of BUCKETS_MS) if (s.ms <= le) inc[`buckets.le_${le}`] = 1;
  }
  return { filter: { _id }, update: { $setOnInsert: { kind: s.kind, name: s.name, labels: s.labels, minute }, $inc: inc }, upsert: true };
}

const indexed = new WeakSet<Db>();

/** Writes samples; never throws, because metrics must not break a request. */
export async function record(db: Db, samples: Sample[], at = new Date()): Promise<void> {
  if (!samples.length) return;
  try {
    const col = db.collection<MetricDoc>(METRICS);
    if (!indexed.has(db)) {
      indexed.add(db);
      await col.createIndex({ minute: 1 }, { expireAfterSeconds: RETAIN_SECONDS });
    }
    await col.bulkWrite(samples.map((s) => ({ updateOne: metricUpdate(s, at) })), { ordered: false });
  } catch {
    /* best effort */
  }
}

const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
const fmt = (labels: Labels, extra: Labels = {}) => {
  const all = { ...labels, ...extra };
  const parts = Object.keys(all).sort().map((k) => `${k}="${esc(all[k]!)}"`);
  return parts.length ? `{${parts.join(",")}}` : "";
};

/** Sums minute buckets per series and renders Prometheus text exposition (v0.0.4). */
export function renderPrometheus(docs: MetricDoc[]): string {
  const series = new Map<string, MetricDoc>();
  for (const d of docs) {
    const key = `${d.name}|${labelKey(d.labels)}`;
    const acc = series.get(key) ?? { ...d, count: 0, sum: 0, buckets: {} };
    acc.count += d.count;
    acc.sum = (acc.sum ?? 0) + (d.sum ?? 0);
    for (const [k, v] of Object.entries(d.buckets ?? {})) acc.buckets![k] = (acc.buckets![k] ?? 0) + v;
    series.set(key, acc);
  }
  const out: string[] = [];
  const typed = new Set<string>();
  for (const s of [...series.values()].sort((a, b) => (a.name + labelKey(a.labels)).localeCompare(b.name + labelKey(b.labels)))) {
    const type = s.kind === "counter" ? "counter" : "histogram";
    if (!typed.has(s.name)) typed.add(s.name), out.push(`# TYPE ${s.name} ${type}`);
    if (s.kind === "counter") {
      out.push(`${s.name}${fmt(s.labels)} ${s.count}`);
      continue;
    }
    for (const le of BUCKETS_MS) out.push(`${s.name}_bucket${fmt(s.labels, { le: String(le) })} ${s.buckets?.[`le_${le}`] ?? 0}`);
    out.push(`${s.name}_bucket${fmt(s.labels, { le: "+Inf" })} ${s.count}`);
    out.push(`${s.name}_sum${fmt(s.labels)} ${Math.round((s.sum ?? 0) * 1000) / 1000}`);
    out.push(`${s.name}_count${fmt(s.labels)} ${s.count}`);
  }
  return out.join("\n") + "\n";
}

/** Every retained minute bucket, rendered for a scrape. */
export async function scrape(db: Db): Promise<string> {
  return renderPrometheus(await db.collection<MetricDoc>(METRICS).find({}).toArray());
}
