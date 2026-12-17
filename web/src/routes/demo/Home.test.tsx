import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StageEvent } from "../../lib/useEvents.ts";
import { Home } from "./Home.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
// NumberFlow is a custom element jsdom never upgrades — render the value plainly.
vi.mock("@number-flow/react", () => ({
  default: ({ value, suffix }: { value: number; suffix?: string }) => <span data-testid="number-flow">{value}{suffix}</span>,
}));

/** jsdom has no EventSource — a minimal stub the tests can push frames through. */
let lastSource: FakeEventSource | undefined;
class FakeEventSource extends EventTarget {
  constructor() {
    super();
    lastSource = this;
  }
  emit(stage: string, doc: unknown) {
    const frame: StageEvent = { stage, collection: stage, doc };
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(frame) }));
    this.dispatchEvent(new MessageEvent(stage, { data: JSON.stringify(frame) }));
  }
  close() {}
}
vi.stubGlobal("EventSource", FakeEventSource);

const impact = (workflowId: string) => ({
  _id: `imp-${workflowId}`,
  changeId: "chg-live",
  workflowId,
  client: "Live Ltd",
  platform: "n8n",
  node: "Read invoice",
  fieldPath: "invoice.subscription",
  severity: "high",
  detectedAt: new Date("2026-12-15T00:00:00Z"),
});

describe("Home", () => {
  afterEach(() => vi.useRealTimers());

  it("renders the fixture page with its primary action", () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "See the fix" })).toBeInTheDocument();
  });

  it("shows what Mend checked today as one sentence, plus the live rail and grouped activity", () => {
    const { container } = render(<MemoryRouter><Home /></MemoryRouter>);
    expect(screen.getByText(/Mend checked/)).toBeInTheDocument();
    expect(screen.getByText(/runs? and/)).toBeInTheDocument();
    expect(screen.getByText(/outputs? today/)).toBeInTheDocument();
    expect(screen.getByText("0 wrong")).toBeInTheDocument();
    expect(screen.getByText(/Last checked/)).toBeInTheDocument();
    // The live rail (#810): newest runs on top, held/torn marks. Until the
    // stream opens it says paused, not "watching" — no live-dot pretense (#824).
    expect(screen.queryByText("Mend is watching")).toBeNull();
    expect(screen.getAllByText("Watching paused")).toHaveLength(2); // meta line + rail head
    expect(screen.getAllByText("held").length).toBeGreaterThan(0);
    expect(screen.getAllByText("torn")).toHaveLength(1); // the one bad fixture run
    // #823: every rail run carries its platform mark and name; the torn run
    // gets the ripped-edge treatment.
    expect(container.querySelectorAll("[class*='railPlatform']")).toHaveLength(8);
    expect(container.querySelectorAll("[class*='railRunTorn']")).toHaveLength(1);
    expect(screen.getAllByText("Zapier").length).toBeGreaterThan(0);
    // Activity is grouped by automation: group names lead their run threads.
    expect(screen.getAllByText(/Order pings/).length).toBeGreaterThanOrEqual(2); // rail entries + group head
    // #825: each group's run lines are a RunThread now — one figure per
    // automation in recent, with the mended run called out in the caption.
    expect(screen.getAllByRole("figure")).toHaveLength(5);
    expect(screen.getByText(/3 runs, 1 wrong, mended/)).toBeInTheDocument();
    expect(screen.getByText(/healthy/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View all" })).toBeInTheDocument();
  });

  it("lands a flagged break in the Needs you card", async () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    lastSource!.emit("flagged", impact("wf-bronte-zapier"));
    await waitFor(() => expect(screen.getByRole("heading", { name: /Order pings needs you/ })).toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Order pings" })).toBeInTheDocument();
  });

  it("keeps the rail honest — paused until the stream opens, broken first with a glyph-and-word pill (#824, #939)", async () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    // The fixture page has open breaks: the status pill carries ✗ and a word.
    expect(screen.getByText("✗ broken")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Watching paused" })).toBeInTheDocument();
    // The first SSE frame flips the rail (and the meta line) to live.
    lastSource!.emit("flagged", impact("wf-bronte-zapier"));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Mend is watching" })).toBeInTheDocument());
    expect(screen.queryByText("Watching paused")).toBeNull();
    await waitFor(() => expect(screen.getByRole("heading", { name: /Order pings needs you/ })).toBeInTheDocument());
  });

  it("names the healthy automations with a tick each, not a bare count (#827)", () => {
    const { container } = render(<MemoryRouter><Home /></MemoryRouter>);
    const list = container.querySelector("[class*='okList']") as HTMLElement;
    expect(list).not.toBeNull();
    // 7 of the 8 fixture automations are broken — only Order pings ran fine.
    expect(within(list).getByText("Order pings")).toBeInTheDocument();
    expect(list.querySelectorAll("li")).toHaveLength(1);
  });

  it("names the queue behind the lead card when more than one needs you (#826)", () => {
    const { container } = render(<MemoryRouter><Home /></MemoryRouter>);
    // 7 of the 8 fixture automations are broken: Send invoice leads the card,
    // and the line under it names the next few as links to /workflows.
    const queue = container.querySelector("[class*='queue']") as HTMLElement;
    expect(queue).not.toBeNull();
    expect(queue.textContent).toMatch(/^6 more need you:/);
    const links = within(queue).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Renewal alerts", "New leads to sheet", "Weekly invoice batch"]);
    for (const l of links) expect(l).toHaveAttribute("href", "/workflows");
    expect(queue.textContent).toMatch(/\+3 more$/);
  });

  it("morphs the message and settles the workflow after approve", async () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    lastSource!.emit("proved", { fixId: "fix-1", workflowId: "wf-acme-n8n" });
    lastSource!.emit("approved", { fixId: "fix-1", decision: "approved" });
    await waitFor(() => expect(screen.getByText("Acme Ltd", { selector: ".good" })).toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("heading", { name: "Send invoice" })).toBeInTheDocument(), { timeout: 3000 });
    // Once the morph beat ends the settled workflow's card clears and the next need leads.
    await waitFor(() => expect(screen.getByRole("heading", { name: "Renewal alerts" })).toBeInTheDocument(), { timeout: 3000 });
  });
});

