import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { NavLink, Routes, useLocation, useNavigationType, type Location } from "react-router-dom";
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
  { to: "/settings/members", name: "Settings", icon: "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" },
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

type Ind = { x: number; w: number; on: boolean };

/**
 * Position and width of the nav item marked aria-current="page" (#937). The
 * indicator is one element that slides between items via transform; re-measures
 * on route change, resize and after web fonts settle (they shift link widths).
 */
function useNavIndicator(ref: RefObject<HTMLElement | null>, rendered: boolean): Ind {
  const { pathname } = useLocation();
  const [ind, setInd] = useState<Ind>({ x: 0, w: 0, on: false });
  useLayoutEffect(() => {
    const measure = () => {
      const nav = ref.current;
      const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
      if (!nav || !active) {
        setInd((i) => (i.on ? { ...i, on: false } : i));
        return;
      }
      const box = active.getBoundingClientRect();
      setInd({ x: box.left - nav.getBoundingClientRect().left, w: box.width, on: true });
    };
    measure();
    document.fonts?.ready.then(measure).catch(() => {});
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [pathname, rendered, ref]);
  return ind;
}

/** The sliding active-item bar shared by the top nav and the phone tab bar. */
function NavInd({ ind, className }: { ind: Ind; className: string }) {
  return (
    <span
      className={className}
      data-on={ind.on || undefined}
      style={{ width: ind.w, transform: `translateX(${ind.x}px)` }}
      aria-hidden="true"
    />
  );
}

export function TopBar() {
  const me = useMe();
  const [theme, setTheme] = useTheme();
  const navRef = useRef<HTMLElement | null>(null);
  const ind = useNavIndicator(navRef, !!me?.user);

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
      <header className={`${styles.topbar} ${styles.topbarPublic}`}>
        <NavLink to="/" className={styles.logo} aria-label="Mend home">
          <svg className={styles.logoMark} viewBox="0 0 30 30" aria-hidden="true">
            <path d="M3 15h24" stroke="var(--ink-2)" strokeWidth="4" strokeLinecap="round" />
            <path d="M9 9l4 12M15 9l4 12" stroke="var(--thread)" strokeWidth="3" strokeLinecap="round" />
          </svg>
          Mend
        </NavLink>
        <div className={styles.publicActions}>
          <NavLink to="/stage/break" className={styles.demoLink}>Break the demo vendor</NavLink>
          <NavLink to="/sign-in" className={styles.signinLink}>Sign in</NavLink>
        </div>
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
      <nav className={styles.nav} aria-label="Product" ref={navRef}>
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to!} className={({ isActive }) => (isActive ? styles.navActive : styles.navLink)}>
            {t.name}
          </NavLink>
        ))}
        <NavInd ind={ind} className={styles.navInd} />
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

type View = { key: string; location: Location; exiting?: boolean };

/** Same document = same view: a hash jump is same-page, a search change isn't. */
const sameRoute = (a: Location, b: Location) => a.pathname === b.pathname && a.search === b.search;

/**
 * Route transition (#937): wraps the routed outlet. On a route change the
 * outgoing view keeps its mounted DOM (no refetch), fades out over 120ms as an
 * inert overlay and unmounts on animationend; the incoming view rises 8px and
 * fades in over var(--dur-route). Absolute overlay = no layout shift.
 */
export function RouteViews({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [views, setViews] = useState<View[]>([{ key: location.key, location }]);
  const drop = (key: string) => setViews((vs) => vs.filter((v) => v.key !== key));
  const current = views.at(-1);
  if (current && current.location.key !== location.key) {
    // Adjusting state during render keeps the old view's DOM mounted (React docs:
    // "storing information from previous renders"). A same-document navigation
    // (re-click or hash jump) keeps the mounted view and never animates.
    setViews(
      sameRoute(current.location, location)
        ? [{ key: current.key, location }]
        : [{ ...current, exiting: true }, { key: location.key, location }],
    );
  }
  return (
    <div className={styles.routeViews}>
      {views.map((v) => (
        <div
          key={v.key}
          data-view={v.exiting ? "out" : "in"}
          className={v.exiting ? styles.viewOut : styles.viewIn}
          inert={v.exiting || undefined}
          // animationend bubbles — only the view's own fade drops it.
          onAnimationEnd={v.exiting ? (e) => e.target === e.currentTarget && drop(v.key) : undefined}
        >
          <Routes location={v.location}>{children}</Routes>
        </div>
      ))}
    </div>
  );
}

/**
 * Scroll restoration (#937): a new route lands at the top; POP (back/forward)
 * restores the position saved when that location was left. A hash-only jump is
 * left to the browser's own anchor handling.
 */
export function RouteScroll() {
  const location = useLocation();
  const action = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const last = useRef(location);
  useEffect(() => {
    const h = window.history;
    h.scrollRestoration = "manual";
    return () => {
      h.scrollRestoration = "auto";
    };
  }, []);
  useLayoutEffect(() => {
    positions.current.set(last.current.key, window.scrollY);
    const anchor = sameRoute(last.current, location) && location.hash !== "";
    last.current = location;
    if (anchor) return;
    try {
      window.scrollTo(0, action === "POP" ? (positions.current.get(location.key) ?? 0) : 0);
    } catch {
      /* jsdom has no scrolling */
    }
  }, [location, action]);
  return null;
}

/** Fixed bottom tab bar — CSS hides it above 900px and on `exclude`d routes. */
export function BottomNav({ exclude }: { exclude: string[] }) {
  const { pathname } = useLocation();
  const me = useMe();
  const navRef = useRef<HTMLElement | null>(null);
  const ind = useNavIndicator(navRef, !!me?.user && !exclude.includes(pathname));
  if (exclude.includes(pathname) || !me?.user) return null;
  return (
    <nav className={styles.bottomnav} aria-label="Product" ref={navRef}>
      {TABS.map((t) => (
        <NavLink key={t.to} to={t.to!} className={({ isActive }) => `${styles.tab} ${isActive ? styles.tabActive : ""}`}>
          <svg className={styles.tabIcon} viewBox="0 0 24 24" aria-hidden="true">
            <path d={t.icon} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className={styles.tabLabel}>{t.name}</span>
        </NavLink>
      ))}
      <NavInd ind={ind} className={styles.tabInd} />
    </nav>
  );
}
