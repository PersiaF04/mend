import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { AddClient } from "./client.tsx";
import { ConnectPlatform } from "./connect.tsx";
import { loadProgress } from "./progress.ts";
import { CreateWorkspace } from "./workspace.tsx";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

/** The real onboarding routes; each call is a fresh visit to step 1. */
const visit = () =>
  render(
    <MemoryRouter initialEntries={["/onboarding/workspace"]}>
      <Routes>
        <Route path="/onboarding/workspace" element={<CreateWorkspace />} />
        <Route path="/onboarding/client" element={<AddClient />} />
        <Route path="/onboarding/connect" element={<ConnectPlatform />} />
      </Routes>
    </MemoryRouter>,
  );

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("resume across the onboarding pages", () => {
  it("saves each finished step and picks the run up where it was left", () => {
    // First visit: name the workspace, add the client, close on step 3.
    const first = visit();
    fill("Workspace name", "Acme Ops");
    fireEvent.click(screen.getByRole("button", { name: "Create workspace" }));
    expect(loadProgress()).toEqual({ step: 2 });

    fill("Client name", "Brightline Ops");
    fill("Contact email", "sam@brightline.test");
    fireEvent.click(screen.getByRole("button", { name: "Add client" }));
    expect(loadProgress()).toEqual({ step: 3 });
    expect(screen.getByRole("heading", { name: "Connect a platform" })).toBeInTheDocument();
    first.unmount();

    // Back at onboarding later, the banner offers the step the user reached.
    visit();
    expect(screen.getByText("Pick up where you left off — step 3 of 4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Continue" }));
    expect(screen.getByRole("heading", { name: "Connect a platform" })).toBeInTheDocument();
  });

  it("shows no resume prompt on a first visit", () => {
    visit();
    expect(screen.queryByText(/Pick up where you left off/)).not.toBeInTheDocument();
  });
});
