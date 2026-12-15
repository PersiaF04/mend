import type { ServerResponse } from "node:http";

/** Pipeline stages the UI shows, in order. */
export const STAGES = ["flagged", "matched", "proved", "approved", "autofix"] as const;
export type Stage = (typeof STAGES)[number];
/** Stage-only moments, written to `stage_events` (#706): the judge's break, the fix landing in the vector index (#707), AutoCua's finding (#951). */
export const STAGE_EVENT_KINDS = ["break", "memory_indexed", "investigated"] as const;
export type StageEventKind = (typeof STAGE_EVENT_KINDS)[number];

export interface StageEvent {
  stage: Stage | StageEventKind;
  /** The collection the document was written to. */
  collection: string;
  doc: unknown;
}

/** Fans stage events out to every open Server-Sent Events connection. */
export class EventHub {
  #clients = new Set<ServerResponse>();

  get size(): number {
    return this.#clients.size;
  }

  attach(res: ServerResponse): void {
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    res.write(": connected\n\n");
    this.#clients.add(res);
    res.on("close", () => this.#clients.delete(res));
  }

  publish(event: StageEvent): void {
    this.frame(event.stage, event);
  }

  /** A named frame with an arbitrary payload — the atlas rail's ticks aren't StageEvents. */
  frame(name: string, data: unknown): void {
    const frame = `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of this.#clients) res.write(frame);
  }
}
