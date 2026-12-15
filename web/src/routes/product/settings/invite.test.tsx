import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InviteLink } from "./invite.tsx";

const FIXTURE_URL = "https://mend.example.com/invite/mi-abc123-expires-2025-12-22";

const page = () =>
  render(
    <MemoryRouter initialEntries={["/settings/invite"]}>
      <InviteLink />
    </MemoryRouter>,
  );

describe("the invite link settings page", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows the signed invite URL and its expiry in plain words", () => {
    page();
    expect(screen.getByRole("textbox", { name: "Invite link" })).toHaveValue(FIXTURE_URL);
    expect(screen.getByText("Expires 22 December 2025")).toBeInTheDocument();
  });

  it("offers the settings sub-nav", () => {
    page();
    for (const name of ["Members", "Invite link", "Approvals", "Danger zone"])
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
  });

  it("copies the link to the clipboard and says so", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", { value: { writeText }, configurable: true });
    page();
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(FIXTURE_URL);
    expect(screen.getByText("Invite link copied.")).toBeInTheDocument();
  });

  it("makes a new link with a new expiry", () => {
    vi.useFakeTimers({ now: new Date(2026, 0, 10) });
    page();
    fireEvent.click(screen.getByRole("button", { name: "Make a new link" }));
    expect(screen.getByRole("textbox", { name: "Invite link" })).not.toHaveValue(FIXTURE_URL);
    expect(screen.getByText("Expires 17 January 2026")).toBeInTheDocument();
  });
});
