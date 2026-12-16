import { useEffect, useMemo, useRef, useState } from "react";
import type { Approval, Proof, StageInvestigation } from "@core/types";
import { apiBase, eventsUrl } from "../../lib/api.ts";
import { useEvents, type StageEvent } from "../../lib/useEvents.ts";
import { qr, qrPath } from "../../lib/qr.ts";
import { FlowCanvas, type FlowNode } from "../../components/flow/FlowCanvas.tsx";
import { EvidenceTimeline } from "../../components/evidence/EvidenceTimeline.tsx";
import { EventRail } from "../../components/rail/EventRail.tsx";
import { ProofReplay } from "../../components/proof/ProofReplay.tsx";
import { GateChips, type FixGate } from "../../components/gate/GateChips.tsx";
import { StageClocks, type StageTimings } from "./StageClocks.tsx";
import { InvestigationPanel } from "../../components/evidence/InvestigationPanel.tsx";
import { Strands, type StrandMood } from "../../components/strands/Strands.tsx";
import styles from "./Stage.module.css";

const LAST_GOOD = "Acme Gym · $1,200.00";

/** The projector screen: the whole 3-minute demo driven by /api/events, no
 * clicks after it opens. Beats: idle → flagged (the silent break, n8n still
 * says success) → Mend works (evidence fills) → proved (past runs flip) →
 * waiting for the phone approve → fixed. A second flagged→approved pair is the
 * memory closer, timed in real seconds from event arrivals — never a timer. */
type AtlasTick = { coll: string; op: string; at: number };

interface RunStatus { intervalSec?: number; lastExecutionAt?: string; nextRunAt?: string; patchPublished?: boolean; checkedAt?: string; stageTimings?: StageTimings | null; investigation?: StageInvestigation | null }

