import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Activity, EVENTS, PAGE_SIZE } from "./activity.tsx";

afterEach(cleanup); // vitest runs globals:false, so RTL's auto-cleanup never registers

// the fix-chain rail is a second list — scope row counting to the timeline
const rows = () => within(screen.getByRole("list", { name: "Activity timeline" })).getAllByRole("listitem");
const loadMore = () => fireEvent.click(screen.getByRole("button", { name: "Load more" }));

describe("the activity log", () => {
  it("shows the heading and the first page of events, newest first", () => {
    render(<Activity />);
    expect(screen.getByRole("heading", { name: "Activity" })).toBeInTheDocument();

    expect(rows()).toHaveLength(PAGE_SIZE);
    // newest first: row 0 is the latest fixture event, times descend after it
    expect(rows()[0]).toHaveTextContent("Mend applied the invoice fix on n8n, Make and Zapier · 14:32");
    expect(rows()[1]).toHaveTextContent("Persia approved the invoice fix · 14:31");
  });

  it("appends the next page on Load more", () => {
    render(<Activity />);
    loadMore();
    expect(rows()).toHaveLength(PAGE_SIZE * 2);
  });

  it("hides Load more and says so once every event is shown", () => {
    render(<Activity />);
    while (screen.queryByRole("button", { name: "Load more" })) loadMore();

    expect(rows()).toHaveLength(EVENTS.length);
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
    expect(screen.getByText("That's everything")).toBeInTheDocument();
    // still newest first at the tail
    expect(rows()[EVENTS.length - 1]).toHaveTextContent("Persia signed in · 9:02");
  });

  it("keys each fix chain by its mono id with a glyph + status word (#942)", () => {
    render(<Activity />);
    const rail = screen.getByRole("complementary", { name: "Fix chains" });
    expect(within(rail).getByText("fix-invoice")).toBeInTheDocument();
    // glyph is aria-hidden inside the status span — read the pair off data-step
    const states = [...within(rail).getByRole("list").querySelectorAll("span[data-step]")].map((s) => s.textContent);
    expect(states).toEqual(["✓ applied", "↺ opened", "✗ rejected"]);
  });

  it("staggers each page of rows in as it lands, never replaying shown ones (#988)", () => {
    render(<Activity />);
    expect(rows().map((r) => r.style.animationDelay)).toEqual(["0ms", "20ms", "40ms", "60ms", "80ms", "100ms", "120ms", "140ms"]);
    for (const r of rows()) expect(r.className).toContain("staggerItem");
    loadMore();
    // The second page restarts at 0ms, so it rises as its own group.
    expect(rows()[PAGE_SIZE].style.animationDelay).toBe("0ms");
    expect(rows()[PAGE_SIZE + 1].style.animationDelay).toBe("20ms");
  });

  it("holds the next page's space with Skeleton rows while it loads (#988)", async () => {
    const page = { events: EVENTS.slice(0, 3).map((e) => ({ ...e, at: e.at.toISOString() })), nextCursor: "c1" };
    vi.stubGlobal("fetch", vi.fn((url: string) =>
      url === "/api/audit" ? Promise.resolve(new Response(JSON.stringify(page))) : new Promise<Response>(() => {})));
    try {
      const { container } = render(<Activity />);
      await waitFor(() => expect(rows()).toHaveLength(3)); // the live first page has landed
      loadMore();
      expect(await screen.findByRole("button", { name: "Loading more…" })).toBeDisabled();
      const list = screen.getByRole("list", { name: "Activity timeline" });
      expect(list.querySelectorAll("[class*='skeleton']")).toHaveLength(3);
      expect(rows()).toHaveLength(3); // skeletons are presentation, not rows
      expect(container.querySelector("[aria-busy='true']")).toBe(list);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
