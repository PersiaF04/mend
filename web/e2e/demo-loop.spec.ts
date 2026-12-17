import { expect, test } from "@playwright/test";
import { createHmac, randomUUID } from "node:crypto";
import { startFakeN8n } from "./fake-n8n.ts";

/**
 * #780 demo-loop regression guard: the whole stage story against a LOCAL server
 * and local mongod — the judge taps /stage/break, a signed run report lands the
 * silent break, the fix proves, an approval publishes the patch to a fake n8n,
 * and /stage reads each step off real SSE + status signals. No production, no
 * previews: the app's /api/* goes through vite's MEND_API_PROXY to :3000.
 */
const APP = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:4173";
const ADMIN = process.env.MEND_VENDOR_ADMIN_TOKEN ?? "e2e-vendor-admin";
const SECRET = process.env.N8N_WEBHOOK_SECRET ?? "e2e-webhook-secret";
const TRIGGER = process.env.MEND_TRIGGER_TOKEN ?? "e2e-trigger-token";
const WF = "e2e-stage-wf";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("the stage loop: tap → bad run → proof → approve → patch published", async ({ browser }) => {
  test.setTimeout(300_000);
  const n8n = await startFakeN8n();
  const ctx = await browser.newContext();
  try {
    // Demo sign-in seeds the world once and drops the session cookie on APP.
    expect((await ctx.request.post(`${APP}/api/auth/demo`)).ok(), "demo sign-in").toBeTruthy();
    // The runbook's reset: register the stage workflow off the fake n8n.
    const reg = await ctx.request.post(`${APP}/api/vendor/admin`, {
      headers: { "x-vendor-admin-token": ADMIN },
      data: { version: "v1", n8nWorkflowId: WF },
    });
    expect(reg.ok(), "vendor reset registers the live workflow").toBeTruthy();
    const regBody = (await reg.json()) as { registered?: string };
    expect(regBody.registered, JSON.stringify(regBody)).toBe(`wf-live-demo-n8n-${WF}`);

    const stage = await ctx.newPage();
    // What the projector's own 15s poll actually receives (diagnosis for #780):
    const statusBodies: string[] = [];
    stage.on("response", (r) => {
      if (r.url().includes("/api/stage/status")) void r.text().then((t) => statusBodies.push(t.slice(0, 300))).catch(() => undefined);
    });
    const phone = await ctx.newPage();
    await stage.goto(`${APP}/stage`);
    await phone.goto(`${APP}/stage/break?token=${ADMIN}`);
    // The projector is the screen the room watches: keep it the foreground tab —
    // Chrome throttles a backgrounded page's 15s status poll to ~1/minute, which
    // would hold "Patch published" back long after n8n's read-back went true.
    await stage.bringToFront();
    const hero = stage.getByRole("heading", { level: 1 });
    await expect(hero).toBeVisible({ timeout: 30_000 });
    // The hub publishes only to already-attached SSE clients — no replay. Wait
    // for the projector's live signal (marker 1 ticks done once the stream
    // opens) before the tap, or the break frame can be lost.
    await expect(stage.getByRole("listitem", { name: /1\. Live — done/ })).toBeVisible({ timeout: 30_000 });

    // The judge taps, with a name — the projector confirms it was her.
    await phone.getByPlaceholder("First name").fill("Ava");
    await phone.getByRole("button", { name: /Change how the billing app names the customer/ }).click();
    // The phone proves the tap's 200 by ticking its first progress lines;
    // the projector keeps the judge's name on step 2's label — stable even as
    // later steps light up (the broke-it line itself scrolls away at step 3).
    await expect(phone.getByRole("heading", { name: "Field renamed." })).toBeVisible({ timeout: 10_000 });
    await expect(stage.getByRole("listitem", { name: /Break confirmed · Ava/ })).toBeVisible({ timeout: 20_000 });
    // The phone's part is done — close it so the projector is the only (and
    // therefore active) tab: Chrome slows a backgrounded page's 15s status
    // poll, which is what the Patch-published marker waits on.
    await phone.close();

    // The workflow's next run posts its report, signed like the Sign node does.
    const body = JSON.stringify({
      execution: { id: `e2e-${Date.now()}`, status: "success" },
      workflow: { id: WF, name: "Renewal alerts" },
      node: "Compose alert",
      items: [{
        input: { object: "renewal", customer: { display_name: "Acme Gym" }, amount: "$1,200.00", due: "2026-12-31" },
        output: { text: "Renewal due: undefined · $1,200.00 · 2026-12-31" },
      }],
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const nonce = `e2e-${randomUUID()}`;
    const sig = `sha256=${createHmac("sha256", SECRET).update(`${ts}.${nonce}.${body}`).digest("hex")}`;
    const posted = await ctx.request.post(`${APP}/api/ingest/n8n`, {
      data: body,
      headers: { "content-type": "application/json", "x-mend-signature": sig, "x-mend-timestamp": ts, "x-mend-nonce": nonce },
    });
    expect(posted.status(), "signed run report accepted").toBe(202);
    const postedBody = (await posted.json()) as { stored?: boolean; unknownWorkflow?: string; silentBreak?: { failureId?: string; changeId?: string } };
    expect(postedBody.stored, JSON.stringify(postedBody)).toBe(true);
    expect(postedBody.silentBreak?.failureId, JSON.stringify(postedBody)).toBeTruthy();
    expect(postedBody.silentBreak?.changeId, JSON.stringify(postedBody)).toBe("chg-mend-demo-vendor-v2");

    // The silent break runs the pipeline on the big screen and parks on approval.
    // (Detected/Testing are transient hero states; "Waiting for Ava" is stable
    // — the hero names the person it's waiting on, per #800.)
    await expect(stage.getByText("What the client just got")).toBeVisible({ timeout: 90_000 });
    await expect(hero).toContainText("Waiting for Ava", { timeout: 90_000 });

    // Approve the parked proof the way the phone card does.
    let proofId = "";
    for (let i = 0; i < 40 && !proofId; i++) {
      const inc = await ctx.request.get(`${APP}/api/incidents/chg-mend-demo-vendor-v2`).then((r) => r.json()).catch(() => null);
      proofId = inc?.state?.proof?._id ?? "";
      if (!proofId) await sleep(1500);
    }
    expect(proofId, "a proof parked for approval").toBeTruthy();
    const approved = await ctx.request.post(`${APP}/api/approvals`, {
      data: { proofId, by: "e2e" },
      headers: { authorization: `Bearer ${TRIGGER}` },
    });
    expect(approved.ok(), "approval accepted").toBeTruthy();

    // The patch must actually land on n8n, then the projector verifies the live nodes.
    for (let i = 0; i < 40 && !n8n.wasPatched(); i++) await sleep(1000);
    expect(n8n.wasPatched(), "patched definition PUT to n8n").toBeTruthy();
    // Patch-published is n8n's own read-back, not the PUT's answer — poll the same
    // status the projector does so a failed read-back names itself in the failure.
    let status: { patchPublished?: boolean | null; error?: string } | null = null;
    for (let i = 0; i < 40 && !status?.patchPublished; i++) {
      // Poll exactly as the projector does — the demo session cookie, no token —
      // so a scoped-out workflow or a route error shows up in the failure text.
      status = await ctx.request
        .get(`${APP}/api/stage/status`)
        .then((r) => (r.ok() ? r.json() : null))
        .catch(() => null);
      if (!status?.patchPublished) await sleep(1500);
    }
    expect(status?.patchPublished, `stage status: ${JSON.stringify(status)} | page polls: ${statusBodies.join(" | ")}`).toBe(true);
    // The hero names only the first undone step: assert each marker's done state.
    // Verified rides the second approvals write over SSE (instant); the patch
    // marker waits on the projector's own 15s status poll, so it needs a cycle.
    await expect(stage.getByRole("listitem", { name: /8\. Verified — done/ })).toBeVisible({ timeout: 30_000 });
    // The page's own poll, run in-page: if this reads true but the marker stays
    // "now", the gap is the page's 15s cadence, not the read-back.
    const inPage = await stage.evaluate(async () => {
      const r = await fetch("/api/stage/status", { credentials: "same-origin" });
      return { status: r.status, body: await r.text() };
    });
    await expect(
      stage.getByRole("listitem", { name: /7\. .+ — done/ }),
      `spec poll: ${JSON.stringify(status)} || in-page: ${JSON.stringify(inPage)} || page polls: ${statusBodies.join(" || ")}`,
    ).toBeVisible({ timeout: 60_000 });
    await expect(hero).toContainText("Verified", { timeout: 30_000 });

    // #799: the paired fix clocks render only when the engine's stageTimings
    // field (#798) is present on the status poll — present → both slots; absent or {} → none.
    const latest = await ctx.request
      .get(`${APP}/api/stage/status`)
      .then((r) => (r.ok() ? r.json() : null))
      .catch(() => null);
    const timings = (latest as { stageTimings?: { first?: unknown; second?: unknown } } | null)?.stageTimings;
    if (timings?.first || timings?.second) {
      await expect(stage.getByText("First fix")).toBeVisible({ timeout: 45_000 });
      await expect(stage.getByText("Second fix")).toBeVisible({ timeout: 45_000 });
    } else {
      await expect(stage.getByText("First fix")).toHaveCount(0);
      await expect(stage.getByText("Second fix")).toHaveCount(0);
    }
  } finally {
    n8n.close();
    await ctx.close();
  }
});
