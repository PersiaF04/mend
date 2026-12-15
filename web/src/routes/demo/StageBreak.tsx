import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import styles from "./StageBreak.module.css";

type State = "ready" | "pressing" | "done" | "error";

/** /stage/break — the judge's phone page. One button flips Mend's demo vendor to
   v2 (the field rename); the token in the link is the vendor's admin token. */
export function StageBreak() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<State>("ready");

  const flip = async (version: "v1" | "v2") => {
    setState("pressing");
    const r = await fetch("/api/vendor/admin", {
      method: "POST",
      headers: { "content-type": "application/json", "x-vendor-admin-token": token },
      body: JSON.stringify({ version }),
    }).catch(() => null);
    setState(r?.ok ? (version === "v2" ? "done" : "ready") : "error");
  };

  if (state === "done")
    return (
      <section className={styles.page}>
        <h1 className={styles.done}>Done. Watch the screen.</h1>
        <button type="button" className={styles.reset} onClick={() => flip("v1")}>
          Put it back — rename undone
        </button>
      </section>
    );

  return (
    <section className={styles.page}>
      <h1 className={styles.h1}>Break it live.</h1>
      <p className={styles.lede}>
        Nothing errors — the client's renewal message just starts reading{" "}
        <b>"Renewal due: undefined · $1,200.00"</b>. Mend catches it, proves a fix on the
        client's real runs, and asks for one tap.
      </p>
      <button
        type="button"
        className={styles.big}
        disabled={state === "pressing"}
        onClick={() => flip("v2")}
      >
        {state === "pressing" ? "Changing…" : (
          <>
            Change how the billing app names the customer
            <span className={styles.fields}><code>customer_name</code> → <code>customer.display_name</code></span>
          </>
        )}
      </button>
      {state === "error" && (
        <p className={styles.err} role="alert">That link doesn't open the switch — check its token.</p>
      )}
      <p className={styles.note}>The button flips the demo vendor to its new field names.</p>
    </section>
  );
}
