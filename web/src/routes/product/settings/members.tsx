import { useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import type { Member, Role } from "@core/types";
import { apiPatch, apiPost } from "../../../lib/api.ts";
import { useApi } from "../../../lib/useApi.ts";
import styles from "./members.module.css";

const settingsNav = [
  { to: "/settings/members", label: "Members" },
  { to: "/settings/invite", label: "Invite link" },
  { to: "/settings/danger", label: "Danger zone" },
];

const ROLES: Role[] = ["owner", "engineer", "viewer"];
const APPROVERS: Role[] = ["owner", "engineer"];

/** What each role can do, in plain words under the select. */
const ROLE_CAPTION: Record<Role, string> = {
  owner: "Owner — full access",
  engineer: "Engineer — can approve and apply fixes",
  viewer: "Viewer — read only",
};

// Fixture members shown until GET /api/members answers (or if it's unreachable).
const fixtureMembers: Member[] = [
  {
    _id: "m-persia",
    workspaceId: "ws-northlight",
    userId: "github:persiaf04",
    login: "PersiaF04",
    name: "Persia Lewis",
    role: "owner",
    joinedAt: new Date("2025-11-01T09:00:00Z"),
  },
  {
    _id: "m-june",
    workspaceId: "ws-northlight",
    userId: "github:junepark",
    login: "junepark",
    name: "June Park",
    role: "engineer",
    joinedAt: new Date("2025-12-02T09:00:00Z"),
  },
  {
    _id: "m-tom",
    workspaceId: "ws-northlight",
    userId: "github:tomreyes",
    login: "tomreyes",
    name: "Tom Reyes",
    role: "viewer",
    joinedAt: new Date("2025-12-02T09:00:00Z"),
  },
];

/** Settings → Members: who is in the workspace, who can approve fixes, and the invite link. */
export function Members() {
  const { data, state } = useApi<Member[]>("/api/members", fixtureMembers);
  const [members, setMembers] = useState<Member[] | null>(null);
  const list = members ?? data;
  // Owners first, then engineers — most privileged at the top of the rail.
  const approvers = list
    .filter((m) => APPROVERS.includes(m.role))
    .sort((a, b) => APPROVERS.indexOf(a.role) - APPROVERS.indexOf(b.role));
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [inviteErr, setInviteErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const copyReset = useRef<ReturnType<typeof setTimeout>>(null);

  useEffect(() => () => clearTimeout(copyReset.current ?? undefined), []);

  const changeRole = (id: string, role: Role) => {
    setMembers((prev) => (prev ?? list).map((m) => (m._id === id ? { ...m, role } : m)));
    if (state === "live") void apiPatch(`/api/members/${id}`, { role }).catch(() => undefined);
  };

  async function createInvite() {
    setCreating(true);
    setInviteErr(null);
    try {
      const r = await apiPost<{ token: string; path: string }>("/api/invites", {});
      setInviteUrl(`${window.location.origin}/invite/${encodeURIComponent(r.token)}`);
    } catch {
      setInviteErr("Couldn't create a link — the invite page can mint one instead.");
    } finally {
      setCreating(false);
    }
  }

  async function copyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    if (copyReset.current) clearTimeout(copyReset.current);
    copyReset.current = setTimeout(() => setCopyState("idle"), 2000);
  }

  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Members</h1>
      <p className={styles.lede}>Who is in this workspace and who can approve fixes.</p>
      {state !== "live" ? <p className={styles.note}>Example data — your members appear here once the API is reachable.</p> : null}

      <nav className={styles.subnav} aria-label="Settings">
        {settingsNav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) => (isActive ? styles.subnavActive : styles.subnavLink)}
          >
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className={styles.cols}>
        <ul className={styles.list}>
          {list.map((member) => (
            <li key={member._id} className={styles.row}>
              <div className={styles.who}>
                <div>
                  <p className={styles.name}>{member.name ?? member.login}</p>
                  <p className={styles.login}>{member.login}</p>
                </div>
                <select
                  className={styles.select}
                  aria-label={`Role for ${member.name ?? member.login}`}
                  value={member.role}
                  disabled={member.role === "owner"}
                  onChange={(e) => changeRole(member._id, e.target.value as Role)}
                >
                  {ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>
              <p className={styles.caption}>
                {ROLE_CAPTION[member.role]}
                {member.role === "owner" ? <span className={styles.lock}>The owner can't be changed</span> : null}
              </p>
            </li>
          ))}
        </ul>

        <aside className={styles.rail} aria-label="Approvals and invites">
          <h2 className={styles.railTitle}>Who can approve fixes</h2>
          <ul className={styles.approvers}>
            {approvers.map((m) => (
              <li key={m._id} className={styles.approver}>
                <strong>{m.name ?? m.login}</strong>
                <span className={styles.railRole}>{m.role}</span>
              </li>
            ))}
          </ul>
          <p className={styles.railNote}>Owners and engineers can approve and apply fixes.</p>

          <h2 className={styles.railTitle}>Invite link</h2>
          {inviteUrl ? (
            <>
              <div className={styles.inviteRow}>
                <input
                  className={styles.inviteField}
                  type="text"
                  readOnly
                  value={inviteUrl}
                  aria-label="Invite link"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <button
                  type="button"
                  className={copyState === "copied" ? `${styles.copy} ${styles.copied}` : styles.copy}
                  onClick={() => void copyInvite()}
                >
                  {copyState === "copied" ? "Copied" : "Copy"}
                </button>
              </div>
              <p className={styles.status} aria-live="polite">
                {copyState === "copied" ? "Invite link copied." : copyState === "failed" ? "Couldn't copy — select the link and copy it by hand." : ""}
              </p>
            </>
          ) : (
            <button type="button" className={styles.mint} disabled={creating} onClick={() => void createInvite()}>
              {creating ? "Creating…" : "Create invite link"}
            </button>
          )}
          {inviteErr ? (
            <p className={styles.inviteError} role="alert">
              {inviteErr} <Link to="/settings/invite">Open the invite page</Link>.
            </p>
          ) : (
            <p className={styles.railNote}>Anyone with the link joins as an engineer. It expires in 7 days.</p>
          )}
        </aside>
      </div>
    </section>
  );
}
