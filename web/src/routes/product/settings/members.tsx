import { useState } from "react";
import { NavLink } from "react-router-dom";
import type { Member, Role } from "@core/types";
import styles from "./members.module.css";

const settingsNav = [
  { to: "/settings/members", label: "Members" },
  { to: "/settings/invite", label: "Invite link" },
  { to: "/settings/danger", label: "Danger zone" },
];

const ROLES: Role[] = ["owner", "engineer", "viewer"];

/** What each role can do, in plain words under the select. */
const ROLE_CAPTION: Record<Role, string> = {
  owner: "Owner — full access",
  engineer: "Engineer — can approve and apply fixes",
  viewer: "Viewer — read only",
};

// TODO: replace with GET /api/members once the lane P route is wired up.
const initialMembers: Member[] = [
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
    joinedAt: new Date("2025-11-12T09:00:00Z"),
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

/** Settings → Members: who is in the workspace and what each role can do. */
export function Members() {
  const [members, setMembers] = useState(initialMembers);

  const changeRole = (id: string, role: Role) => {
    // TODO: wire PATCH /api/members/:id — local state only until then.
    setMembers((list) => list.map((m) => (m._id === id ? { ...m, role } : m)));
  };

  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Members</h1>
      <p className={styles.lede}>Who is in this workspace and who can approve fixes.</p>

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

      <ul className={styles.list}>
        {members.map((member) => (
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
            <p className={styles.caption}>{ROLE_CAPTION[member.role]}</p>
            {member.role === "owner" && <p className={styles.lock}>{"The owner can't be changed"}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
