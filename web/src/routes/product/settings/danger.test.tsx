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
  it("shows the heading, the settings sub-nav and the export card", () => {
    page();
    expect(screen.getByRole("heading", { name: "Danger zone" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Export your data first" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download a copy" })).toBeInTheDocument();
    for (const name of ["Members", "Invite link", "Approvals", "Danger zone"])
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
  });

  it("says in plain words what deleting removes and that it can't be undone", () => {
    page();
    expect(screen.getByText("Can't be undone")).toBeInTheDocument();
    for (const loss of [
      "every client and its connections",
      "every recorded run and fix",
      "every member's access to this workspace",
    ])
      expect(screen.getByText(loss)).toBeInTheDocument();
  });

  it("moves focus into the confirm and offers a way back out", () => {
    page();
    const arm = screen.getByRole("button", { name: "Delete workspace" });
    fireEvent.click(arm);
    expect(screen.getByLabelText(/type demo agency/i)).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Keep workspace" }));
    expect(screen.queryByLabelText(/type demo agency/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete workspace" })).toHaveFocus();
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
