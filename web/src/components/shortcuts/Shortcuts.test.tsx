import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Shortcuts } from "./Shortcuts.tsx";

describe("Shortcuts", () => {
  it("opens the help on ? and lists the real bindings", () => {
    render(<Shortcuts />);
    expect(screen.queryByText("Keyboard shortcuts")).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "?" });
    expect(screen.getByText("Keyboard shortcuts")).toBeInTheDocument();
    expect(screen.getByText("Shift+R")).toBeInTheDocument();
    expect(screen.getByText(/Reset the demo/)).toBeInTheDocument();
  });

  it("does not open while typing in a field", () => {
    render(<><input aria-label="f" /><Shortcuts /></>);
    fireEvent.keyDown(screen.getByLabelText("f"), { key: "?" });
    expect(screen.queryByText("Keyboard shortcuts")).not.toBeInTheDocument();
  });
});
