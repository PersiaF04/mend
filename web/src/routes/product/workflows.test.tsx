import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { Workflows } from "./workflows.tsx";

afterEach(cleanup); // vitest globals are off, so RTL's auto-cleanup doesn't run

const at = (path = "/workflows") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Workflows />
    </MemoryRouter>,
  );

describe("workflows", () => {
  it("lists every workflow with its client and platform", () => {
    at();
    expect(screen.getByRole("heading", { name: "Workflows" })).toBeInTheDocument();
    for (const name of ["Sends the invoice when a job is marked done", "Retries a failed card and emails the account", "Asks leavers why they left"])
      expect(screen.getByText(name)).toBeInTheDocument();
  });

  it("reads the platform filter from the URL", () => {
    at("/workflows?platform=n8n");
    expect(screen.getByText("Retries a failed card and emails the account")).toBeInTheDocument();
    expect(screen.queryByText("Texts members before their renewal lapses")).not.toBeInTheDocument();
  });

  it("writes the client filter back to the URL state", () => {
    at();
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "Kite SaaS" } });
    expect(screen.getByText("Posts the month's MRR into the board sheet")).toBeInTheDocument();
    expect(screen.queryByText("Sends the invoice when a job is marked done")).not.toBeInTheDocument();
    expect((screen.getByLabelText("Platform") as HTMLSelectElement).value).toBe("");
  });

  it("the at-risk toggle keeps only flagged workflows", () => {
    at();
    fireEvent.click(screen.getByLabelText("Need fixing only"));
    expect(screen.getAllByRole("link", { name: "See the fix" })).toHaveLength(3);
    expect(screen.queryByText("Texts members before their renewal lapses")).not.toBeInTheDocument();
  });

  it("shows an empty state when no workflow matches", () => {
    at("/workflows?platform=zapier&risk=1");
    expect(screen.getByText("No workflows match these filters.")).toBeInTheDocument();
  });
});
