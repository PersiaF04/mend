import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { NewWorkspaceEmpty } from "./NewWorkspaceEmpty.tsx";

afterEach(cleanup);

const renderEmpty = () =>
  render(
    <MemoryRouter>
      <NewWorkspaceEmpty />
    </MemoryRouter>,
  );

describe("NewWorkspaceEmpty", () => {
  it("greets a brand-new workspace with one warm line", () => {
    renderEmpty();
    expect(screen.getByRole("heading", { name: "Nothing here yet" })).toBeInTheDocument();
  });

  it("lists the three plain steps in order", () => {
    renderEmpty();
    const steps = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(steps).toEqual(["Add a client", "Connect a platform", "Run your first scan"]);
  });

  it("makes only the first step a link, to /onboarding/client", () => {
    renderEmpty();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent("Add a client");
    expect(links[0]).toHaveAttribute("href", "/onboarding/client");
  });
});
