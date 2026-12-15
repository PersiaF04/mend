import { useEffect, useRef, useState } from "react";
import { eventsUrl } from "./api.ts";

/** One pipeline stage tick, pushed over SSE: event: <stage>, data {stage, collection, doc}. */
export interface StageEvent {
  stage: string;
  collection: string;
  doc: unknown;
  /** The frame's id: the change stream's resume token. */
  id?: string;
}

/**
 * connecting → live (the stream said `ready`), reconnecting (dropped; EventSource retries
 * with Last-Event-ID, so nothing is missed), closed (refused, e.g. no session: no retry).
 */
export type EventsState = "connecting" | "live" | "reconnecting" | "closed";

export const STAGES = ["flagged", "matched", "proved", "approved"] as const;
const CAP = 50;

/**
 * Subscribe to /api/events with the session cookie (#455). History is newest first and
 * bounded to `max`. `onEvent` fires for every stage frame, e.g. a hook's `reload`.
 */
export function useEvents(max = CAP, onEvent?: (e: StageEvent) => void): { events: StageEvent[]; state: EventsState; lastEventId: string | null } {
  const [events, setEvents] = useState<StageEvent[]>([]);
  const [state, setState] = useState<EventsState>("connecting");
  const [lastEventId, setLastEventId] = useState<string | null>(null);
  const handler = useRef(onEvent);
  handler.current = onEvent;
  useEffect(() => {
    if (typeof EventSource === "undefined") return setState("closed");
    const src = new EventSource(eventsUrl(), { withCredentials: true });
    const live = () => setState("live");
    const onFrame = (e: MessageEvent) => {
      live();
      if (e.lastEventId) setLastEventId(e.lastEventId);
      try {
        const parsed = { ...(JSON.parse(e.data as string) as StageEvent), ...(e.lastEventId ? { id: e.lastEventId } : {}) };
        setEvents((prev) => (parsed.id && prev.some((p) => p.id === parsed.id) ? prev : [parsed, ...prev].slice(0, max)));
        handler.current?.(parsed);
      } catch {
        // ignore malformed frames
      }
    };
    src.onopen = live;
    src.onerror = () => setState(src.readyState === EventSource.CLOSED ? "closed" : "reconnecting");
    src.onmessage = onFrame;
    src.addEventListener("ready", live);
    for (const stage of STAGES) src.addEventListener(stage, onFrame);
    return () => src.close();
  }, [max]);
  return { events, state, lastEventId };
}

/** Refetch a hook's data whenever the pipeline moves: `useLive(useWorkflows(f).reload)`. */
export function useLive(reload: () => void): EventsState {
  return useEvents(1, () => reload()).state;
}
