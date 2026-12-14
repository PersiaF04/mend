import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import styles from "./InviteAccept.module.css";

type State = { kind: "loading" } | { kind: "ready"; workspace: string; inviter: string } | { kind: "invalid" } | { kind: "failed" };

/** What GET /api/invites/:token returns: the workspace and who sent the invite. */
interface Peek {
  workspace: { name: string };
  inviter: { login: string };
}

const isPeek = (x: unknown): x is Peek => {
  const p = x as Peek;
  return typeof p?.workspace?.name === "string" && typeof p?.inviter?.login === "string";
};

/** /invite/:token — shows who invited you, then joins the workspace in one tap (#256). */
export function InviteAccept() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const res = await fetch(`/api/invites/${encodeURIComponent(token)}`);
      const body: unknown = await res.json().catch(() => null);
      setState(res.ok && isPeek(body) ? { kind: "ready", workspace: body.workspace.name, inviter: body.inviter.login } : { kind: "invalid" });
    } catch {
      setState({ kind: "failed" });
    }
  }, [token]);
  useEffect(() => void load(), [load]);

  async function join() {
    setJoining(true);
    setJoinError("");
    try {
      const res = await fetch("/api/invites/accept", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
      if (res.ok) return navigate("/clients");
      if (res.status === 400 || res.status === 410) return setState({ kind: "invalid" });
      setJoinError(res.status === 403 ? "Sign in with GitHub, then open this link again." : "Couldn't join just now — try again.");
    } catch {
      setJoinError("Couldn't join just now — try again.");
    } finally {
      setJoining(false);
    }
  }

  return (
    <section className={styles.box}>
      {state.kind === "loading" && <p className={styles.lede}>Checking your invite…</p>}
      {(state.kind === "invalid" || state.kind === "failed") && (
        <>
          <h1 className={styles.title}>{state.kind === "invalid" ? "This link doesn't work" : "Can't reach Mend"}</h1>
          <p className={styles.lede}>
            {state.kind === "invalid"
              ? "The invite is invalid, expired or already used. Ask the workspace owner for a fresh link."
              : "Check your connection and try again."}
          </p>
          {state.kind === "failed" && (
            <button className={styles.primary} onClick={() => void load()}>
              Try again
            </button>
          )}
        </>
      )}
      {state.kind === "ready" && (
        <>
          <h1 className={styles.title}>Join {state.workspace}</h1>
          <p className={styles.lede}>
            <strong>{state.inviter}</strong> invited you to work on Mend together.
          </p>
          <button className={styles.primary} onClick={() => void join()} disabled={joining}>
            {joining ? "Joining…" : "Join workspace"}
          </button>
          {joinError && (
            <p className={styles.error} role="alert">
              {joinError}
            </p>
          )}
        </>
      )}
    </section>
  );
}
