import { useState } from "react";
import { demoChange } from "../../fixtures/demo.ts";
import { apiPost } from "../../lib/api.ts";
import styles from "./Ship.module.css";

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
        <h1 className={styles.h1}>Shipped.</h1>
        <p className="lede">Stripe's change is in Mend's watch list. You'll see the impact map update as it lands.</p>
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
      <button className="btn primary" type="button" onClick={ship} disabled={state === "busy"}>
        {state === "busy" ? "Shipping…" : "Ship the change"}
      </button>
      <p className={styles.fine}>Example data · the phone screen at showtime</p>
    </section>
  );
}