describe("Home on the API (#640)", () => {
  it("counts only the running automations as fine, and says nothing when all run", () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    // 8 fixture workflows, 7 broken → the other SEVEN ran fine, not the total.
    expect(screen.getByText(/The other 7 automations ran fine today\./)).toBeInTheDocument();
  });

  it("rolls the counts with CountUp and staggers the first-load rail rows (#988)", () => {
    const { container } = render(<MemoryRouter><Home /></MemoryRouter>);
    expect(screen.getAllByTestId("number-flow")).toHaveLength(4); // runs, outputs, wrong, healthy
    const rows = container.querySelectorAll("[class*='railList'] > li");
    expect(rows.length).toBe(8);
    for (const row of rows) expect(row.className).toContain("staggerItem");
    expect((rows[2] as HTMLElement).style.animationDelay).toBe("40ms");
    expect(container.querySelector("[class*='newRow']")).toBeNull();
  });

  it("slides a run that lands after first load in as a NewRow (#988)", async () => {
    const at = new Date().toISOString();
    const run = (outputText: string, min: number) => ({ workflow: `Ping ${min}`, client: "Acme Gym", platform: "n8n", at: `2026-12-17T00:0${min}:00Z`, ok: true, outputText });
    const summary = (recent: unknown[]) => ({ runsCheckedToday: 1, outputsCheckedToday: 1, wrongToday: 0, lastCheckedAt: at, recent, healthy: 1, unknown: 0, broken: 0 });
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url === "/api/watch/summary"
        ? new Response(JSON.stringify(summary(calls++ === 0 ? [run("First run", 1)] : [run("Late run arrived", 2), run("First run", 1)])))
        : Promise.reject(new Error("offline"))));
    render(<MemoryRouter><Home /></MemoryRouter>);
    // The first loaded run staggers in — it replaced the fixture rows, it didn't "arrive".
    expect((await screen.findByText("First run")).closest("li")!.className).toContain("staggerItem");
    lastSource!.emit("flagged", impact("wf-bronte-zapier")); // the stream refreshes the summary
    const text = await screen.findByText("Late run arrived");
    expect(text.closest("li")!.className).toContain("newRow");
    expect(text.closest("li")!.className).not.toContain("staggerItem");
  });

  it("renders the final counts with no NumberFlow under reduced motion (#988)", () => {
    window.matchMedia = vi.fn(() => ({ matches: true })) as unknown as typeof window.matchMedia;
    try {
      render(<MemoryRouter><Home /></MemoryRouter>);
      expect(screen.queryByTestId("number-flow")).toBeNull();
      expect(screen.getByText("0 wrong")).toBeInTheDocument();
    } finally {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
  });

  it("shows the watch numbers instead of a fixed tally (#705)", () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    // The 0/0 tally is gone: one sentence says what Mend checked today.
    expect(screen.getByText(/Mend checked/)).toBeInTheDocument();
    expect(screen.queryByText("Mend fixed")).toBeNull();
    expect(screen.queryByText("You fixed")).toBeNull();
  });

  it("shows an open incident's card even after its approve frame settled (#687)", async () => {
    const imp = impact("wf-bronte-zapier");
    vi.mocked(fetch).mockImplementation((url) =>
      String(url) === "/api/impacts"
        ? Promise.resolve(new Response(JSON.stringify([imp]), { status: 200 }))
        : Promise.reject(new Error("offline")));
    render(<MemoryRouter><Home /></MemoryRouter>);
    await screen.findByText("undefined");
    lastSource!.emit("proved", { fixId: "fix-9", workflowId: "wf-bronte-zapier" });
    lastSource!.emit("approved", { fixId: "fix-9", decision: "approved" });
    // The card morphs to the fixed message first…
    await waitFor(() => expect(screen.queryByText("undefined")).toBeNull(), { timeout: 4000 });
    // …then the API still listing the impact wins: the incident is still open
    // on /break, so the broken card comes back once the morph settles.
    await screen.findByText("undefined", {}, { timeout: 4000 });
  });

  it("renders the demo workspace's data and drops the Example data tag", async () => {
    const body: Record<string, unknown> = {
      "/api/workflows": [{ _id: "wf-1", client: "Acme Gym", name: "Send invoice", platform: "n8n" }, { _id: "wf-2", client: "Kite SaaS", name: "MRR to Sheets", platform: "make" }],
      "/api/impacts": [{ _id: "im-1", workflowId: "wf-1" }],
      "/api/approvals": { approvals: [] },
      "/api/watch/summary": { runsCheckedToday: 5, outputsCheckedToday: 5, wrongToday: 0, lastCheckedAt: new Date().toISOString(), recent: [], healthy: 1, unknown: 0, broken: 1 },
      "/api/me": { user: { login: "demo" } },
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(body[url]))));
    const { container } = render(<MemoryRouter><Home /></MemoryRouter>);
    expect(await screen.findByText(/1 healthy/)).toBeInTheDocument(); // collapsed calm line, API numbers
    expect(screen.getByRole("heading", { name: "Send invoice" })).toBeInTheDocument();
    expect(screen.queryByText("Example data")).toBeNull();
    // #824: an empty rail says what will appear, not a blank box.
    expect(screen.getByText("No runs yet.")).toBeInTheDocument();
    expect(screen.getByText(/real output lands here/)).toBeInTheDocument();
    // #827: the one unimpacted automation is named in the calm list.
    await screen.findByText("MRR to Sheets");
    const list = container.querySelector("[class*='okList']") as HTMLElement;
    expect(within(list).getByText("MRR to Sheets")).toBeInTheDocument();
    // #826: exactly one automation needs you — no queue line under the card.
    expect(container.querySelector("[class*='queue']")).toBeNull();
  });

  it("shows no queue line when exactly one needs you (#826)", async () => {
    const body: Record<string, unknown> = {
      "/api/workflows": [{ _id: "wf-1", client: "Acme Gym", name: "Send invoice", platform: "n8n" }],
      "/api/impacts": [{ _id: "im-1", workflowId: "wf-1" }],
      "/api/approvals": { approvals: [] },
      "/api/watch/summary": { runsCheckedToday: 5, outputsCheckedToday: 5, wrongToday: 0, lastCheckedAt: new Date().toISOString(), recent: [], healthy: 0, unknown: 0, broken: 1 },
      "/api/me": { user: { login: "demo" } },
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(body[url]))));
    const { container } = render(<MemoryRouter><Home /></MemoryRouter>);
    await screen.findByRole("heading", { name: "Send invoice" });
    expect(container.querySelector("[class*='queue']")).toBeNull();
  });

  it("enriches the nothing-needs-you line with the last scan and an activity link (#826)", async () => {
    const body: Record<string, unknown> = {
      "/api/workflows": [{ _id: "wf-1", client: "Acme Gym", name: "Send invoice", platform: "n8n" }],
      "/api/impacts": [],
      "/api/approvals": { approvals: [] },
      "/api/watch/summary": { runsCheckedToday: 5, outputsCheckedToday: 5, wrongToday: 0, lastCheckedAt: new Date().toISOString(), recent: [], healthy: 1, unknown: 0, broken: 0 },
      "/api/me": { user: { login: "demo" } },
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(body[url]))));
    render(<MemoryRouter><Home /></MemoryRouter>);
    const line = await screen.findByText(/Nothing needs you/);
    expect(line.textContent).toMatch(/Mend read the last 5 messages/);
    expect(line.textContent).toMatch(/Last checked/);
    expect(screen.getByRole("link", { name: "See all activity" })).toHaveAttribute("href", "/activity");
  });
});
