/**
 * One change stream per api/events.ts instance (#780), fanned out in memory to every
 * SSE client. A stream per viewer kept about one pooled connection busy with getMores
 * each, so past maxPoolSize 5 they queued and the stage lagged. The shared stream opens
 * on the first subscriber and closes when the last one leaves; each client buffers its
 * own frames, so a slow or not-yet-ready client never holds up the others.
 */
import type { ChangeStream, ChangeStreamDocument, ResumeToken } from "mongodb";

export interface Subscription extends AsyncIterable<ChangeStreamDocument> {
  /** Where the shared stream stood when this client joined: the ready frame's id. */
  token: ResumeToken;
  /** Leave. Ends this client's iteration; the last one out closes the shared stream. */
  close(): void;
}

export interface SharedStream {
  subscribe(): Promise<Subscription>;
}

interface Client extends AsyncIterable<ChangeStreamDocument> {
  push(ev: ChangeStreamDocument): void;
  end(err?: unknown): void;
}

function client(onEnd: () => void): Client {
  const queue: ChangeStreamDocument[] = [];
  let wake = () => {};
  let done = false;
  let error: unknown;
  return {
    push(ev) {
      if (done) return;
      queue.push(ev);
      wake();
    },
    end(err) {
      if (done) return;
      done = true;
      error = err;
      wake();
      onEnd();
    },
    async *[Symbol.asyncIterator]() {
      for (;;) {
        const ev = queue.shift();
        if (ev) yield ev;
        else if (done) {
          if (error) throw error;
          return;
        } else await new Promise<void>((r) => (wake = r));
      }
    },
  };
}

/** `open` watches the unscoped pipeline; clients filter by their own workspace in memory. */
export function sharedStream(open: () => Promise<ChangeStream>): SharedStream {
  const clients = new Set<Client>();
  let stream: Promise<ChangeStream> | undefined;

  const stop = (s: Promise<ChangeStream>, err?: unknown) => {
    if (stream !== s) return;
    stream = undefined;
    s.then((cs) => cs.close()).catch(() => {});
    for (const c of [...clients]) c.end(err);
  };

  const pump = async (s: Promise<ChangeStream>, cs: ChangeStream, first: ChangeStreamDocument | null) => {
    try {
      if (first) for (const c of clients) c.push(first);
      for await (const ev of cs) for (const c of clients) c.push(ev);
      stop(s, new Error("change stream ended"));
    } catch (err) {
      stop(s, err);
    }
  };

  const start = (): Promise<ChangeStream> => {
    const s: Promise<ChangeStream> = open().then(async (cs) => {
      // The first round trip opens the stream, so its token marks "now" for joiners.
      const first = await cs.tryNext().catch(async (err: unknown) => {
        await cs.close().catch(() => {});
        throw err;
      });
      void pump(s, cs, first);
      return cs;
    });
    s.catch((err: unknown) => stop(s, err));
    return s;
  };

  return {
    async subscribe() {
      const c: Client = client(() => {
        clients.delete(c);
        if (!clients.size && stream) stop(stream);
      });
      clients.add(c);
      const cs = await (stream ??= start());
      return { token: cs.resumeToken, close: () => c.end(), [Symbol.asyncIterator]: () => c[Symbol.asyncIterator]() };
    },
  };
}
