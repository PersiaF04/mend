import { useEffect, useRef, useState } from "react";
import styles from "./EventRail.module.css";

/** One write Atlas made — from the "atlas" SSE frame (#667 contract). */
export interface AtlasFrame {
  coll: "incidents" | "impacts" | "matches" | "proofs" | "fixes" | "approvals";
  op: "insert" | "update" | "replace";
  id: string;
  at: string;
}

const CAP = 24;

/**
 * The change-stream rail: every write Atlas makes to the incident's world,
 * newest first — coll · op · time. Listens for "atlas" frames on /api/events;
 * replays `fixture` (slowly, so the room sees rows land) when no live
 * frames have arrived — the stage never shows a dead rail.
 */
export function EventRail({ fixture = [] }: { fixture?: AtlasFrame[] }) {
  const [frames, setFrames] = useState<AtlasFrame[]>([]);
  const [live, setLive] = useState(false);
  const seen = useRef(new Set<string>());

  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const src = new EventSource("/api/events");
    src.addEventListener("atlas", (e) => {
      const f = JSON.parse((e as MessageEvent).data) as AtlasFrame;
      const key = f.coll + ":" + f.id + ":" + f.op;
      if (seen.current.has(key)) return;
      seen.current.add(key);
      setLive(true);
      setFrames((fs) => [f, ...fs].slice(0, CAP));
    });
    return () => src.close();
  }, []);

  // Demo fallback: drip the fixture in while nothing live has arrived.
  useEffect(() => {
    if (live || fixture.length === 0) return;
    let i = 0;
    const t = setInterval(() => {
      const f = fixture[i++];
      if (!f || live) return clearInterval(t);
      setFrames((fs) => [f, ...fs].slice(0, CAP));
    }, 1400);
    return () => clearInterval(t);
  }, [live, fixture]);

  return (
    <aside className={styles.rail} aria-label="Atlas writes, live">
      <h2 className={styles.title}>Atlas writes</h2>
      {!live && frames.length > 0 && <span className="ex">Example data</span>}
      {frames.length === 0 && <p className={styles.empty}>Waiting for the first write…</p>}
      {frames.map((f) => (
        <div className={styles.row} key={f.coll + f.id + f.op + f.at}>
          <span className={styles.coll}>{f.coll}</span>
          <span className={styles.op}>{f.op}</span>
          <span className={styles.at}>{new Date(f.at).toLocaleTimeString()}</span>
        </div>
      ))}
    </aside>
  );
}
