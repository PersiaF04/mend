import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Role } from "@core/types";
import styles from "./Profile.module.css";

/** What GET /api/me returns (src/auth/routes.ts). */
interface Me {
  user: { id: string; login: string; demo: boolean };
  workspace: { name: string } | null;
  role: Role | null;
}

/* TODO(#149): there is no sessions-list endpoint — the session is a stateless
 * signed cookie (src/auth/session.ts), so the API cannot enumerate devices.
 * Swap this fixture for the real endpoint when lane P ships one. */
const SESSIONS = [
  { id: "this", device: "This device", when: "Signed in now" },
  { id: "other", device: "iPhone · Safari", when: "2 hours ago" },
];

export function Profile() {
  const navigate = useNavigate();
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`GET /api/me → ${r.status}`))))
      .then(setMe)
      .catch(() => setFailed(true));
  }, []);

  const signOut = async () => {
    await fetch("/api/auth/signout", { method: "POST" });
    navigate("/sign-in");
  };

  if (failed)
    return (
      <section className={styles.page}>
        <h1 className={styles.title}>Profile</h1>
        <p className={styles.muted}>
          We couldn't load your profile. <Link to="/sign-in">Sign in again</Link>.
        </p>
      </section>
    );
  if (!me) return <p className={styles.muted}>Loading…</p>;

  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Profile</h1>
      <div className={styles.card}>
        <p className={styles.name}>{me.user.login}</p>
        <p className={styles.muted}>
          {me.role ?? "no role"}
          {me.workspace ? ` · ${me.workspace.name}` : ""}
          {me.user.demo ? " · demo" : ""}
        </p>
      </div>
      <h2 className={styles.section}>Active sessions</h2>
      <ul className={styles.list}>
        {SESSIONS.map((s) => (
          <li className={styles.row} key={s.id}>
            <span>{s.device}</span>
            <span className={styles.muted}>{s.when}</span>
          </li>
        ))}
      </ul>
      <button className={styles.signout} type="button" onClick={signOut}>
        Sign out
      </button>
    </section>
  );
}
