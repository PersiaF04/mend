import { Route, useLocation } from "react-router-dom";
import { BottomNav, RouteScroll, RouteViews, TopBar } from "./components/shell/Shell.tsx";
import { Shortcuts } from "./components/shortcuts/Shortcuts.tsx";
import { LiveToasts } from "./components/LiveToasts.tsx";
import { RouteMeta } from "./lib/meta.tsx";
import { Activity } from "./routes/product/activity.tsx";
import { ClientDetailPage } from "./routes/product/client-detail.tsx";
import { Clients } from "./routes/product/clients.tsx";
import { Connections } from "./routes/product/connections.tsx";
import { ConnectionDetail } from "./routes/product/connections/detail.tsx";
import { InviteAccept } from "./routes/product/InviteAccept.tsx";
import { AddClient } from "./routes/product/onboarding/client.tsx";
import { ConnectPlatform } from "./routes/product/onboarding/connect.tsx";
import { CreateWorkspace } from "./routes/product/onboarding/workspace.tsx";
import { FirstScan } from "./routes/product/onboarding/scan.tsx";
import { DangerZone } from "./routes/product/settings/danger.tsx";
import { NotFound } from "./routes/product/NotFound.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { RoleProvider } from "./components/product/RoleGate.tsx";
import { Profile } from "./routes/product/Profile.tsx";
import { InviteLink } from "./routes/product/settings/invite.tsx";
import { Members } from "./routes/product/settings/members.tsx";
import { Notifications } from "./routes/product/settings/notifications.tsx";
import { ApprovalPolicy } from "./routes/product/settings/policy.tsx";
import { SignIn } from "./routes/product/sign-in.tsx";
import { WorkflowsPage } from "./routes/product/workflows.tsx";
import { Approve } from "./routes/demo/Approve.tsx";
import { Approvals } from "./routes/demo/Approvals.tsx";
import { Break } from "./routes/demo/Break.tsx";
import { Fixed } from "./routes/demo/Fixed.tsx";
import { Root } from "./routes/demo/Root.tsx";
import { Map } from "./routes/demo/Map.tsx";
import { Report } from "./routes/demo/Report.tsx";
import { Ship } from "./routes/demo/Ship.tsx";
import { StageBreak } from "./routes/demo/StageBreak.tsx";
import { StageQr } from "./routes/demo/StageQr.tsx";
import { Stage } from "./routes/demo/Stage.tsx";
import { VendorChangelog } from "./routes/demo/VendorChangelog.tsx";
import { Vendors } from "./routes/demo/Vendors.tsx";
import styles from "./App.module.css";

/** Demo pages — devin ports the raw web/*.html versions into these slots. */
const demoRoutes = [
  { path: "/", name: "Home", element: <Root /> },
  { path: "/approve", name: "Approve", element: <Approve /> },
  { path: "/approvals", name: "Approvals", element: <Approvals /> },
  { path: "/break", name: "Break", element: <Break /> },
  { path: "/fixed", name: "Fixed", element: <Fixed /> },
  { path: "/map", name: "Blast radius", element: <Map /> },
  { path: "/report", name: "Client report", element: <Report /> },
  { path: "/ship", name: "Ship the change", element: <Ship /> },
  { path: "/stage", name: "Stage", element: <Stage /> },
  { path: "/stage/break", name: "Break it live", element: <StageBreak /> },
  { path: "/stage/qr", name: "Judge QR", element: <StageQr /> },
  { path: "/vendor/changelog", name: "Billing API changelog", element: <VendorChangelog /> },
  { path: "/vendors", name: "Vendor changes", element: <Vendors /> },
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
  { path: "/onboarding/connect", name: "Connect a platform", element: <ConnectPlatform /> },
  { path: "/onboarding/scan", name: "First scan", element: <FirstScan /> },
  { path: "/onboarding/workspace", name: "Create workspace", element: <CreateWorkspace /> },
  { path: "/profile", name: "Profile", element: <Profile /> },
  { path: "/settings/danger", name: "Danger zone", element: <DangerZone /> },
  { path: "/settings/invite", name: "Invite link", element: <InviteLink /> },
  { path: "/settings/members", name: "Members", element: <Members /> },
  { path: "/settings/notifications", name: "Notifications", element: <Notifications /> },
  { path: "/settings/policy", name: "Approval policy", element: <ApprovalPolicy /> },
  { path: "/sign-in", name: "Sign in", element: <SignIn /> },
  { path: "/workflows", name: "Workflows", element: <WorkflowsPage /> },
];

export function App() {
  const path = useLocation().pathname;
  const stage = path === "/stage";
  // Judge-facing slides show no app chrome — /stage/qr is a projector surface.
  const noChrome = stage || path === "/stage/qr" || path === "/vendor/changelog";
  return (
    <div className={styles.app}>
      <a className={styles.skip} href="#main">
        Skip to content
      </a>
      <RouteMeta />
      <RouteScroll />
      <Shortcuts />
      <LiveToasts />
      {!noChrome && <TopBar />}
      <main id="main" className={stage ? styles.wrapStage : styles.wrap}>
        <ErrorBoundary>
        {/* One /api/me read for every role gate on the pages below (#259). */}
        <RoleProvider>
        <RouteViews>
          {demoRoutes.map((r) => (
            <Route key={r.path} path={r.path} element={r.element} />
          ))}
          {productRoutes.map((r) => (
            <Route key={r.path} path={r.path} element={r.element} />
          ))}
          <Route path="*" element={<NotFound />} />
        </RouteViews>
        </RoleProvider>
        </ErrorBoundary>
      </main>
      {/* Demo pages whose own action bar pins to the viewport bottom — the tab bar would cover them. */}
      {!stage && <BottomNav exclude={["/break", "/map", "/stage", "/stage/break", "/stage/qr", "/vendor/changelog"]} />}
    </div>
  );
}
