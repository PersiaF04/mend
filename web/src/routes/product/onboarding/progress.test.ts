import { afterEach, describe, expect, it } from "vitest";
import { clearProgress, loadProgress, ONBOARDING_KEY, resumePath, saveProgress } from "./progress.ts";

afterEach(() => localStorage.clear());

describe("onboarding progress", () => {
  it("returns null when nothing is saved", () => {
    expect(loadProgress()).toBeNull();
  });

  it("round-trips the step and the ids it carries", () => {
    saveProgress({ step: 3, workspaceId: "w1", clientId: "c1", connectionId: "k1" });
    expect(loadProgress()).toEqual({ step: 3, workspaceId: "w1", clientId: "c1", connectionId: "k1" });
  });

  it("treats corrupt JSON as no progress", () => {
    localStorage.setItem(ONBOARDING_KEY, "{nope");
    expect(loadProgress()).toBeNull();
  });

  it("treats a non-number step as no progress", () => {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify({ step: "two" }));
    expect(loadProgress()).toBeNull();
  });

  it("clearProgress removes the saved run", () => {
    saveProgress({ step: 3 });
    clearProgress();
    expect(loadProgress()).toBeNull();
  });
});

describe("resumePath", () => {
  it.each([
    { step: 1, path: "/onboarding/workspace" },
    { step: 2, path: "/onboarding/client" },
    { step: 3, path: "/onboarding/connect" },
    { step: 4, path: "/onboarding/scan" },
  ])("maps step $step to $path", ({ step, path }) => {
    expect(resumePath({ step })).toBe(path);
  });

  it("clamps steps outside 1..4 into range", () => {
    expect(resumePath({ step: 0 })).toBe("/onboarding/workspace");
    expect(resumePath({ step: 9 })).toBe("/onboarding/scan");
  });

  it("reads storage when given no progress, defaulting to step 1", () => {
    expect(resumePath()).toBe("/onboarding/workspace");
    saveProgress({ step: 4 });
    expect(resumePath()).toBe("/onboarding/scan");
  });
});
