import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiGet } from "./api.ts";
import { EmptyState } from "./EmptyState.tsx";
import { ErrorState } from "./ErrorState.tsx";
import { LoadingState } from "./LoadingState.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("EmptyState", () => {
  it("shows the title and hint, and links to the action when given", () => {
    render(
      <MemoryRouter>
        <EmptyState title="No clients yet" hint="Add one to see it here." action={{ label: "Add a client", to: "/onboarding/client" }} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "No clients yet" })).toBeInTheDocument();
    expect(screen.getByText("Add one to see it here.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add a client" })).toHaveAttribute("href", "/onboarding/client");
  });

  it("renders no link when no action is given", () => {
    render(<EmptyState title="Nothing here" hint="Come back later." />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("names its section after the title and rises to h1 at page level", () => {
    render(<EmptyState level={1} title="That page isn't here" hint="The link may be old." />);
    const title = screen.getByRole("heading", { level: 1, name: "That page isn't here" });
    expect(title).toBeInTheDocument();
    expect(screen.getByRole("region")).toHaveAccessibleName("That page isn't here");
  });
});

describe("LoadingState", () => {
  it("announces itself as busy with the default label", () => {
    render(<LoadingState />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveTextContent("Working on it…");
  });

  it("uses a custom label when given", () => {
    render(<LoadingState label="Loading clients…" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading clients…");
  });
});

describe("ErrorState", () => {
  it("shows title and detail, and calls onRetry from the retry button", async () => {
    const onRetry = vi.fn();
    render(<ErrorState title="Could not load clients" detail="The server said no." onRetry={onRetry} />);
    expect(screen.getByRole("heading", { name: "Could not load clients" })).toBeInTheDocument();
    expect(screen.getByText("The server said no.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("renders no retry button without a handler", () => {
    render(<ErrorState title="Broken" />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("apiGet", () => {
  it("parses the JSON body on a 200", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
    await expect(apiGet<{ ok: boolean }>("/api/clients")).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith("/api/clients");
  });

  it("throws with the status on a 500", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("nope", { status: 500 })));
    await expect(apiGet("/api/clients")).rejects.toThrow(/500/);
  });

  it("redirects to sign-in on a 401 and never resolves", async () => {
    // jsdom's window.location.assign is non-configurable, so stub window itself.
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { assign } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 401 })));

    const pending = apiGet("/api/clients");
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/sign-in"));

    const settled = await Promise.race([
      pending.then(
        () => "resolved",
        () => "rejected",
      ),
      new Promise((r) => setTimeout(() => r("pending"), 20)),
    ]);
    expect(settled).toBe("pending");
  });
});
