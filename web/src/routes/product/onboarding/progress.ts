/**
 * Onboarding progress resume (#257) — remembers how far a new agency got
 * through the four onboarding steps so pages can offer "pick up where you
 * left off". Stored in localStorage under `mend-onb` as JSON.
 */

export const ONBOARDING_KEY = "mend-onb";

/** Ids the API hands back at each step, carried so a resumed run keeps them. */
export interface OnboardingProgress {
  step: number;
  workspaceId?: string;
  clientId?: string;
  connectionId?: string;
}

/** Route per step, in flow order: workspace → client → connect → scan. */
export const STEP_PATHS = [
  "/onboarding/workspace",
  "/onboarding/client",
  "/onboarding/connect",
  "/onboarding/scan",
] as const;

export const TOTAL_STEPS = STEP_PATHS.length;

/** A stored step outside 1..4 (hand-edited or from an older build) still resumes somewhere sensible. */
export function clampStep(step: number): number {
  if (!Number.isFinite(step)) return 1;
  return Math.min(Math.max(Math.trunc(step), 1), TOTAL_STEPS);
}

/** Saved progress, or null when absent, unreadable or not the shape we store. */
export function loadProgress(storage: Storage = localStorage): OnboardingProgress | null {
  try {
    const raw = storage.getItem(ONBOARDING_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const p = parsed as Record<string, unknown>;
    if (typeof p.step !== "number") return null;
    const progress: OnboardingProgress = { step: p.step };
    if (typeof p.workspaceId === "string") progress.workspaceId = p.workspaceId;
    if (typeof p.clientId === "string") progress.clientId = p.clientId;
    if (typeof p.connectionId === "string") progress.connectionId = p.connectionId;
    return progress;
  } catch {
    return null; // blocked storage or corrupt JSON both mean "no resume"
  }
}

/** Persist progress; without storage (blocked or full) resume just won't be offered. */
export function saveProgress(progress: OnboardingProgress, storage: Storage = localStorage): void {
  try {
    storage.setItem(ONBOARDING_KEY, JSON.stringify(progress));
  } catch {
    /* onboarding still works, it just can't resume */
  }
}

/** Forget saved progress — the run finished, so no "pick up where you left off". */
export function clearProgress(storage: Storage = localStorage): void {
  try {
    storage.removeItem(ONBOARDING_KEY);
  } catch {
    /* nothing stored, nothing to clear */
  }
}

/** Where "Continue" takes the user — the route for their saved step. */
export function resumePath(progress: OnboardingProgress | null = loadProgress()): string {
  return STEP_PATHS[clampStep(progress?.step ?? 1) - 1];
}
