import { classifyChange } from "../classify.ts";
import { allChanges } from "../registry.ts";
import type { ChangeKind, VendorChangeRecord } from "../types.ts";
import { watchChangelogs, type CandidateChangeEvent, type ChangelogFetcher, type SnapshotStore } from "../watcher.ts";

export interface WatchedSource {
  id: string;
  vendor: string;
  url: string;
  recordIds: string[];
  platforms: VendorChangeRecord["platforms"];
}

export interface InvestigateChangeEvent {
  id: string;
  vendor: string;
  url: string;
  seedUrl: string;
  task: string;
  summary: string;
  added: string[];
  kind: ChangeKind | null;
  recordIds: string[];
  platforms: VendorChangeRecord["platforms"];
  detectedAt: string;
}

export interface WatchPipelineOptions {
  fetch: ChangelogFetcher;
  store: SnapshotStore;
  records?: readonly VendorChangeRecord[];
  now?: () => Date;
  onChange?: (event: InvestigateChangeEvent) => void | Promise<void>;
}

export interface WatchScheduleOptions extends Omit<WatchPipelineOptions, "store"> {
  store?: SnapshotStore;
  intervalMs: number;
  immediate?: boolean;
  onError?: (error: unknown) => void;
}

export interface WatchHandle { tick: () => Promise<InvestigateChangeEvent[]>; stop: () => void; }

export function memorySnapshotStore(): SnapshotStore {
  const snaps = new Map<string, string>();
  return {
    async read(key) { return snaps.get(key) ?? null; },
    async write(key, content) { snaps.set(key, content); },
  };
}

export function sourcesFromRecords(records: readonly VendorChangeRecord[] = allChanges()): WatchedSource[] {
  const byUrl = new Map<string, WatchedSource>();
  for (const r of records) {
    const existing = byUrl.get(r.changelogUrl);
    if (existing) {
      if (!existing.recordIds.includes(r.id)) existing.recordIds.push(r.id);
      for (const p of r.platforms) if (!existing.platforms.includes(p)) existing.platforms.push(p);
    } else {
      byUrl.set(r.changelogUrl, { id: r.id, vendor: r.vendor, url: r.changelogUrl, recordIds: [r.id], platforms: [...r.platforms] });
    }
  }
  return [...byUrl.values()];
}

export function normalizeChangeEvent(event: CandidateChangeEvent, source: WatchedSource, now: Date = new Date()): InvestigateChangeEvent {
  return {
    id: source.id,
    vendor: event.vendor,
    url: event.url,
    seedUrl: event.url,
    task: `Investigate ${event.vendor} changelog change: ${event.summary}`,
    summary: event.summary,
    added: [...event.added],
    kind: classifyChange(event.summary),
    recordIds: [...source.recordIds],
    platforms: [...source.platforms],
    detectedAt: now.toISOString(),
  };
}

export async function runWatchCycle(opts: WatchPipelineOptions): Promise<InvestigateChangeEvent[]> {
  const records = [...(opts.records ?? allChanges())];
  const sources = new Map(sourcesFromRecords(records).map((s) => [s.url, s]));
  const baselines = new Set<string>();
  const staged = new Map<string, string>();
  const stagedStore: SnapshotStore = {
    async read(key) { const prev = await opts.store.read(key); if (prev === null) baselines.add(key); return prev; },
    async write(key, content) { if (baselines.has(key)) await opts.store.write(key, content); else staged.set(key, content); },
  };
  const raw = await watchChangelogs({ fetch: opts.fetch, store: stagedStore, records });
  const now = opts.now?.() ?? new Date();
  const normalized: InvestigateChangeEvent[] = [];
  for (const event of raw) {
    const source = sources.get(event.url);
    if (!source) continue;
    const item = normalizeChangeEvent(event, source, now);
    await opts.onChange?.(item);
    normalized.push(item);
  }
  for (const [key, content] of staged) await opts.store.write(key, content);
  return normalized;
}

export function startWatchSchedule(opts: WatchScheduleOptions): WatchHandle {
  if (!(opts.intervalMs > 0)) throw new RangeError("intervalMs must be > 0");
  const store = opts.store ?? memorySnapshotStore();
  let running = false;
  let stopped = false;
  const tick = async (): Promise<InvestigateChangeEvent[]> => {
    if (running || stopped) return [];
    running = true;
    try { return await runWatchCycle({ ...opts, store }); } finally { running = false; }
  };
  const runSafe = () => { if (!stopped) void tick().catch((err) => { opts.onError?.(err); }); };
  if (opts.immediate) runSafe();
  const timer = setInterval(runSafe, opts.intervalMs);
  timer.unref?.();
  return { tick, stop: () => { stopped = true; clearInterval(timer); } };
}
