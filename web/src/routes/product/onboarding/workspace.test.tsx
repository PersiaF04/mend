import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { loadProgress, saveProgress } from "./progress.ts";
import { CreateWorkspace } from "./workspace.tsx";

// vitest runs with globals off, so testing-library's auto-cleanup never registers.
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const at = () =>
  render(
    <MemoryRouter initialEntries={["/onboarding/workspace"]}>
      <Routes>
        <Route path="/onboarding/workspace" element={<CreateWorkspace />} />
        <Route path="/onboarding/client" element={<p>step two: add a client</p>} />
        <Route path="/sign-in" element={<p>sign in page</p>} />
      </Routes>
    </MemoryRouter>,
  );

const nameField = () => screen.getByLabelText("Workspace name");
const createButton = () => screen.getByRole("button", { name: "Create workspace" });

describe("onboarding step 1 — create workspace", () => {
  it("shows the step indicator, the field and a disabled button", () => {
    at();
    expect(screen.getByText("Step 1 of 4")).toBeInTheDocument();
    expect(nameField()).toBeInTheDocument();
    expect(createButton()).toBeDisabled();
    expect(screen.getByRole("link", { name: "I'll explore with the demo workspace" })).toBeInTheDocument();
  });

  it("previews the slug as the name is typed", () => {
    at();
    fireEvent.change(nameField(), { target: { value: "Acme Ops!" } });
    expect(screen.getByText(/mend\.app\/w\/acme-ops$/)).toBeInTheDocument();
    expect(createButton()).toBeEnabled();
  });

  it("goes to the client step on create", () => {
    at();
    fireEvent.change(nameField(), { target: { value: "Acme" } });
    fireEvent.click(createButton());
    expect(screen.getByText("step two: add a client")).toBeInTheDocument();
    expect(loadProgress()).toEqual({ step: 2 });
  });

  it("offers to pick up a saved run instead of starting over", () => {
    saveProgress({ step: 3 });
    at();
    expect(screen.getByText("Pick up where you left off — step 3 of 4")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue" })).toHaveAttribute("href", "/onboarding/connect");
  });

  it("links out to sign-in for the demo workspace", () => {
    at();
    fireEvent.click(screen.getByRole("link", { name: "I'll explore with the demo workspace" }));
    expect(screen.getByText("sign in page")).toBeInTheDocument();
  });
});
