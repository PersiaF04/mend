import type { ServerResponse } from "node:http";

/** Pipeline stages the UI shows, in order. */
export const STAGES = ["flagged", "matched", "proved", "approved", "autofix"] as const;
export type Stage = (typeof STAGES)[number];

export interface StageEvent {
  stage: Stage;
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
    const frame = `event: ${event.stage}\ndata: ${JSON.stringify(event)}\n\n`;
    for (const res of this.#clients) res.write(frame);
  }
}
