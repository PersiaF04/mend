import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button, EmptyState, Field, Skeleton, Table } from "./index.ts";

afterEach(cleanup);

describe("ui kit (#452)", () => {
  it("Button renders variant classes and honours disabled", () => {
    const { container, rerender } = render(<Button variant="danger">Delete</Button>);
    const btn = screen.getByRole("button", { name: "Delete" });
    expect(btn.className).toContain("danger");
    rerender(<Button variant="ghost" small disabled>Ghost</Button>);
    const ghost = screen.getByRole("button", { name: "Ghost" });
    expect(ghost).toBeDisabled();
    expect(container.querySelector("button")!.type).toBe("button");
  });

  it("Button fires onClick", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("Field wires label, describedby, and error alert", () => {
    render(<Field label="Email" hint="We never share it" />);
    const input = screen.getByLabelText("Email");
    expect(input).toHaveAttribute("aria-describedby");
    expect(screen.getByText("We never share it")).toBeInTheDocument();

    cleanup();
    render(<Field label="Name" error="Required" required />);
    const input2 = screen.getByLabelText(/Name/);
    expect(input2).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Required");
  });

  it("Table renders rows, empty state, and calls onRow", () => {
    const onRow = vi.fn();
    const cols = [
      { key: "name" as const, label: "Name" },
      { key: "count" as const, label: "Count", num: true },
    ];
    const { container, rerender } = render(
      <Table cols={cols} rows={[{ name: "Acme", count: "3" }]} onRow={onRow} />,
    );
    fireEvent.click(screen.getByText("Acme"));
    expect(onRow).toHaveBeenCalledWith({ name: "Acme", count: "3" });
    expect(container.querySelector("td[class*='num']")).not.toBeNull();

    rerender(<Table cols={cols} rows={[]} empty="No rows" />);
    expect(screen.getByText("No rows")).toBeInTheDocument();
  });

  it("Skeleton renders shape classes and stays aria-hidden", () => {
    const { container } = render(<Skeleton shape="avatar" />);
    const el = container.firstElementChild!;
    expect(el.getAttribute("aria-hidden")).not.toBeNull();
    expect(el.className).toContain("avatar");
  });

  it("EmptyState renders icon, title, hint and action", () => {
    render(
      <EmptyState
        icon={<svg data-testid="icon" />}
        title="No clients"
        hint="Add one to start"
        action={<button>Add</button>}
      />,
    );
    expect(screen.getByTestId("icon")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No clients" })).toBeInTheDocument();
    expect(screen.getByText("Add one to start")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
  });
});
