import { allChanges } from "./registry.ts";
import type { VendorChangeRecord } from "./types.ts";

export type ChangelogFetcher = (url: string) => Promise<string>;
export interface SnapshotStore {
  read(key: string): Promise<string | null>;
  write(key: string, content: string): Promise<void>;
}
export interface FsLike {
  readFile(path: string, encoding: "utf8"): Promise<string>;
  writeFile(path: string, data: string, encoding: "utf8"): Promise<void>;
  mkdir(path: string, opts: { recursive: true }): Promise<string | undefined>;
}
export interface CandidateChangeEvent {
  vendor: string;
  url: string;
  summary: string;
  added: string[];
}
export interface WatchOptions {
  fetch: ChangelogFetcher;
  store: SnapshotStore;
  records?: VendorChangeRecord[];
  onEvent?: (event: CandidateChangeEvent) => void;
}

export function fsSnapshotStore(dir: string, fs: FsLike): SnapshotStore {
  const pathFor = (key: string) => `${dir.replace(/\/+$/, "")}/${key}`;
  return {
    async read(key) {
      try {
        return await fs.readFile(pathFor(key), "utf8");
      } catch (err) {
        if ((err as { code?: string }).code === "ENOENT") return null;
        throw err;
      }
    },
    async write(key, content) {
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(pathFor(key), content, "utf8");
    },
  };
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'",
};
const clean = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(?:amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m] ?? m)
    .replace(/\s+/g, " ")
    .trim();

export function extractEntries(raw: string): string[] {
  const rss = [...raw.matchAll(/<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi)];
  if (rss.length > 0) {
    return rss
      .map((m) => {
        const title = clean(m[1].match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? m[1]);
        const idMatch =
          m[1].match(/<(?:guid|id)\b[^>]*>([\s\S]*?)<\/(?:guid|id)>/i) ??
          m[1].match(/<(?:pubDate|updated)\b[^>]*>([\s\S]*?)<\/(?:pubDate|updated)>/i);
        const id = clean(idMatch?.[1] ?? "");
        return id && id !== title ? `${title} [${id}]` : title;
      })
      .filter(Boolean);
  }
  return raw
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<(?:\/(?:p|li|div|tr|h[1-6])|br\s*\/?)>/gi, "\n")
    .split("\n")
    .map(clean)
    .filter(Boolean);
}

export function diffContent(previous: string, current: string): string[] {
  const seen = new Set(extractEntries(previous));
  return [...new Set(extractEntries(current).filter((e) => !seen.has(e)))];
}

const summarize = (added: string[]) =>
  added.length > 3 ? `${added.slice(0, 3).join("; ")} (+${added.length - 3} more)` : added.join("; ");

const keyFor = (url: string) => `${url.replace(/[^a-zA-Z0-9._-]+/g, "_")}.snap`;

export async function watchChangelogs(opts: WatchOptions): Promise<CandidateChangeEvent[]> {
  const seenUrls = new Set<string>();
  const pending: Array<{ key: string; content: string; event?: CandidateChangeEvent }> = [];
  for (const record of opts.records ?? allChanges()) {
    if (seenUrls.has(record.changelogUrl)) continue;
    seenUrls.add(record.changelogUrl);
    const key = keyFor(record.changelogUrl);
    const current = await opts.fetch(record.changelogUrl);
    const previous = await opts.store.read(key);
    if (previous === null) {
      pending.push({ key, content: current });
      continue;
    }
    const added = diffContent(previous, current);
    if (added.length === 0) continue;
    pending.push({
      key,
      content: current,
      event: { vendor: record.vendor, url: record.changelogUrl, summary: summarize(added), added },
    });
  }
  const events: CandidateChangeEvent[] = [];
  for (const item of pending) {
    await opts.store.write(item.key, item.content);
    if (item.event) {
      opts.onEvent?.(item.event);
      events.push(item.event);
    }
  }
  return events;
}
