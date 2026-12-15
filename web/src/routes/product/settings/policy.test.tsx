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

const radio = (name: RegExp) => screen.getByRole("radio", { name });
const save = () => screen.getByRole("button", { name: "Save changes" });

describe("settings — approval policy", () => {
  it("shows the settings sub-nav with a link to each settings page", () => {
    at();
    for (const name of ["Members", "Invite link", "Approvals", "Danger zone"])
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
  });

  it("offers each policy as a radio card that says what it does", () => {
    at();
    expect(radio(/Two people must approve/)).toBeInTheDocument();
    expect(radio(/One person can approve/)).toBeInTheDocument();
    expect(radio(/Auto-approve low-risk fixes/)).toBeInTheDocument();
    expect(screen.getByText(/still waits for someone to approve/)).toBeInTheDocument();
  });

  it("starts on the two-person rule, matching the backend quorum default", () => {
    at();
    expect(radio(/Two people must approve/)).toBeChecked();
    expect(save()).toBeDisabled(); // nothing dirty yet
  });

  it("marks a new choice as unsaved until Save, then confirms", () => {
    at();
    fireEvent.click(radio(/One person can approve/));
    expect(screen.getByText("Unsaved changes.")).toBeInTheDocument();
    expect(save()).toBeEnabled();
    fireEvent.click(save());
    expect(screen.getByText("Approval policy saved.")).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });
});
