import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import styles from "./StageBreak.module.css";

type State = "ready" | "sending" | "done" | "error";

/** /stage/break — the judge's phone page. One button flips Mend's demo vendor to
   v2 (the field rename); the token in the link is the vendor's admin token.
   An optional first name rides along so the projector can say who broke it. */
export function StageBreak() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [name, setName] = useState("");
  const [state, setState] = useState<State>("ready");

  const flip = async (version: "v1" | "v2") => {
    setState("sending");
    const by = name.trim().slice(0, 24);
    const r = await fetch("/api/vendor/admin", {
      method: "POST",
      headers: { "content-type": "application/json", "x-vendor-admin-token": token },
      body: JSON.stringify(by ? { version, by } : { version }),
    }).catch(() => null);
    if (r?.ok) {
      setState(version === "v2" ? "done" : "ready");
      navigator.vibrate?.(40);
    } else {
      setState("error");
    }
  };

  if (state === "done")
    return (
      <section className={styles.page}>
        <h1 className={styles.done}>Field renamed ✓</h1>
        <p className={styles.fieldsDone}><code>customer_name</code> → <code>customer.display_name</code></p>
        <button type="button" className={styles.reset} disabled={state === "sending"} onClick={() => flip("v1")}>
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
      <label className={styles.who}>
        Who's breaking it? <span className={styles.opt}>(optional)</span>
        <input
          className={styles.name}
          type="text"
          value={name}
          maxLength={24}
          autoComplete="given-name"
          placeholder="First name"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <button
        type="button"
        className={styles.big}
        disabled={state === "sending"}
        onClick={() => flip("v2")}
      >
        {state === "sending" ? "Sending…" : (
          <>
            Change how the billing app names the customer
            <span className={styles.fields}><code>customer_name</code> → <code>customer.display_name</code></span>
          </>
        )}
      </button>
      {state === "error" && (
        <p className={styles.err} role="alert">Not confirmed — use the backup phone.</p>
      )}
      <p className={styles.note}>The button flips the demo vendor to its new field names.</p>
    </section>
  );
}
