import { useEffect, useState } from "react";
import { eventsUrl } from "./api.ts";

/** One pipeline stage tick, pushed over SSE: event: <stage>, data {stage, collection, doc}. */
export interface StageEvent {
  stage: string;
  collection: string;
  doc: unknown;
}

export type EventsState = "connecting" | "live" | "reconnecting";

const STAGES = ["flagged", "matched", "proved", "approved"] as const;
const CAP = 50;

/**
 * Subscribe to /api/events. EventSource resumes itself with Last-Event-ID;
 * `state` exposes whether the stream is live for the UI's status edge.
 */
export function useEvents(max = CAP): { events: StageEvent[]; state: EventsState } {
  const [events, setEvents] = useState<StageEvent[]>([]);
  const [state, setState] = useState<EventsState>("connecting");
  useEffect(() => {
    const src = new EventSource(eventsUrl());
    const onEvent = (e: MessageEvent) => {
      try {
        const parsed = JSON.parse(e.data as string) as StageEvent;
        setEvents((prev) => [parsed, ...prev].slice(0, max));
      } catch {
        // ignore malformed frames
      }
    };
    src.onopen = () => setState("live");
    src.onerror = () => setState("reconnecting");
    src.onmessage = onEvent;
    for (const stage of STAGES) src.addEventListener(stage, onEvent);
    return () => src.close();
  }, [max]);
  return { events, state };
}
