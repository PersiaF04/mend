import { Link } from "react-router-dom";
import { demoApproval } from "../../fixtures/demo.ts";
import { useApprovals } from "../../lib/hooks.ts";
import { useLive } from "../../lib/useEvents.ts";
import styles from "./Fixed.module.css";

export function Fixed() {
  const { data: approval, state, reload } = useApprovals([demoApproval]);
  useLive(reload); // the approval lands over SSE once the patch is applied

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
        <button className="btn ghost" type="button">Undo</button>
        <p>Changed your mind? You can undo this for 10 minutes (<b>9:42</b> left).</p>
      </div>
      <div className={styles.next}>
        <p>
          <span className="dot ok" aria-hidden="true"></span>
          All 12 automations are healthy again. <b>Mend fixed 4 · You fixed 0</b> this month.
        </p>
        <Link className="btn primary" to="/">Back home</Link>
      </div>
      <p className={styles.fine}>Recorded as approval {approval.approvals[0]?._id ?? "pending"}{state === "fixture" ? <> <span className="ex">Example data</span></> : null}</p>
    </section>
  );
}
