import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { demoChange } from "../../fixtures/demo.ts";
import { apiPost } from "../../lib/api.ts";
import styles from "./Ship.module.css";

/** Mono field path that may wrap only at separators — never mid-word (#744). */
function Mono({ text }: { text: string }) {
  const parts = text.split(/(?<=[.{}[\]\/])/g);
  return <>{parts.map((p, i) => <Fragment key={i}>{p}{i < parts.length - 1 ? <wbr /> : null}</Fragment>)}</>;
}

export function Ship() {
  const [state, setState] = useState<"ready" | "busy" | "shipped">("ready");
  const ship = async () => {
    setState("busy");
    await apiPost("/api/changes", demoChange).catch(() => undefined);
    setState("shipped");
  };

  if (state === "shipped") {
    return (
      <section className={styles.ship} aria-live="polite">
        <div className={styles.tick} aria-hidden="true">
          <svg viewBox="0 0 32 32" width="32" height="32">
            <path d="M7 17l6 6 12-14" fill="none" stroke="var(--held)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <h1 className={styles.h1}><span className={styles.done}>Shipped.</span></h1>
        <p className="lede">Stripe's change is in Mend's watch list. You'll see the impact map update as it lands.</p>
        <Link className="btn primary" to="/map">Watch the impact map</Link>
      </section>
    );
  }

  return (
    <section className={styles.ship}>
      <h1 className={styles.h1}>Ship the Stripe change</h1>
      <p className="lede">
        This sends Mend the real <code className={styles.code}>2025-03-31.basil</code> change record.
        Mend checks every client automation against it, in seconds.
      </p>
      <div className={styles.card} aria-label="The change record that ships">
        <div className={styles.cardHead}>
          <span className={styles.vendor}>Stripe</span>
          <code className={styles.version}><Mono text={demoChange.version} /></code>
          <span className={styles.date}>31 Mar 2025</span>
        </div>
        <p className={styles.cardTitle}>{demoChange.title}</p>
        <pre className={styles.diff} aria-label="What changed, before and after">
<span className={styles.minus}>- <Mono text={demoChange.removedFieldPaths[0]} /></span>
<span className={styles.plus}>+ <Mono text={demoChange.replacements[0].to} /></span>
        </pre>
        <p className={styles.cardMeta}>
          {demoChange.removedFieldPaths.length} field removed · the rest of the API is unchanged ·{" "}
          <a className={styles.source} href={demoChange.sourceUrl}>Stripe changelog</a>
        </p>
      </div>
      <button className="btn primary" type="button" onClick={ship} disabled={state === "busy"}>
        {state === "busy" ? "Shipping…" : "Ship the change"}
      </button>
      {state === "busy" ? (
        <p className={styles.busy} role="status">
          <span className={styles.pulse} aria-hidden="true" />
          Sending the change to Mend…
        </p>
      ) : null}
      <p className={styles.fine}>Example data · the phone screen at showtime</p>
    </section>
  );
}
