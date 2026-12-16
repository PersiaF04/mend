import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./Home.tsx", () => ({ Home: () => <p>Signed-in home</p> }));
// The real NumberFlow is a web component jsdom can't run.
vi.mock("@number-flow/react", () => ({ default: ({ value }: { value: number }) => <span>{value}</span> }));
const { Root } = await import("./Root.tsx");

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("/ (landing or home)", () => {
  it("the landing's 'or try the demo' swaps to home on the same path", async () => {
    let signedIn = false;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/auth/demo") { signedIn = true; return new Response("{}"); }
      if (url === "/api/me") return signedIn ? new Response('{"user":{"login":"demo"}}') : new Response("{}", { status: 401 });
      return new Response("{}");
    }));
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<Root />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "or try the demo" }));
    expect(await screen.findByText("Signed-in home")).toBeInTheDocument();
  });
});
