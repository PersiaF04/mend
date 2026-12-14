import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { ApprovalPolicy } from "./policy.tsx";

// vitest runs with globals off, so testing-library's auto-cleanup never registers.
afterEach(cleanup);

const at = () =>
  render(
    <MemoryRouter initialEntries={["/settings/policy"]}>
      <Routes>
        <Route path="/settings/policy" element={<ApprovalPolicy />} />
      </Routes>
    </MemoryRouter>,
  );

const toggle = () => screen.getByRole("checkbox", { name: "Two people must approve" });

describe("settings — approval policy", () => {
  it("shows the settings sub-nav with a link to each settings page", () => {
    at();
    for (const name of ["Members", "Invite link", "Approvals", "Danger zone"])
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
  });

  it("starts on the two-person rule, matching the backend quorum default", () => {
    at();
    expect(toggle()).toBeChecked();
    expect(screen.getByText(/second, different person/)).toBeInTheDocument();
  });

  it("explains the one-person rule when the toggle is off", () => {
    at();
    fireEvent.click(toggle());
    expect(screen.getByText(/ships the fix straight away/)).toBeInTheDocument();
  });
});