export function Stage() {
  const [log, setLog] = useState<{ e: StageEvent; at: number }[]>([]);
  const [atlas, setAtlas] = useState<AtlasTick[]>([]);
  const [status, setStatus] = useState<RunStatus | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [lastHeard, setLastHeard] = useState(() => Date.now());
  const [statusAt, setStatusAt] = useState<number | undefined>();
  const [resetKey, setResetKey] = useState(0);
  const statusPoll = useRef<() => void>(() => {});
  // #729: the auto-fix gate arrives on the SSE `autofix` frame (doc.gate, or the
  // doc itself carrying the fields) — absent until lane Q's engine lands.
  const [gate, setGate] = useState<FixGate | null>(null);
  const { state } = useEvents(50, (e) => {
    setLog((l) => [...l, { e, at: Date.now() }].slice(-200));
    setLastHeard(Date.now());
    if (e.stage === "autofix") {
      const d = e.doc as (FixGate & { gate?: FixGate }) | undefined;
      setGate(d?.gate ?? (d && ("sameVendor" in d || "sameFieldSignature" in d || "undoReady" in d) ? d : null));
    }
  });

  // Atlas writes (incidents/fixes are not stage frames) — patch-published and
  // verified light up only when the write actually lands.
  const [breakEvt, setBreakEvt] = useState<{ name: string; at: number } | null>(null);
  useEffect(() => {
    const src = new EventSource(eventsUrl(), { withCredentials: true } as EventSourceInit);
    src.addEventListener("atlas", (ev) => {
      const f = JSON.parse((ev as MessageEvent).data) as { coll: string; op: string };
      setAtlas((a) => [...a, { coll: f.coll, op: f.op, at: Date.now() }].slice(-100));
      setLastHeard(Date.now());
    });
    // #706 engine: the judge pressed "Break it live" — carries their name.
    src.addEventListener("break", (ev) => {
      const d = JSON.parse((ev as MessageEvent).data) as { name?: string; judge?: string; by?: string; doc?: { by?: string | null; name?: string } | null };
      setBreakEvt({ name: d.doc?.by ?? d.doc?.name ?? d.name ?? d.judge ?? d.by ?? "the judge", at: Date.now() });
      setLastHeard(Date.now());
    });
    // AutoCua finished reading the changelog (#952): re-poll now so the panel slides in live.
    src.addEventListener("investigated", () => {
      statusPoll.current();
      setLastHeard(Date.now());
    });
    return () => src.close();
  }, []);

  // /api/stage/status (lane O) drives the next-run countdown; absent → the polling line.
  useEffect(() => {
    let dead = false;
    const poll = () =>
      fetch(`${apiBase()}/api/stage/status`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((s) => {
          if (dead) return;
          setStatus(s);
          setStatusAt(Date.now());
          setLastHeard(Date.now()); // a good poll is a heartbeat too
        })
        .catch(() => !dead && setStatus(null));
    statusPoll.current = poll;
    void poll();
    const t = setInterval(poll, 15_000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { dead = true; clearInterval(t); clearInterval(tick); };
  }, []);

  // Hidden reset: Shift+R re-seeds the demo and remounts every listener.
  useEffect(() => {
    const onKey = (k: KeyboardEvent) => {
      if (!k.shiftKey || k.key.toLowerCase() !== "r") return;
      fetch(`${apiBase()}/api/demo/reset`, { method: "POST", credentials: "include" }).catch(() => undefined);
      setLog([]);
      setAtlas([]);
      setBreakEvt(null);
      setStatus(null);
      setGate(null);
      setResetKey((n) => n + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const flagged = log.filter((l) => l.e.stage === "flagged");
  const matched = log.filter((l) => l.e.stage === "matched");
  const proved = log.find((l) => l.e.stage === "proved");
  const approveds = log.filter((l) => l.e.stage === "approved" && (l.e.doc as Approval)?.decision === "approved");
  const broken = flagged.length > 0 && !approveds.length;
  const fixed = approveds.length > 0;
  const repeatFlag = fixed ? flagged.find((f) => f.at > approveds[0].at) : undefined;
  const repeatFix = repeatFlag ? approveds.find((a) => a.at > repeatFlag.at) : undefined;
  const secs = (a: { at: number }, b: { at: number }) => `${((b.at - a.at) / 1000).toFixed(1)}s`;

  // The live stage workflow's real node names (#643's renewal-alerts.n8n.json).
  const nodes: FlowNode[] = [
    { label: "Every minute", sub: "Trigger" },
    { label: "Get renewals", sub: "Vendor API", mark: "n8n" },
    { label: "Compose alert", sub: "Format", mark: "n8n" },
    { label: "Post renewal alert", sub: "Slack #renewals" },
  ];
  const proof = proved?.e.doc as Proof | undefined;
  // lane O's status.patchPublished is the n8n read-back; a saved fixes write is only "Fix saved".
  const fixSaved = approveds[0] ? atlas.find((a) => a.coll === "fixes" && a.op !== "insert" && a.at > approveds[0].at) : undefined;
  const patchConfirmed = status?.patchPublished ?? false;
  const verified = approveds[0]
    ? approveds.length > 1 || atlas.some((a) => a.coll === "incidents" && a.op !== "insert" && a.at > approveds[0].at)
    : false;
  const nextIn = status?.nextRunAt ? Math.max(0, Math.ceil((new Date(status.nextRunAt).getTime() - now) / 1000)) : undefined;
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const lastRun = status?.lastExecutionAt ? new Date(status.lastExecutionAt).toLocaleTimeString("en-GB") : undefined;

  const qrMatrix = useMemo(() => qr(`${window.location.origin}/approve`), []);
  // #728: the room reads one hero state — "STEP n OF 8 · NAME" — plus one
  // secondary line. Markers carry the eight steps; words only on current+next.
  const stepNames = [
    "Live", breakEvt ? `Break confirmed · ${breakEvt.name}` : "Break confirmed", "Next run", "Bad message seen",
    "Proof", "Awaiting approval",
    status?.patchPublished !== undefined ? "Patch published" : "Fix saved", "Verified",
  ];
  const stepDone = [
    state === "live", !!breakEvt, nextIn !== undefined || flagged.length > 0,
    flagged.length > 0, !!proof, fixed,
    patchConfirmed || !!fixSaved, verified,
  ];
  const cur = stepDone.indexOf(false) === -1 ? 7 : Math.min(stepDone.indexOf(false), 7);

  // #800 — the back-row hero: one word-state label plus one labelled time.
  // The word carries the meaning (colour only repeats it); a countdown only
  // from a real lastRun/nextRun, a count-up while Mend works, no clock while a
  // person is expected to act, a frozen stamp once a thing is done.
  const hhmmss = (at: number) => new Date(at).toLocaleTimeString("en-GB");
  const detectedAt = breakEvt?.at ?? flagged[0]?.at;
  const provingAt = matched[0]?.at;
  const publishedAt = fixSaved?.at ?? (patchConfirmed ? statusAt : undefined);
  const verifiedTick = atlas.find((a) => a.coll === "incidents" && a.op !== "insert" && approveds[0] && a.at > approveds[0].at);
  const verifiedAt = approveds[1]?.at ?? verifiedTick?.at;
  const badField = (flagged[0]?.e.doc as { fieldPath?: string; field?: string } | undefined)?.fieldPath
    ?? (flagged[0]?.e.doc as { field?: string } | undefined)?.field;
  const pastRuns = (matched[0]?.e.doc as { runs?: number } | undefined)?.runs ?? proof?.runs.length;

  type HeroId = "watching" | "broken" | "proving" | "approval" | "publishing" | "published" | "verified";
  const heroId: HeroId = verified ? "verified"
    : (patchConfirmed || fixSaved) ? "published"
    : fixed ? "publishing"
    : proved ? "approval"
    : provingAt ? "proving"
    : detectedAt ? "broken" : "watching";
  const hero = ({
    watching: {
      label: status?.lastExecutionAt ? "Watching · last run OK" : "Watching",
      time: nextIn !== undefined ? `Next run in ${fmt(nextIn)}` : lastRun ? `Last run ${lastRun}` : "Connecting to live events…",
      tone: "watch",
    },
    broken: {
      label: `Problem detected · ${badField ?? "a field"} went missing`,
      time: `Detected ${hhmmss(detectedAt ?? now)}`,
      tone: "bad",
    },
    proving: {
      label: pastRuns ? `Testing fix · ${pastRuns} past runs` : "Testing fix",
      time: fmt(Math.max(0, Math.floor((now - (provingAt ?? now)) / 1000))),
      tone: "sky",
    },
    approval: {
      label: `Waiting for ${breakEvt?.name ?? "approval"}`,
      time: "Approve on the phone — undo for 10 minutes",
      tone: "warn",
    },
    publishing: {
      label: "Publishing patch",
      time: fmt(Math.max(0, Math.floor((now - (approveds[0]?.at ?? now)) / 1000))),
      tone: "warn",
    },
    published: {
      label: "Patch published · not yet verified",
      time: publishedAt ? `Published ${hhmmss(publishedAt)}` : "Published just now",
      tone: "warn",
    },
    verified: {
      label: "Verified",
      time: verifiedAt ? `Verified ${hhmmss(verifiedAt)}` : "Fresh run clean",
      tone: "ok",
    },
  } satisfies Record<HeroId, { label: string; time: string | null; tone: string }>)[heroId];

  // Honest stale state (#800): the corner always says how fresh the screen is;
  // two missed 15s heartbeats (~30s) greys the hero into "Connection lost —
  // never a stale green. Any frame or a good status poll heals it.
  const silentFor = Math.max(0, now - lastHeard);
  const lost = state === "closed" || silentFor > 30_000;

  // #945: the small strand header mirrors the live beat — calm flow, the red
  // kink while it breaks, the green fill once the proof lands, straight once approved.
  const strandMood: StrandMood =
    heroId === "watching" || lost ? "calm"
    : heroId === "broken" || heroId === "proving" ? "broken"
    : heroId === "approval" ? "proving" : "fixed";

  return (
    <section className={styles.page}>
      <header className={styles.heroWrap}>
        <Strands className={styles.strands} mood={strandMood} progress={heroId === "approval" ? 1 : 0} />
        <p className={`${styles.fresh} ${lost ? styles.freshLost : ""}`}>{lost ? "No heartbeat" : `Updated ${Math.round(silentFor / 1000)}s ago`}</p>
        <h1 className={`${styles.hero} ${lost ? styles.heroLost : styles[`hero_${hero.tone}`]}`}>
          {lost ? `Connection lost · last: ${hero.label}` : hero.label}
        </h1>
        <p className={`${styles.heroSub} ${lost ? styles.heroLostSub : ""}`} aria-live="polite">
          {lost ? `Silent for ${fmt(Math.floor(silentFor / 1000))} — reconnecting` : (hero.time ?? "")}
        </p>
      </header>

      <ol className={styles.marks} aria-label="Where the demo is">
        {stepNames.map((name, i) => {
          const mk = stepDone[i] ? styles.mkDone : i === cur ? styles.mkCur : styles.mkTodo;
          return (
            <li key={name} className={`${styles.mk} ${mk} ${i === 6 ? styles.mkWarn : i === 7 ? styles.mkOk : ""}`} aria-label={`${i + 1}. ${name} — ${stepDone[i] ? "done" : i === cur ? "now" : "waiting"}`}>
              <span className={styles.mkDot} aria-hidden="true">{stepDone[i] ? "✓" : i + 1}</span>
              {(i === cur || i === cur + 1) && <span className={styles.mkName}>{name}</span>}
            </li>
          );
        })}
      </ol>

      <div className={styles.story} key={resetKey}>
        <FlowCanvas nodes={nodes} failEdge={flagged.length || fixed ? 2 : 0} note={flagged.length ? "This is where the customer name went missing." : ""} />

        <div className={styles.beat}>
          <div className={styles.msgCard}>
            <p className={styles.msgLabel}>
              {broken ? "What the client just got" : fixed ? "What the client gets now" : <>Last good message <span className="ex">Example data</span></>}
            </p>
            <p className={styles.msgText}>
              Renewal due: {broken ? <b className={styles.msgBad}>undefined</b> : <b className={styles.msgGood}>Acme Gym</b>} · $1,200.00
            </p>
            {broken ? <p className={styles.saysOk}>✅ n8n says: success</p> : null}
          </div>

          {flagged.length ? <EvidenceTimeline /> : <p className={styles.waiting}>Waiting for the next run…</p>}

          {status?.investigation ? <InvestigationPanel inv={status.investigation} /> : null}

          {proof ? (
            <ProofReplay runs={proof.runs} before="undefined" after={LAST_GOOD} />
          ) : flagged.length ? (
            <p className={styles.waiting}>Proving the fix on past runs — waiting…</p>
          ) : null}

          {proved && !fixed ? (
            <div className={styles.approve}>
              <div>
                <p className={styles.approveText}>Approve on your phone</p>
                <p className={styles.approveSub}>One tap sends it right from the next run. You can undo it for 10 minutes.</p>
              </div>
              <svg className={styles.qr} viewBox={`-4 -4 ${qrMatrix.length + 8} ${qrMatrix.length + 8}`} role="img" aria-label="QR code to the approve page">
                <rect x="-4" y="-4" width={qrMatrix.length + 8} height={qrMatrix.length + 8} fill="var(--paper)" />
                <path d={qrPath(qrMatrix)} fill="var(--paper-ink)" />
              </svg>
            </div>
          ) : null}

          {repeatFlag ? <GateChips gate={gate} /> : null}

          <StageClocks timings={status?.stageTimings} checkedAt={status?.checkedAt} />
        </div>
      </div>

      {/* EventRail renders its own labelled aside — a second one here would
          double the landmark. */}
      <div className={styles.rail}>
        <EventRail />
      </div>
    </section>
  );
}
