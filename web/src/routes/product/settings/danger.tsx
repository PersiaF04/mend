import { useEffect, useRef, useState, type FormEvent } from "react";
import { SettingsNav } from "./nav.tsx";
import styles from "./danger.module.css";

/** Fixture workspace name until the workspace API is wired. */
const WORKSPACE_NAME = "Demo agency";

const LOSSES = [
  "every client and its connections",
  "every recorded run and fix",
  "every member's access to this workspace",
];

/** Settings → Danger zone: export first, then a bordered, type-to-confirm delete. */
export function DangerZone() {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleted, setDeleted] = useState(false);
  const armRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  // The arm button is remounted when the confirm closes, so focus it after render.
  useEffect(() => {
    if (!confirming && restoreFocus.current) {
      restoreFocus.current = false;
      armRef.current?.focus();
    }
  }, [confirming]);

  const onConfirm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // TODO: wire DELETE /api/workspace
    setDeleted(true);
  };

  const cancel = () => {
    restoreFocus.current = true;
    setConfirming(false);
    setTyped("");
  };

  return (
    <section className={styles.page}>
      <SettingsNav />
      <h1 className={styles.title}>Danger zone</h1>
      <p className={styles.copy}>
        Everything on this page is permanent. Export a copy first — once it&apos;s gone, it&apos;s gone.
      </p>
      {deleted ? (
        <section className={styles.done} aria-live="polite">
          <h2 className={styles.cardTitle}>Workspace deleted</h2>
          <p className={styles.copy}>{WORKSPACE_NAME} and everything in it is gone.</p>
        </section>
      ) : (
        <>
          <section className={styles.card}>
            <h2 className={styles.cardTitle}>Export your data first</h2>
            <p className={styles.copy}>
              Download every client, connection and recorded run as a file. After the workspace is
              deleted, this copy is all that&apos;s left.
            </p>
            <a className={styles.exportLink} href="#">
              Download a copy
            </a>
          </section>

          <section className={styles.dangerZone} aria-labelledby="delete-title">
            <h2 id="delete-title" className={styles.cardTitle}>
              Delete this workspace
              <span className={styles.permanent}>Can&apos;t be undone</span>
            </h2>
            <p className={styles.copy}>Deleting {WORKSPACE_NAME} removes:</p>
            <ul className={styles.losses}>
              {LOSSES.map((loss) => (
                <li key={loss}>{loss}</li>
              ))}
            </ul>
            {confirming ? (
              <form className={styles.confirm} onSubmit={onConfirm}>
                <label className={styles.label} htmlFor="confirm-workspace">
                  Type {WORKSPACE_NAME} to confirm — capital letters count.
                </label>
                <input
                  id="confirm-workspace"
                  className={styles.input}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  autoComplete="off"
                  ref={(el) => el?.focus()}
                />
                <div className={styles.actions}>
                  <button type="submit" className={styles.danger} disabled={typed !== WORKSPACE_NAME}>
                    Delete forever
                  </button>
                  <button type="button" className={styles.cancel} onClick={cancel}>
                    Keep workspace
                  </button>
                </div>
              </form>
            ) : (
              <button ref={armRef} type="button" className={styles.danger} onClick={() => setConfirming(true)}>
                Delete workspace
              </button>
            )}
          </section>
        </>
      )}
    </section>
  );
}
