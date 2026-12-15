import { afterEach, describe, expect, it, vi } from "vitest";
import { apiBase, apiGet, orFixture } from "./api.ts";

describe("api client", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
  });

  it("calls the same origin unless ?api overrides the base", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{"ok":true}'));
    vi.stubGlobal("fetch", fetcher);
    await expect(apiGet("/api/version")).resolves.toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledWith("/api/version", expect.anything());

    window.history.replaceState(null, "", "/?api=http://localhost:3000/");
    expect(apiBase()).toBe("http://localhost:3000");
  });

  it("uses fixture data only when the API call fails", async () => {
    await expect(orFixture(Promise.resolve("live"), "fixture")).resolves.toBe("live");
    await expect(orFixture(Promise.reject(new Error("offline")), "fixture")).resolves.toBe("fixture");
  });
});

import { renderHook, waitFor } from "@testing-library/react";
import { useApi } from "./useApi.ts";

describe("useApi", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
  });

  it("starts on fixture data and switches to live data", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"n":2}')));
    const view = renderHook(() => useApi("/api/version", { n: 1 }));
    expect(view.result.current).toMatchObject({ data: { n: 1 }, state: "loading" });
    await waitFor(() => expect(view.result.current).toMatchObject({ data: { n: 2 }, state: "live" }));
  });

  it("keeps fixture data when the API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const view = renderHook(() => useApi("/api/version", { n: 1 }));
    await waitFor(() => expect(view.result.current.state).toBe("fixture"));
    expect(view.result.current.data).toEqual({ n: 1 });
  });

  it("treats a wrong-shape body as unavailable when the fixture is an array", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}")));
    const view = renderHook(() => useApi<string[]>("/api/workflows", ["fixture"]));
    await waitFor(() => expect(view.result.current).toMatchObject({ data: ["fixture"], state: "fixture" }));
  });
});

import { useWorkflows } from "./hooks.ts";
import { toSignIn } from "./useApi.ts";

describe("wrong-shape bodies", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("an object fixture wants its keys", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
    const view = renderHook(() => useApi("/api/approvals", { approvals: [1] }));
    await waitFor(() => expect(view.result.current).toMatchObject({ data: { approvals: [1] }, state: "fixture" }));
  });
});

describe("session-aware hooks (#456)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("fetches with the session cookie", async () => {
    const fetcher = vi.fn(async () => new Response("[]"));
    vi.stubGlobal("fetch", fetcher);
    const view = renderHook(() => useWorkflows([]));
    await waitFor(() => expect(view.result.current.state).toBe("live"));
    expect(fetcher).toHaveBeenCalledWith("/api/workflows", expect.objectContaining({ credentials: "include" }));
  });

  it("a 401 is signed-out, not Example data", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    const view = renderHook(() => useApi("/api/workflows", []));
    await waitFor(() => expect(view.result.current.state).toBe("signed-out"));
  });

  it("sends a signed-out visitor to sign in and back", () => {
    const assign = vi.fn();
    toSignIn({ pathname: "/clients", search: "?x=1", assign });
    expect(assign).toHaveBeenCalledWith("/sign-in?next=%2Fclients%3Fx%3D1");
    toSignIn({ pathname: "/sign-in", search: "", assign });
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it("reload refetches in place", async () => {
    const fetcher = vi.fn(async () => new Response('{"n":1}'));
    vi.stubGlobal("fetch", fetcher);
    const view = renderHook(() => useApi("/api/version", { n: 0 }));
    await waitFor(() => expect(view.result.current.state).toBe("live"));
    view.result.current.reload();
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  });
});
