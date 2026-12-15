import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Role } from "@core/types";
import { Button } from "../../components/ui/Button.tsx";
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

/** What each role can do, matching the captions on /settings/members. */
const ROLE_CAPTION: Record<Role, string> = {
  owner: "full access",
  engineer: "can approve and apply fixes",
  viewer: "read only",
};

/** Your account: who you are, your workspace, and where you're signed in. */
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
      <p className={styles.lede}>Your account, your workspace, and where you're signed in.</p>

      <div className={styles.cols}>
        <div className={styles.main}>
          <section className={styles.card} aria-labelledby="h-you">
            <div className={styles.identity}>
              <span className={styles.avatar} aria-hidden="true">
                {(me.user.login[0] ?? "?").toUpperCase()}
              </span>
              <div className={styles.who}>
                <h2 id="h-you" className={styles.name}>
                  {me.user.login}
                  {me.user.demo ? <span className={styles.demo}>demo</span> : null}
                </h2>
                <p className={styles.muted}>
                  {me.role ?? "no role"}
                  {me.workspace ? ` · ${me.workspace.name}` : ""}
                </p>
              </div>
            </div>
          </section>

          <h2 className={styles.section} id="h-sessions">
            Active sessions
          </h2>
          <ul className={styles.list} aria-labelledby="h-sessions">
            {SESSIONS.map((s) => (
              <li className={styles.row} key={s.id}>
                <span>{s.device}</span>
                <span className={styles.muted}>{s.when}</span>
              </li>
            ))}
          </ul>
        </div>

        <aside className={styles.rail} aria-label="Workspace and account">
          <h2 className={styles.railTitle}>Workspace</h2>
          {me.workspace ? (
            <>
              <p className={styles.wsName}>{me.workspace.name}</p>
              <p className={styles.railNote}>
                {me.role
                  ? `You're ${/^[aeiou]/i.test(me.role) ? "an" : "a"} ${me.role} — ${ROLE_CAPTION[me.role]}.`
                  : "You have no role in this workspace."}
              </p>
              <Link className="textlink" to="/settings/members">
                Workspace settings
              </Link>
            </>
          ) : (
            <p className={styles.railNote}>You're not in a workspace yet.</p>
          )}

          <h2 className={styles.railTitle}>Sign out</h2>
          <p className={styles.railNote}>Ends this session on this device. Other sessions stay signed in.</p>
          <Button variant="danger" onClick={() => void signOut()}>
            Sign out
          </Button>
        </aside>
      </div>
    </section>
  );
}
