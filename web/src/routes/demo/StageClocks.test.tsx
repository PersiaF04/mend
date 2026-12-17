import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StageClocks, fmtMs, serverNowMs, slotMs, type StageTimings } from "./StageClocks.tsx";

const base: StageTimings = {
  first: { incidentId: "i1", detectedAt: "2026-12-15T12:00:00Z", verifiedAt: "2026-12-15T12:00:47Z" },
  second: { incidentId: "i2", detectedAt: "2026-12-15T12:01:00Z", verifiedAt: "2026-12-15T12:01:04Z", fromMemory: true, fixId: "fix-42", method: "rankFusion", queryMs: 83 },
};

describe("StageClocks", () => {
  it("renders nothing until the stageTimings field exists", () => {
    const { container, rerender } = render(<StageClocks timings={undefined} checkedAt={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<StageClocks timings={null} checkedAt={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows server-measured times, never a stopwatch: verifiedAt − detectedAt", () => {
    render(<StageClocks timings={base} checkedAt="2026-12-15T12:01:10Z" />);
    expect(screen.getByText("First fix")).toBeInTheDocument();
    expect(screen.getByText("0:47")).toBeInTheDocument();
    expect(screen.getByText("0:04")).toBeInTheDocument();
    expect(screen.getByText(/with approval/)).toBeInTheDocument();
    expect(screen.getByText(/from memory/)).toBeInTheDocument();
  });

  it("keeps unmeasured slots at —:— and omits the query line until a second fix", () => {
    render(<StageClocks timings={{ first: base.first }} checkedAt={null} />);
    expect(screen.getByText("0:47")).toBeInTheDocument();
    expect(screen.getByText("—:—")).toBeInTheDocument();
    expect(screen.queryByText(/vector \+ text/)).not.toBeInTheDocument();
  });

  it("appends the measured query ms when present", () => {
    render(<StageClocks timings={base} checkedAt={null} />);
    expect(screen.getByText(/fix #fix-42 · 83 ms/)).toBeInTheDocument();
  });

  it("omits the query ms when the engine didn't measure it", () => {
    render(<StageClocks timings={{ ...base, second: { ...base.second!, queryMs: undefined } }} checkedAt={null} />);
    expect(screen.getByText(/fix #fix-42$/)).toBeInTheDocument();
    expect(screen.queryByText(/ ms$/)).not.toBeInTheDocument();
  });

  it("freezes on the second verifiedAt and ignores later readings", () => {
    const { rerender } = render(<StageClocks timings={base} checkedAt={null} />);
    const later: StageTimings = { ...base, second: { ...base.second!, verifiedAt: "2026-12-15T12:09:00Z" } };
    rerender(<StageClocks timings={later} checkedAt={null} />);
    expect(screen.getByText("0:04")).toBeInTheDocument();
    expect(screen.queryByText("8:00")).not.toBeInTheDocument();
  });
});

describe("clock maths", () => {
  const det = "2026-12-15T12:00:00Z";
  const t0 = Date.parse(det);

  it("counts an open fix against the server clock, not the browser's", () => {
    // Browser clock runs 90 s ahead of the server; checkedAt arrived at local 1_000_000.
    const anchor = { at: t0 + 30_000, got: 1_000_000 };
    const now = serverNowMs(anchor, 1_000_000 + 5_000);
    expect(now).toBe(t0 + 35_000);
    expect(fmtMs(slotMs({ detectedAt: det }, now)!)).toBe("0:35");
  });

  it("falls back to local time only when no server stamp has arrived", () => {
    expect(serverNowMs(null, 42)).toBe(42);
  });

  it("freezes on verifiedAt however far the server clock moves", () => {
    const e = { detectedAt: det, verifiedAt: "2026-12-15T12:01:12Z" };
    expect(slotMs(e, t0 + 10_000)).toBe(72_000);
    expect(slotMs(e, t0 + 3_600_000)).toBe(72_000);
    expect(fmtMs(72_000)).toBe("1:12");
  });

  it("never invents a value: missing or unparseable stamps stay null, skew never goes negative", () => {
    expect(slotMs(undefined, t0)).toBeNull();
    expect(slotMs({ detectedAt: "nope" }, t0)).toBeNull();
    expect(slotMs({ detectedAt: det }, t0 - 5_000)).toBe(0);
  });

  it("renders nothing for an empty {} (no approved stage run yet)", () => {
    const { container } = render(<StageClocks timings={{}} checkedAt="2026-12-15T12:00:00Z" />);
    expect(container).toBeEmptyDOMElement();
  });
});
