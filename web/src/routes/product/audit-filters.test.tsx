import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuditFilters, buildAuditUrl, fetchAuditPage, filterAuditEvents, toCsv, type AuditRow } from "./audit-filters.tsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE: AuditRow[] = [
  { _id: "ev-1", actor: "persia", action: "approve", target: { type: "fix", id: "fix-1" }, at: "2026-12-14T14:31:00.000Z", detail: { note: 'ok, "ship"' } },
  { _id: "ev-2", actor: "slack:U1", action: "apply", target: { type: "fix", id: "fix-1" }, at: "2026-12-14T14:32:00.000Z" },
];

describe("audit filters and CSV export", () => {
  it("builds /api/audit URLs and fetches pages with credentials", async () => {
    expect(buildAuditUrl({ action: "approve", cursor: "c1", limit: 20 })).toBe("/api/audit?action=approve&cursor=c1&limit=20");
    expect(buildAuditUrl()).toBe("/api/audit");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ events: SAMPLE, nextCursor: "next-1" }), { status: 200 }),
    );
    const page = await fetchAuditPage({ action: "approve", cursor: "c1" });
    expect(fetchMock).toHaveBeenCalledWith("/api/audit?action=approve&cursor=c1", { credentials: "include", signal: undefined });
    expect(page).toEqual({ events: SAMPLE, nextCursor: "next-1" });
  });

  it("filters events by action and person", () => {
    expect(filterAuditEvents(SAMPLE, { action: "approve" }).map((e) => e._id)).toEqual(["ev-1"]);
    expect(filterAuditEvents(SAMPLE, { actor: "SLACK" }).map((e) => e._id)).toEqual(["ev-2"]);
  });

  it("serializes RFC 4180 CSV with escaped quotes and commas", () => {
    expect(toCsv(SAMPLE).split("\r\n")).toEqual([
      "at,actor,action,target_type,target_id,detail",
      '2026-12-14T14:31:00.000Z,persia,approve,fix,fix-1,"{""note"":""ok, \\""ship\\""""}"',
      "2026-12-14T14:32:00.000Z,slack:U1,apply,fix,fix-1,",
    ]);
  });

  it("updates filters, clears them, and exports CSV", () => {
    const onActionChange = vi.fn();
    const onActorChange = vi.fn();
    const onExport = vi.fn();
    render(<AuditFilters action="approve" actor="persia" onActionChange={onActionChange} onActorChange={onActorChange} events={SAMPLE} onExport={onExport} />);
    fireEvent.change(screen.getByLabelText("Action"), { target: { value: "apply" } });
    fireEvent.change(screen.getByLabelText("Person"), { target: { value: "mend" } });
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onActionChange).toHaveBeenNthCalledWith(1, "apply");
    expect(onActorChange).toHaveBeenNthCalledWith(1, "mend");
    expect(onExport).toHaveBeenCalledWith(toCsv(SAMPLE));
    expect(onActionChange).toHaveBeenLastCalledWith("");
    expect(onActorChange).toHaveBeenLastCalledWith("");
  });

  it("disables Export CSV when there are no events", () => {
    render(<AuditFilters action="" actor="" onActionChange={vi.fn()} onActorChange={vi.fn()} events={[]} />);
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  });
});
