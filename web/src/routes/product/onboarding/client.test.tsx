import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { AddClient } from "./client.tsx";
import { loadProgress } from "./progress.ts";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const at = () =>
  render(
    <MemoryRouter initialEntries={["/onboarding/client"]}>
      <Routes>
        <Route path="/onboarding/client" element={<AddClient />} />
        <Route path="/onboarding/connect" element={<p>Connect a platform</p>} />
      </Routes>
    </MemoryRouter>,
  );

const fill = (label: string | RegExp, value: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};

describe("onboarding step 2 — add a client", () => {
  it("shows the step indicator and all three fields", () => {
    at();
    expect(screen.getByText("Step 2 of 4")).toBeInTheDocument();
    expect(screen.getByLabelText("Client name")).toBeInTheDocument();
    expect(screen.getByLabelText("Contact email")).toBeInTheDocument();
    expect(screen.getByLabelText(/Report email/)).toBeInTheDocument();
    expect(screen.getByText(/defaults to contact email/)).toBeInTheDocument();
  });

  it("keeps Add client disabled until the name and a plausible contact email are in", () => {
    at();
    const button = screen.getByRole("button", { name: "Add client" });
    expect(button).toBeDisabled();

    fill("Client name", "Brightline Ops");
    expect(button).toBeDisabled();

    fill("Contact email", "sam@brightline.test");
    expect(button).toBeEnabled();
  });

  it("says the email is wrong in plain words once the field is left", () => {
    at();
    fill("Contact email", "not-an-email");
    expect(screen.getByText("That doesn't look like an email")).toBeInTheDocument();
    expect(screen.getByLabelText("Contact email")).toHaveAttribute("aria-invalid", "true");
  });

  it("goes to the connect step on submit and on skip", () => {
    const { unmount } = at();
    fill("Client name", "Brightline Ops");
    fill("Contact email", "sam@brightline.test");
    fireEvent.click(screen.getByRole("button", { name: "Add client" }));
    expect(screen.getByText("Connect a platform")).toBeInTheDocument();
    expect(loadProgress()).toEqual({ step: 3 });

    unmount();
    localStorage.clear();
    at();
    fireEvent.click(screen.getByRole("link", { name: "Skip for now" }));
    expect(screen.getByText("Connect a platform")).toBeInTheDocument();
    expect(loadProgress()).toEqual({ step: 3 });
  });
});
