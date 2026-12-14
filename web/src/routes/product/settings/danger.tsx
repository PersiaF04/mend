import { useState, type FormEvent } from "react";
import { NavLink } from "react-router-dom";
import styles from "./danger.module.css";

/** Fixture workspace name until the workspace API is wired. */
const WORKSPACE_NAME = "Demo agency";

const tabs = [
  { to: "/settings/members", name: "Members" },
  { to: "/settings/invite", name: "Invite link" },
  { to: "/settings/danger", name: "Danger zone" },
];

/** Settings → Danger zone: an export hint, then a typed-confirmation delete. */
export function DangerZone() {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleted, setDeleted] = useState(false);

  const onConfirm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // TODO: wire DELETE /api/workspace
    setDeleted(true);
  };

  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Danger zone</h1>
      <nav className={styles.tabs} aria-label="Settings">
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} className={({ isActive }) => (isActive ? styles.tabActive : styles.tab)}>
            {t.name}
          </NavLink>
        ))}
      </nav>
      {deleted ? (
        <section className={styles.done} aria-live="polite">
          <h2 className={styles.cardTitle}>Workspace deleted</h2>
          <p className={styles.copy}>{WORKSPACE_NAME} and everything in it is gone.</p>
        </section>
      ) : (
        <>
          <a className={styles.exportLink} href="#">
            Export your data first
          </a>
          <section className={styles.card}>
            <h2 className={styles.cardTitle}>Delete this workspace</h2>
            <p className={styles.copy}>
              This removes every client, connection and recorded run. It can&apos;t be undone.
            </p>
            {confirming ? (
              <form className={styles.confirm} onSubmit={onConfirm}>
                <label className={styles.label} htmlFor="confirm-workspace">
                  Type {WORKSPACE_NAME} to confirm
                </label>
                <input
                  id="confirm-workspace"
                  className={styles.input}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  autoComplete="off"
                />
                <button type="submit" className={styles.danger} disabled={typed !== WORKSPACE_NAME}>
                  Delete forever
                </button>
              </form>
            ) : (
              <button type="button" className={styles.danger} onClick={() => setConfirming(true)}>
                Delete workspace
              </button>
            )}
          </section>
        </>
      )}
    </section>
  );
}
