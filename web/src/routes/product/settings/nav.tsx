import { NavLink } from "react-router-dom";
import styles from "./nav.module.css";

/** Settings sub-nav — one NavLink per settings page, same pattern as the app bar. */
const links = [
  { to: "/settings/members", name: "Members" },
  { to: "/settings/invite", name: "Invite link" },
  { to: "/settings/notifications", name: "Notifications" },
  { to: "/settings/policy", name: "Approvals" },
  { to: "/settings/danger", name: "Danger zone" },
];

export function SettingsNav() {
  return (
    <nav className={styles.nav} aria-label="Settings">
      {links.map((l) => (
        <NavLink key={l.to} to={l.to} className={({ isActive }) => (isActive ? styles.active : styles.link)}>
          {l.name}
        </NavLink>
      ))}
    </nav>
  );
}
