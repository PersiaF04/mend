import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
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
});
