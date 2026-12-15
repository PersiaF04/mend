import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { demoApproval, demoWatch } from "../../fixtures/demo.ts";
import { apiPost } from "../../lib/api.ts";
import { useApprovals, useWatchSummary } from "../../lib/hooks.ts";
import { useLive } from "../../lib/useEvents.ts";
import styles from "./Fixed.module.css";

/** The undo promise on stage: ten minutes from the stamp that says the patch went live. */
const UNDO_WINDOW_MS = 10 * 60_000;

/** Timestamps arrive as ISO strings over JSON and as Dates in fixtures (the lib/time.ts idiom). */
const ms = (d: Date | string | undefined) => (d === undefined ? Number.NaN : d instanceof Date ? d.getTime() : Date.parse(d));

/** "9:42" for a seconds count. */
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export function Fixed() {
  const { data, state, reload } = useApprovals([demoApproval]);
  const { data: watch, state: watchState, reload: reloadWatch } = useWatchSummary(demoWatch);
  // The approval lands over SSE once the patch is applied; a fresh run freshens the counts too.
  useLive(useCallback(() => { reload(); reloadWatch(); }, [reload, reloadWatch]));

  const approvals = data.approvals;
  const approval = approvals[0];
  // The window runs from the server's appliedAt ("the patch is live"), with decidedAt standing
  // in until that stamp lands. The page never invents the start — both are server writes.
  const deadline = ms(approval?.appliedAt ?? approval?.decidedAt) + UNDO_WINDOW_MS;

  // Tick the window down to 0; at 0 the Undo button disables rather than going dead.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Number.isFinite(deadline) ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0;

  // The only roll-back route is POST /api/autofix/:approvalId/undo, and it answers 404 unless the
  // approval is Mend's own auto-fix (src/server/autofix-undo.ts). A person's approval has no
  // endpoint, so no button renders for it — a dead button is worse than none.
  const undoable = approval?.channel === "auto" && !approval.rolledBackAt;
  const [undoState, setUndoState] = useState<"idle" | "busy" | "undone" | "failed">("idle");
  const undo = async () => {
    if (!approval) return;
    setUndoState("busy");
    const ok = await apiPost(`/api/autofix/${encodeURIComponent(approval._id)}/undo`, {}).then(() => true, () => false);
    setUndoState(ok ? "undone" : "failed");
    if (ok) reload(); // the doc gains rolledBackAt, which keeps the block on "Undone" for good.
  };
  const undone = undoState === "undone" || !!approval?.rolledBackAt;

  const total = watch.healthy + watch.unknown + watch.broken;
  const monthStart = new Date(now);
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const mendFixed = approvals.filter(
    (a) => a.decision === "approved" && ms(a.decidedAt) >= monthStart.getTime(),
  ).length;
  // "You fixed 0" is the true constant: every row in approvals is Mend's patch — a person only
  // approves it. There is no manual-fix count to read, so nothing else could be counted.
  const example = state === "fixture" || watchState === "fixture" || watch.seeded === true;

  return (
    <section className={styles.done} aria-live="polite">
      <div className={styles.tick} aria-hidden="true">
        <svg viewBox="0 0 32 32" width="32" height="32">
          <path d="M7 17l6 6 12-14" fill="none" stroke="var(--held)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <h1 className={styles.h1}><span>Fixed.</span> The next renewal alert will say Acme Ltd.</h1>
      <p className="lede">Your team will see this in Slack #renewals tomorrow at 8:00 am.</p>
      <div className="msg" role="img" aria-label="Next message: Renewal due: Acme Ltd, £1,200, 14 Dec">
        <span className="av" aria-hidden="true">R</span>
        <p className="who">Renewals alert <small>Tomorrow 8:00 am</small></p>
        <p className="say">Renewal due: <span className="good">Acme Ltd · £1,200 · 14 Dec</span></p>
      </div>
      <div className={styles.undo}>
        {undone ? (
          <p role="status"><b>Undone.</b> Mend rolled the fix back — the next renewal alert reads the old field again.</p>
        ) : undoable ? (
          <>
            <button className="btn ghost" type="button" disabled={left === 0 || undoState === "busy"} onClick={undo}>
              {undoState === "busy" ? "Undoing…" : "Undo"}
            </button>
            <p>
              {left > 0
                ? <>Changed your mind? You can undo this for 10 minutes (<b>{clock(left)}</b> left).</>
                : "The 10-minute undo window has closed."}
              {undoState === "failed" ? " Undo didn't go through — the fix is still applied." : ""}
            </p>
          </>
        ) : (
          <p>
            Changed your mind? Undo covers only fixes Mend applied on its own
            {approval ? <> — <b>{approval.by}</b> approved this one</> : null}, so there is no roll-back to call.
          </p>
        )}
      </div>
      <div className={styles.next}>
        <p>
          <span className={watch.broken > 0 ? "dot bad" : "dot ok"} aria-hidden="true"></span>
          {total > 0 && watch.healthy === total ? (
            <>All {total} automations are healthy again. </>
          ) : (
            <>
              {watch.healthy} of {total} automations healthy
              {watch.broken > 0 ? ` — ${watch.broken} still broken` : ""}
              {watch.unknown > 0 ? `, ${watch.unknown} not checked in a week` : ""}.{" "}
            </>
          )}
          <b>Mend fixed {mendFixed} · You fixed 0</b> this month.
          {example ? <> <span className="ex">Example data</span></> : null}
        </p>
        <Link className="btn primary" to="/">Back home</Link>
      </div>
      <p className={styles.fine}>Recorded as approval {approval?._id ?? "pending"}{state === "fixture" ? <> <span className="ex">Example data</span></> : null}</p>
    </section>
  );
}
