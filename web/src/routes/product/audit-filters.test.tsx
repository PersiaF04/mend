import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuditFilters, filterEvents, toCsv, type AuditEventLike } from "./audit-filters.tsx";

afterEach(cleanup); // vitest runs globals:false, so RTL's auto-cleanup never registers
afterEach(() => vi.restoreAllMocks());

const ev = (n: number, actor: string, action: string, at: string): AuditEventLike => ({
  _id: `audit-${n}`,
  actor,
  action,
  target: { type: "fix", id: `fix-${n}` },
  detail: { summary: `did thing ${n}` },
  at,
});

const EVENTS = [
  ev(3, "system", "apply", "2026-01-12T14:32:00Z"),
  ev(2, "persia", "approve", "2026-01-12T14:31:00Z"),
  ev(1, "slack:amelia", "sign-in", "2026-01-11T09:02:00Z"),
];

/** Renders like the activity page will: rows back through onFiltered. */
function Harness({ onFiltered = () => {} }: { onFiltered?: (rows: AuditEventLike[]) => void }) {
  const [filtered, setFiltered] = useState<AuditEventLike[]>(EVENTS);
  return (
    <>
      <AuditFilters
        events={EVENTS}
        onFiltered={(rows) => {
          setFiltered(rows);
          onFiltered(rows);
        }}
      />
      <ul>
        {filtered.map((e) => (
          <li key={e._id}>{e._id}</li>
        ))}
      </ul>
    </>
  );
}

const shown = () => screen.queryAllByRole("listitem").map((li) => li.textContent);

describe("the audit filters", () => {
  it("hands back every loaded row when no filter is set", () => {
    const onFiltered = vi.fn();
    render(<Harness onFiltered={onFiltered} />);
    expect(shown()).toEqual(["audit-3", "audit-2", "audit-1"]);
    expect(onFiltered).toHaveBeenLastCalledWith(EVENTS);
    expect(screen.getByText("3 events")).toBeInTheDocument();
  });

  it("narrows by actor substring, case-insensitive, and reports the count", () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText("Actor"), { target: { value: "AMELIA" } });
    expect(shown()).toEqual(["audit-1"]);
    expect(screen.getByText("1 of 3 events")).toBeInTheDocument();
  });

  it("narrows by action", () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText("Action"), { target: { value: "approve" } });
    expect(shown()).toEqual(["audit-2"]);
  });

  it("bounds the range inclusively by local day", () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-01-12" } });
    expect(shown()).toEqual(["audit-3", "audit-2"]);
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-01-12" } });
    expect(shown()).toEqual(["audit-3", "audit-2"]);
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-01-13" } });
    expect(shown()).toEqual([]);
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  });

  it("downloads the filtered rows as a CSV blob", () => {
    const createUrl = vi.fn<(blob: Blob) => string>(() => "blob:mend");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<Harness />);
    fireEvent.change(screen.getByLabelText("Action"), { target: { value: "apply" } });
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));

    expect(createUrl).toHaveBeenCalledTimes(1);
    const blob = createUrl.mock.calls[0][0] as Blob;
    expect(blob.type).toBe("text/csv");
    expect(click).toHaveBeenCalledTimes(1);
  });
});

describe("filterEvents", () => {
  it("accepts Date or ISO-string `at`", () => {
    const rows = [{ ...EVENTS[0], at: new Date("2026-01-12T14:32:00Z") }];
    expect(filterEvents(rows, { actor: "", action: "", from: "2026-01-12", to: "" })).toHaveLength(1);
  });
});

describe("toCsv", () => {
  it("writes a header and one quoted row per event", () => {
    const csv = toCsv(EVENTS.slice(0, 1));
    expect(csv).toBe(
      'id,at,actor,action,target,detail\n"audit-3","2026-01-12T14:32:00.000Z","system","apply","fix:fix-3","{""summary"":""did thing 3""}"',
    );
  });

  it("escapes commas, quotes and newlines inside cells", () => {
    const tricky = { ...EVENTS[0], actor: 'a,"b"\nc' };
    expect(toCsv([tricky])).toContain('"a,""b""\nc"');
  });

  it("emits an empty detail object when detail is missing", () => {
    const bare = { ...EVENTS[0] };
    delete bare.detail;
    expect(toCsv([bare])).toContain('"{}"');
  });
});
