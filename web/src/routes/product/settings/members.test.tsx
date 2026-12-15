import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { Members } from "./members.tsx";

afterEach(cleanup);

const page = () =>
  render(
    <MemoryRouter>
      <Members />
    </MemoryRouter>,
  );

describe("settings members page", () => {
  it("renders all three members with a role select each", () => {
    page();
    for (const name of ["Persia Lewis", "June Park", "Tom Reyes"])
      expect(screen.getAllByText(name).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("combobox")).toHaveLength(3);
    // approvers rail lists owner + engineer only
    expect(screen.getByRole("heading", { name: "Who can approve fixes" })).toBeInTheDocument();
  });

  it("links the settings sub-nav to members, invite and danger", () => {
    page();
    expect(screen.getByRole("link", { name: "Members" })).toHaveAttribute("href", "/settings/members");
    expect(screen.getByRole("link", { name: "Invite link" })).toHaveAttribute("href", "/settings/invite");
    expect(screen.getByRole("link", { name: "Danger zone" })).toHaveAttribute("href", "/settings/danger");
  });

  it("shows the caption that matches each member's role", () => {
    page();
    expect(screen.getByText("Owner — full access")).toBeInTheDocument();
    expect(screen.getByText("Engineer — can approve and apply fixes")).toBeInTheDocument();
    expect(screen.getByText("Viewer — read only")).toBeInTheDocument();
  });

  it("changes a member's role in local state", () => {
    page();
    const select = screen.getByRole("combobox", { name: "Role for June Park" });
    fireEvent.change(select, { target: { value: "viewer" } });
    expect(select).toHaveValue("viewer");
    expect(screen.getAllByText("Viewer — read only")).toHaveLength(2);
  });

  it("locks the owner row", () => {
    page();
    expect(screen.getByRole("combobox", { name: "Role for Persia Lewis" })).toBeDisabled();
    expect(screen.getByText("The owner can't be changed")).toBeInTheDocument();
  });
});
