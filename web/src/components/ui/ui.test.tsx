import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "./Button.tsx";
import { EmptyState } from "./EmptyState.tsx";
import { Field } from "./Field.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { Table } from "./Table.tsx";

describe("ui kit", () => {
  it("button renders its variant class", () => {
    render(<Button variant="ghost">Later</Button>);
    expect(screen.getByRole("button", { name: "Later" })).toHaveClass("ghost");
  });
  it("field links its label", () => {
    render(<Field label="Client name" />);
    expect(screen.getByLabelText("Client name")).toBeInTheDocument();
  });
  it("table renders rows and heads", () => {
    render(
      <Table
        label="t"
        cols={[{ key: "n", head: "Name", cell: (r: { id: string; n: string }) => r.n }]}
        rows={[{ id: "1", n: "Acme" }]}
      />,
    );
    expect(screen.getByText("Acme")).toBeInTheDocument();
  });
  it("empty state shows what to do next", () => {
    render(<EmptyState title="No clients" next="Add your first client." />);
    expect(screen.getByText("Add your first client.")).toBeInTheDocument();
  });
  it("skeleton is decorative", () => {
    const { container } = render(<Skeleton lines={2} />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });
});
