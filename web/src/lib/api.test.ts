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
    expect(view.result.current).toEqual({ data: { n: 1 }, state: "loading" });
    await waitFor(() => expect(view.result.current).toEqual({ data: { n: 2 }, state: "live" }));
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
    await waitFor(() => expect(view.result.current).toEqual({ data: ["fixture"], state: "fixture" }));
  });
});
