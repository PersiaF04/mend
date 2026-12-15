import { useEffect, useMemo, useState } from "react";
import type { Approval, Proof } from "@core/types";
import { eventsUrl } from "../../lib/api.ts";
import { useEvents, type StageEvent } from "../../lib/useEvents.ts";
import { qr, qrPath } from "../../lib/qr.ts";
import { FlowCanvas, type FlowNode } from "../../components/flow/FlowCanvas.tsx";
import { EvidenceTimeline } from "../../components/evidence/EvidenceTimeline.tsx";
import { EventRail } from "../../components/rail/EventRail.tsx";
import { ProofReplay } from "../../components/proof/ProofReplay.tsx";
import { GateChips, type FixGate } from "../../components/gate/GateChips.tsx";
import styles from "./Stage.module.css";

const LAST_GOOD = "Acme Gym · $1,200.00";

/** The projector screen: the whole 3-minute demo driven by /api/events, no
 * clicks after it opens. Beats: idle → flagged (the silent break, n8n still
 * says success) → Mend works (evidence fills) → proved (past runs flip) →
 * waiting for the phone approve → fixed. A second flagged→approved pair is the
 * memory closer, timed in real seconds from event arrivals — never a timer. */
type AtlasTick = { coll: string; op: string; at: number };

interface RunStatus { intervalSec?: number; lastExecutionAt?: string; nextRunAt?: string; patchPublished?: boolean }

export function Stage() {
  const [log, setLog] = useState<{ e: StageEvent; at: number }[]>([]);
  const [atlas, setAtlas] = useState<AtlasTick[]>([]);
  const [status, setStatus] = useState<RunStatus | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [resetKey, setResetKey] = useState(0);
  // #729: the auto-fix gate arrives on the SSE `autofix` frame (doc.gate, or the
  // doc itself carrying the fields) — absent until lane Q's engine lands.
  const [gate, setGate] = useState<FixGate | null>(null);
  const { state } = useEvents(50, (e) => {
    setLog((l) => [...l, { e, at: Date.now() }].slice(-200));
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
    });
    // #706 engine: the judge pressed "Break it live" — carries their name.
    src.addEventListener("break", (ev) => {
      const d = JSON.parse((ev as MessageEvent).data) as { name?: string; judge?: string; by?: string; doc?: { by?: string | null; name?: string } | null };
      setBreakEvt({ name: d.doc?.by ?? d.doc?.name ?? d.name ?? d.judge ?? d.by ?? "the judge", at: Date.now() });
    });
    return () => src.close();
  }, []);

  // /api/stage/status (lane O) drives the next-run countdown; absent → the polling line.
  useEffect(() => {
    let dead = false;
    const poll = () =>
      fetch("/api/stage/status", { credentials: "same-origin" })
        .then((r) => (r.ok ? r.json() : null))
        .then((s) => !dead && setStatus(s))
        .catch(() => !dead && setStatus(null));
    void poll();
    const t = setInterval(poll, 15_000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { dead = true; clearInterval(t); clearInterval(tick); };
  }, []);

  // Hidden reset: Shift+R re-seeds the demo and remounts every listener.
  useEffect(() => {
    const onKey = (k: KeyboardEvent) => {
      if (!k.shiftKey || k.key.toLowerCase() !== "r") return;
      fetch("/api/demo/reset", { method: "POST" }).catch(() => undefined);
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
  const secondary = [
    state === "live" ? "Watching every run" : "Connecting to live events…",
    breakEvt ? `${breakEvt.name} broke it · ${new Date(breakEvt.at).toLocaleTimeString("en-GB")}` : "Waiting for the judge to break it",
    nextIn !== undefined ? `Next run in ${fmt(nextIn)}` : lastRun ? `Polling every 15s · last run ${lastRun}` : "Polling every 15s",
    "Waiting for the garbled post",
    proof ? `Proof ${proof.passed}/${proof.runs.length} · 0 messages sent` : "Proving the fix on past runs",
    fixed ? "Approved" : "Approve on your phone — undo for 10 minutes",
    patchConfirmed ? "Live in n8n" : fixSaved ? "Saved by Mend — publishing" : "Saving the patch",
    approveds.length > 1 && flagged.length > 1 && repeatFix && repeatFlag ? `Repeat fix in ${secs(repeatFlag, repeatFix)}` : "Fresh run clean",
  ][cur];

  return (
    <section className={styles.page}>
      <header className={styles.heroWrap}>
        <h1 key={cur} className={styles.hero}>
          Step {cur + 1} of 8 · {stepNames[cur]}
        </h1>
        <p className={styles.heroSub} aria-live="polite">{secondary}</p>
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

          {repeatFlag ? (
            <dl className={styles.watch} aria-label="First fix versus repeat fix">
              <div className={styles.watchCell}>
                <dt>First fix — found to approved</dt>
                <dd>{approveds[0] && flagged[0] ? secs(flagged[0], approveds[0]) : "—"}</dd>
              </div>
              <div className={styles.watchCell}>
                <dt>Repeat fix — Mend already knew it</dt>
                <dd>{repeatFix ? secs(repeatFlag, repeatFix) : "fixing…"}</dd>
              </div>
            </dl>
          ) : null}
        </div>
      </div>

      <aside className={styles.rail} aria-label="Every write Atlas makes, live">
        <EventRail />
      </aside>
    </section>
  );
}
