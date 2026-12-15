import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Sparkline } from "./Sparkline.tsx";

const day = (i: number, over: Partial<{ failed: number; uptime7d: number }> = {}) =>
  ({ day: `2026-03-${String(i).padStart(2, "0")}`, runs: 10, failed: 0, uptime: 1, uptime7d: 0.9, ...over });
const series = Array.from({ length: 30 }, (_, i) => day(i + 1));

describe("Sparkline", () => {
  it("draws the 30-day line and dots on failed days", () => {
    const s = [...series];
    s[5] = day(6, { failed: 3, uptime7d: 0.5 });
    const { container } = render(<Sparkline series={s} />);
    expect(container.querySelector("svg")).toBeInTheDocument();
    expect(container.querySelectorAll("circle")).toHaveLength(1);
  });

  it("draws the vertical rule on the break day only when it's in the window", () => {
    const { container } = render(<Sparkline series={series} breakDay="2026-03-10" />);
    expect(container.querySelector("line")).toBeInTheDocument();
    const { container: c2 } = render(<Sparkline series={series} breakDay="2026-01-01" />);
    expect(c2.querySelector("line")).not.toBeInTheDocument();
  });

  it("renders nothing for an empty series", () => {
    const { container } = render(<Sparkline series={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
