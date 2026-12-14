import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { Role } from "@core/types";
import styles from "./InviteAccept.module.css";

/* TODO(#149): GET /api/invites/:token is not on main yet (src/product/invites.ts
 * only ships GET/POST /api/invites, DELETE /api/invites/:id, POST /api/invites/accept). */
interface InvitePreview { workspace: string; inviter: string; role?: Role; }

const fallbackFor = (status: number) =>
  status === 401 ? "Sign in first to accept this invite."
    : status === 410 ? "This invite was already used or revoked."
    : "This invite link is invalid or has expired.";

async function errorText(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    if (body?.error?.message) return body.error.message;
  } catch { /* non-JSON body */ }
  return fallbackFor(res.status);
}

export function InviteAccept() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [joinErr, setJoinErr] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let active = true;
    setInvite(null); setLoadErr(null); setJoinErr(null); setNeedsSignIn(false);
    if (!token) { setLoadErr("This invite link is missing a token."); return; }
    fetch(`/api/invites/${encodeURIComponent(token)}`)
      .then(async (res) => (res.ok ? ((await res.json()) as InvitePreview) : Promise.reject(new Error(await errorText(res)))))
      .then((data) => { if (active) setInvite(data); })
      .catch((err: unknown) => {
        if (active) setLoadErr(err instanceof Error && err.message ? err.message : fallbackFor(400));
      });
    return () => { active = false; };
  }, [token]);

  const join = async () => {
    setJoining(true); setJoinErr(null); setNeedsSignIn(false);
    try {
      const res = await fetch("/api/invites/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (res.ok) { navigate("/clients"); return; }
      if (res.status === 401 || res.status === 403) setNeedsSignIn(true);
      setJoinErr(await errorText(res));
    } catch {
      setJoinErr("We couldn't reach Mend right now. Try again.");
    } finally {
      setJoining(false);
    }
  };

  if (loadErr)
    return (
      <section className={styles.box}>
        <p className={styles.eyebrow}>Workspace invite</p>
        <h1 className={styles.title}>Invite unavailable</h1>
        <p className={styles.error} role="alert">{loadErr}</p>
        <Link className={styles.link} to="/sign-in">Go to sign in</Link>
      </section>
    );
  if (!invite) return <section className={styles.box}><p className={styles.body}>Checking your invite…</p></section>;

  return (
    <section className={styles.box}>
      <p className={styles.eyebrow}>Workspace invite</p>
      <h1 className={styles.title}>Join {invite.workspace}</h1>
      <p className={styles.body}>
        {invite.inviter} invited you to join {invite.workspace}{invite.role ? ` as ${invite.role}` : ""}.
      </p>
      {joinErr && <p className={styles.error} role="alert">{joinErr}</p>}
      <button type="button" className={styles.primary} onClick={join} disabled={joining}>
        {joining ? "Joining…" : "Join workspace"}
      </button>
      {needsSignIn && <Link className={styles.link} to="/sign-in">Sign in to continue</Link>}
    </section>
  );
}
