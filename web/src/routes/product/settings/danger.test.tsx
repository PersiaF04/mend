import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { DangerZone } from "./danger.tsx";

// vitest globals are off, so RTL's auto-cleanup never registers — do it here.
afterEach(cleanup);

const page = () =>
  render(
    <MemoryRouter initialEntries={["/settings/danger"]}>
      <DangerZone />
    </MemoryRouter>,
  );

describe("the danger zone", () => {
  it("shows the heading, the settings sub-nav and the export link", () => {
    page();
    expect(screen.getByRole("heading", { name: "Danger zone" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Export your data first" })).toBeInTheDocument();
    for (const name of ["Members", "Invite link", "Danger zone"])
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
  });

  it("keeps the confirm disabled until the exact workspace name is typed", () => {
    page();
    fireEvent.click(screen.getByRole("button", { name: "Delete workspace" }));
    const confirm = screen.getByRole("button", { name: "Delete forever" });
    expect(confirm).toBeDisabled();

    const field = screen.getByLabelText(/type demo agency/i);
    fireEvent.change(field, { target: { value: "demo agency" } });
    expect(confirm).toBeDisabled();

    fireEvent.change(field, { target: { value: "Demo agency" } });
    expect(confirm).toBeEnabled();
  });

  it("shows the deleted state once the name matches and the delete is confirmed", () => {
    page();
    fireEvent.click(screen.getByRole("button", { name: "Delete workspace" }));
    fireEvent.change(screen.getByLabelText(/type demo agency/i), { target: { value: "Demo agency" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete forever" }));
    expect(screen.getByRole("heading", { name: "Workspace deleted" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete workspace" })).not.toBeInTheDocument();
  });
});
