import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { NotFound } from "./NotFound.tsx";

describe("NotFound (#854)", () => {
  it("names the dead end and offers the two routes back", () => {
    render(
      <MemoryRouter>
        <NotFound />
      </MemoryRouter>,
    );
    // Page-level h1 keeps heading order (#809).
    expect(screen.getByRole("heading", { level: 1, name: "That page isn't here" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "See your clients" })).toHaveAttribute("href", "/clients");
  });
});
