import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { StageQr } from "./StageQr.tsx";

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <StageQr />
    </MemoryRouter>,
  );

describe("StageQr", () => {
  it("draws the QR for the break link when the slide has its token", () => {
    renderAt("/stage/qr?token=abc123");
    const code = screen.getByRole("img", { name: /QR code for .*\/stage\/break\?token=abc123/ });
    expect(code.querySelector("path")?.getAttribute("d")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Scan to break it live");
    expect(screen.getByText(/or open .*\/stage\/break/)).toBeInTheDocument();
  });

  it("says what is missing instead of drawing a dead square when there is no token", () => {
    renderAt("/stage/qr");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText(/needs its token/)).toBeInTheDocument();
  });
});
