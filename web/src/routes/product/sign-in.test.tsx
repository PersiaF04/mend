import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { SignIn } from "./sign-in.tsx";

afterEach(cleanup);

const renderSignIn = () =>
  render(
    <MemoryRouter initialEntries={["/sign-in"]}>
      <Routes>
        <Route path="/sign-in" element={<SignIn />} />
        <Route path="/onboarding/workspace" element={<p>Workspace onboarding</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("the sign-in page", () => {
  it("shows the headline in plain words", () => {
    renderSignIn();
    expect(
      screen.getByRole("heading", {
        name: "See which client workflows a vendor change will break — before it breaks",
      }),
    ).toBeInTheDocument();
  });

  it("has one primary button, which opens the demo workspace onboarding", async () => {
    const { container } = renderSignIn();
    const primary = screen.getByRole("button", { name: "Try the demo workspace" });
    expect(container.querySelectorAll('[class*="primary"]')).toHaveLength(1);
    fireEvent.click(primary);
    expect(await screen.findByText("Workspace onboarding")).toBeInTheDocument();
  });

  it("links to the real GitHub auth path as the secondary action", () => {
    renderSignIn();
    const link = screen.getByRole("link", { name: "Sign in with GitHub" });
    expect(link).toHaveAttribute("href", "/api/auth/github");
    expect(link.className).not.toContain("primary");
  });
});
