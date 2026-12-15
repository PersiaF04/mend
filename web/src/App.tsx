import { NavLink, Route, Routes } from "react-router-dom";
import { Placeholder } from "./components/Placeholder.tsx";
import { Activity } from "./routes/product/activity.tsx";
import { ClientDetailPage } from "./routes/product/client-detail.tsx";
import { Clients } from "./routes/product/clients.tsx";
import { Connections } from "./routes/product/connections.tsx";
import { ConnectionDetail } from "./routes/product/connections/detail.tsx";
import { InviteAccept } from "./routes/product/InviteAccept.tsx";
import { AddClient } from "./routes/product/onboarding/client.tsx";
import { CreateWorkspace } from "./routes/product/onboarding/workspace.tsx";
import { FirstScan } from "./routes/product/onboarding/scan.tsx";
import { DangerZone } from "./routes/product/settings/danger.tsx";
import { NotFound } from "./routes/product/NotFound.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { Profile } from "./routes/product/Profile.tsx";
import { InviteLink } from "./routes/product/settings/invite.tsx";
import { Notifications } from "./routes/product/settings/notifications.tsx";
import { ApprovalPolicy } from "./routes/product/settings/policy.tsx";
import { SignIn } from "./routes/product/sign-in.tsx";
import { Workflows } from "./routes/product/workflows.tsx";
import { Approve } from "./routes/demo/Approve.tsx";
import { Approvals } from "./routes/demo/Approvals.tsx";
import { Break } from "./routes/demo/Break.tsx";
import { Fixed } from "./routes/demo/Fixed.tsx";
import { Home } from "./routes/demo/Home.tsx";
import { Map } from "./routes/demo/Map.tsx";
import { Report } from "./routes/demo/Report.tsx";
import { Ship } from "./routes/demo/Ship.tsx";
import styles from "./App.module.css";

/** Demo pages — devin ports the raw web/*.html versions into these slots. */
const demoRoutes = [
  { path: "/", name: "Home", element: <Home /> },
  { path: "/approve", name: "Approve", element: <Approve /> },
  { path: "/approvals", name: "Approvals", element: <Approvals /> },
  { path: "/break", name: "Break", element: <Break /> },
  { path: "/fixed", name: "Fixed", element: <Fixed /> },
  { path: "/map", name: "Blast radius", element: <Map /> },
  { path: "/report", name: "Client report", element: <Report /> },
  { path: "/ship", name: "Ship the change", element: <Ship /> },
];

/**
 * Product pages — each session swaps its Placeholder for the real component
 * (one import + one line here; keep the table sorted by path).
 */
const productRoutes = [
  { path: "/activity", name: "Activity", element: <Activity /> },
  { path: "/clients", name: "Clients", element: <Clients /> },
  { path: "/clients/:id", name: "Client", element: <ClientDetailPage /> },
  { path: "/connections", name: "Connections", element: <Connections /> },
  { path: "/connections/:id", name: "Connection detail", element: <ConnectionDetail /> },
  { path: "/invite/:token", name: "Join workspace", element: <InviteAccept /> },
  { path: "/onboarding/client", name: "Add a client", element: <AddClient /> },
  { path: "/onboarding/connect", name: "Connect a platform", element: <Placeholder name="Connect a platform" /> },
  { path: "/onboarding/scan", name: "First scan", element: <FirstScan /> },
  { path: "/onboarding/workspace", name: "Create workspace", element: <CreateWorkspace /> },
  { path: "/profile", name: "Profile", element: <Profile /> },
  { path: "/settings/danger", name: "Danger zone", element: <DangerZone /> },
  { path: "/settings/invite", name: "Invite link", element: <InviteLink /> },
  { path: "/settings/members", name: "Members", element: <Placeholder name="Members" /> },
  { path: "/settings/notifications", name: "Notifications", element: <Notifications /> },
  { path: "/settings/policy", name: "Approval policy", element: <ApprovalPolicy /> },
  { path: "/sign-in", name: "Sign in", element: <SignIn /> },
  { path: "/workflows", name: "Workflows", element: <Workflows /> },
];

const navRoutes = productRoutes.filter((r) => ["/clients", "/connections", "/activity", "/settings/members"].includes(r.path));

export function App() {
  return (
    <div className={styles.app}>
      <a className={styles.skip} href="#main">
        Skip to content
      </a>
      <header className={styles.bar}>
        <NavLink to="/" className={styles.logo} aria-label="Mend home">
          <svg viewBox="0 0 30 30" aria-hidden="true" className={styles.logoMark}>
            <path d="M3 15h24" stroke="oklch(85% 0.03 255)" strokeWidth="4" strokeLinecap="round" />
            <path d="M9 9l4 12M15 9l4 12" stroke="oklch(85% 0.15 82)" strokeWidth="3" strokeLinecap="round" />
          </svg>
          Mend
        </NavLink>
        <nav className={styles.nav} aria-label="Product">
          {navRoutes.map((r) => (
            <NavLink key={r.path} to={r.path} className={({ isActive }) => (isActive ? styles.navActive : styles.navLink)}>
              {r.name}
            </NavLink>
          ))}
        </nav>
      </header>
      <main id="main" className={styles.wrap}>
        <ErrorBoundary>
        <Routes>
          {demoRoutes.map((r) => (
            <Route key={r.path} path={r.path} element={r.element} />
          ))}
          {productRoutes.map((r) => (
            <Route key={r.path} path={r.path} element={r.element} />
          ))}
          <Route path="*" element={<NotFound />} />
        </Routes>
        </ErrorBoundary>
      </main>
    </div>
  );
}
