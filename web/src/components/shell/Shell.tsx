import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useTheme } from "../../lib/theme.ts";
import { apiBase } from "../../lib/api.ts";
import { CommandPalette } from "../palette/CommandPalette.tsx";
import styles from "./shell.module.css";

/**
 * App shell — the chrome around every product page.
 * `TopBar`: logo, workspace switcher, inline nav (desktop), user menu.
 * `BottomNav`: the same nav as a fixed tab bar at phone width (390px);
 * callers pass `exclude` for routes whose own fixed bottom bars it would cover.
 */

type Item = { to?: string; name: string; action?: () => void };

const TABS: (Item & { icon: string })[] = [
  { to: "/clients", name: "Clients", icon: "M4 5h16M4 12h16M4 19h10" },
  { to: "/connections", name: "Connections", icon: "M5 12h4l3-6v12l3-6h4" },
  { to: "/activity", name: "Activity", icon: "M12 4v8l5 3M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18Z" },
  { to: "/settings/members", name: "Settings", icon: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm8 3-2 1v2l2 1-1 3-3-1h-2l-1 3h-2l-1-3H8l-3 1-1-3 2-1v-2l-2-1 1-3 3 1h2l1-3h2l1 3h2l3-1 1 3Z" },
];

type Me = { user: { login: string }; workspace: { name: string } | null; workspaces: { _id: string; name: string }[] };

/** Signed-in account, or null for a visitor. Refetches on every navigation. */
function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    fetch(`${apiBase()}/api/me`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`GET /api/me → ${r.status}`))))
      .then(setMe)
      .catch(() => setMe(null));
  }, [pathname]);
  return me;
}

/** Shared popover behaviour for the switcher and user menus. */
function Menu({ label, aria, className, items }: { label: ReactNode; aria?: string; className: string; items: Item[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.menuWrap}>
      <button type="button" className={className} aria-label={aria} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((v) => !v)}>
        {label}
      </button>
      {open && (
        <ul className={styles.menu} role="menu">
          {items.map((item) => (
            <li key={item.name}>
              {item.action ? (
                <button type="button" role="menuitem" className={styles.menuItem} onClick={() => { setOpen(false); item.action!(); }}>
                  {item.name}
                </button>
              ) : (
                <NavLink to={item.to!} role="menuitem" className={styles.menuItem} onClick={() => setOpen(false)}>
                  {item.name}
                </NavLink>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function TopBar() {
  const me = useMe();
  const [theme, setTheme] = useTheme();

  const switchWorkspace = async (workspaceId: string) => {
    const r = await fetch(`${apiBase()}/api/session/workspace`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId }),
    });
    // A full reload re-issues the session cookie and refetches workspace-scoped pages.
    if (r.ok) window.location.assign("/clients");
  };

  const signOut = async () => {
    await fetch(`${apiBase()}/api/auth/signout`, { method: "POST", credentials: "include" });
    window.location.assign("/sign-in");
  };

  if (!me?.user) {
    return (
      <header className={styles.topbar}>
        <NavLink to="/" className={styles.logo} aria-label="Mend home">
          <svg className={styles.logoMark} viewBox="0 0 30 30" aria-hidden="true">
            <path d="M3 15h24" stroke="var(--ink-2)" strokeWidth="4" strokeLinecap="round" />
            <path d="M9 9l4 12M15 9l4 12" stroke="var(--thread)" strokeWidth="3" strokeLinecap="round" />
          </svg>
          Mend
        </NavLink>
        <NavLink to="/sign-in" className={styles.signinLink}>Sign in</NavLink>
      </header>
    );
  }

  const switcherLabel = (
    <>
      <span className={styles.switcherDot} aria-hidden="true" />
      <span className={styles.switcherName}>{me?.workspace?.name ?? "Mend"}</span>
      <span className={styles.switcherCaret} aria-hidden="true">▾</span>
    </>
  );
  const userLabel = (
    <>
      <span className={styles.avatar} aria-hidden="true">{(me?.user?.login ?? "m")[0].toUpperCase()}</span>
      <span className={styles.userName}>{me?.user?.login ?? "Account"}</span>
      <span className={styles.switcherCaret} aria-hidden="true">▾</span>
    </>
  );

  return (
    <header className={styles.topbar}>
      <NavLink to="/" className={styles.logo} aria-label="Mend home">
        <svg className={styles.logoMark} viewBox="0 0 30 30" aria-hidden="true">
          <path d="M3 15h24" stroke="var(--ink-2)" strokeWidth="4" strokeLinecap="round" />
          <path d="M9 9l4 12M15 9l4 12" stroke="var(--thread)" strokeWidth="3" strokeLinecap="round" />
        </svg>
        Mend
      </NavLink>
      <Menu
        className={styles.switcher}
        label={switcherLabel}
        items={[
          ...(me?.workspaces ?? []).map((w) => ({ name: w.name, action: () => switchWorkspace(w._id) })),
          ...(me ? [{ to: "/onboarding/workspace", name: "New workspace" }] : [{ to: "/sign-in", name: "Sign in" }]),
        ]}
      />
      <nav className={styles.nav} aria-label="Product">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to!} className={({ isActive }) => (isActive ? styles.navActive : styles.navLink)}>
            {t.name}
          </NavLink>
        ))}
      </nav>
      <CommandPalette />
      <Menu
        aria="Account menu"
        className={styles.user}
        label={userLabel}
        items={[
          { to: "/profile", name: "Profile" },
          { name: theme === "dark" ? "Light theme" : "Dark theme", action: () => setTheme(theme === "dark" ? "light" : "dark") },
          { name: "Sign out", action: signOut },
        ]}
      />
    </header>
  );
}

/** Fixed bottom tab bar — CSS hides it above 900px and on `exclude`d routes. */
export function BottomNav({ exclude }: { exclude: string[] }) {
  const { pathname } = useLocation();
  const me = useMe();
  if (exclude.includes(pathname) || !me?.user) return null;
  return (
    <nav className={styles.bottomnav} aria-label="Product">
      {TABS.map((t) => (
        <NavLink key={t.to} to={t.to!} className={({ isActive }) => `${styles.tab} ${isActive ? styles.tabActive : ""}`}>
          <svg className={styles.tabIcon} viewBox="0 0 24 24" aria-hidden="true">
            <path d={t.icon} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className={styles.tabLabel}>{t.name}</span>
        </NavLink>
      ))}
    </nav>
  );
}
