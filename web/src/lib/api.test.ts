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
