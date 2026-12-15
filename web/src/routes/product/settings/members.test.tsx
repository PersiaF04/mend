import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { Members } from "./members.tsx";

afterEach(cleanup);

const page = () =>
  render(
    <MemoryRouter initialEntries={["/settings/members"]}>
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

  it("links the shared settings nav to all five settings pages", () => {
    page();
    const nav = screen.getByRole("navigation", { name: "Settings" });
    const links = ["Members", "Invite link", "Notifications", "Approvals", "Danger zone"];
    for (const name of links) expect(within(nav).getByRole("link", { name })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Members" })).toHaveAttribute("aria-current", "page");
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
