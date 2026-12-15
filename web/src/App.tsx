import { Route, Routes } from "react-router-dom";
import { useEffect, useState } from "react";
import { apiGet } from "./lib/api.ts";
import { BottomNav, TopBar } from "./components/shell/Shell.tsx";
import { Landing } from "./routes/landing/Landing.tsx";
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
import { Home } from "./routes/demo/Home.tsx";
import { Map } from "./routes/demo/Map.tsx";
import { Report } from "./routes/demo/Report.tsx";
import { Ship } from "./routes/demo/Ship.tsx";
import { StageBreak } from "./routes/demo/StageBreak.tsx";
import { StageQr } from "./routes/demo/StageQr.tsx";
import styles from "./App.module.css";

/** Demo pages — devin ports the raw web/*.html versions into these slots. */
/** #635 — `/` shows Home for signed-in visitors, the public landing otherwise. */
function HomeGate() {
  const [auth, setAuth] = useState<"loading" | "in" | "out">("loading");
  useEffect(() => {
    let alive = true;
    apiGet("/api/me").then(
      () => { if (alive) setAuth("in"); },
      () => { if (alive) setAuth("out"); }
    );
    return () => { alive = false; };
  }, []);
  if (auth === "out") return <Landing />;
  if (auth === "loading") return null;
  return <Home />;
}

const demoRoutes = [
  { path: "/", name: "Home", element: <HomeGate /> },
  { path: "/approve", name: "Approve", element: <Approve /> },
  { path: "/approvals", name: "Approvals", element: <Approvals /> },
  { path: "/break", name: "Break", element: <Break /> },
  { path: "/fixed", name: "Fixed", element: <Fixed /> },
  { path: "/map", name: "Blast radius", element: <Map /> },
  { path: "/report", name: "Client report", element: <Report /> },
  { path: "/ship", name: "Ship the change", element: <Ship /> },
  { path: "/stage/break", name: "Break it live", element: <StageBreak /> },
  { path: "/stage/qr", name: "Judge QR", element: <StageQr /> },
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
  return (
    <div className={styles.app}>
      <a className={styles.skip} href="#main">
        Skip to content
      </a>
      <TopBar />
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
      {/* Demo pages whose own action bar pins to the viewport bottom — the tab bar would cover them. */}
      <BottomNav exclude={["/break", "/map", "/stage/break", "/stage/qr"]} />
    </div>
  );
}
