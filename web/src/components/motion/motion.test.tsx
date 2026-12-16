import { render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CountUp } from "./CountUp.tsx";
import { NewRow } from "./NewRow.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { staggerDelay, STAGGER_MAX_ROWS, STAGGER_STEP_MS, useStagger } from "./stagger.ts";

// The real NumberFlow is a custom element; jsdom never upgrades it, so the
// primitive is mocked — CountUp's job is to pick the right render path.
vi.mock("@number-flow/react", () => ({
  default: ({ value, prefix, suffix, className }: { value: number; prefix?: string; suffix?: string; className?: string }) => (
    <span data-testid="number-flow" className={className}>
      {prefix}
      {value}
      {suffix}
    </span>
  ),
}));

const prefersReducedMotion = (reduced: boolean) =>
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: reduced })));

afterEach(() => vi.unstubAllGlobals());

describe("CountUp", () => {
  it("rolls the value through NumberFlow when motion is allowed", () => {
    prefersReducedMotion(false);
    const { rerender } = render(<CountUp value={42} />);
    const el = screen.getByTestId("number-flow");
    expect(el.className).toContain("count");
    expect(el).toHaveTextContent("42");
    rerender(<CountUp value={50} />);
    expect(el).toHaveTextContent("50");
  });

  it("renders the plain formatted value instantly under reduced motion", () => {
    prefersReducedMotion(true);
    const { container } = render(
      <CountUp value={1234.5} format={{ style: "currency", currency: "GBP" }} suffix=" held" />,
    );
    expect(screen.queryByTestId("number-flow")).toBeNull();
    expect(container).toHaveTextContent("£1,234.50 held");
  });
});

describe("useStagger", () => {
  it("delays rows 20ms apart and caps at 8 rows", () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(3)).toBe(3 * STAGGER_STEP_MS);
    expect(staggerDelay(STAGGER_MAX_ROWS)).toBe(staggerDelay(STAGGER_MAX_ROWS - 1));
    expect(staggerDelay(99)).toBe((STAGGER_MAX_ROWS - 1) * STAGGER_STEP_MS);
  });

  it("spreads the stagger class and inline delay onto a row", () => {
    const { result } = renderHook(() => useStagger());
    const props = result.current.row(2);
    expect(props.style).toEqual({ animationDelay: "40ms" });
    expect(props.className).toContain("staggerItem");
  });
});

describe("Skeleton", () => {
  it("reserves the final layout box and stays aria-hidden", () => {
    const { container } = render(<Skeleton width={120} height="2rem" />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.style.width).toBe("120px");
    expect(el.style.height).toBe("2rem");
    expect(el).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("announces loading text when the parent passes a label", () => {
    render(<Skeleton width="100%" height={40} label="Loading runs" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading runs");
  });

  it("renders the same box under reduced motion (pulse is CSS-only)", () => {
    prefersReducedMotion(true);
    const { container } = render(<Skeleton width={80} height={16} />);
    expect((container.firstElementChild as HTMLElement).style.width).toBe("80px");
  });
});

describe("NewRow", () => {
  it("wraps children in the slide-in element", () => {
    const { container } = render(<NewRow>Run #42 landed</NewRow>);
    expect(screen.getByText("Run #42 landed")).toBeInTheDocument();
    expect(container.firstElementChild!.className).toContain("newRow");
  });

  it("can render as a list row", () => {
    render(
      <ul>
        <NewRow as="li">new</NewRow>
      </ul>,
    );
    expect(screen.getByRole("listitem")).toHaveTextContent("new");
  });

  it("still renders instantly under reduced motion (media query drops the animation)", () => {
    prefersReducedMotion(true);
    render(<NewRow>arrived</NewRow>);
    expect(screen.getByText("arrived")).toBeInTheDocument();
  });
});
