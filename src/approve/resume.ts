/**
 * Agent resume wiring (issue #46): the incident pipeline parks in a LangGraph
 * interrupt while it waits for a human decision. When the decision lands, this
 * hook — plug-compatible with the approver's AuditHook — looks up the parked
 * thread by fixId and calls lane 9's `resume(threadId, decision)` so the graph
 * continues.
 */
export type ResumeFn = (threadId: string, decision: "approved" | "rejected") => Promise<unknown>;

/** Where parked graph threads live: lane 9 records fixId → threadId when it parks. */
export interface ParkedThreads {
  get(fixId: string): Promise<string | undefined>;
}

export interface ResumeResult {
  resumed: boolean;
  threadId?: string;
}

/**
 * AuditHook-compatible shape: called with each recorded approval (the fix arg is
 * accepted but unused). A missing thread or a throwing resume returns
 * {resumed:false} rather than propagating — the decision is already recorded;
 * retrying a stuck graph is lane 9's concern.
 */
export function makeResumeHook(resume: ResumeFn, threads: ParkedThreads) {
  return async (
    approval: { fixId: string; decision: "approved" | "rejected" },
    _fix?: unknown,
  ): Promise<ResumeResult> => {
    const threadId = await threads.get(approval.fixId);
    if (threadId === undefined) return { resumed: false };
    try {
      await resume(threadId, approval.decision);
    } catch {
      return { resumed: false };
    }
    return { resumed: true, threadId };
  };
}

/** Map-backed ParkedThreads for tests and dev; `set` parks a thread. */
export function memoryThreads(
  seed: Record<string, string> = {},
): ParkedThreads & { set(fixId: string, threadId: string): void } {
  const parked = new Map(Object.entries(seed));
  return {
    async get(fixId) {
      return parked.get(fixId);
    },
    set(fixId, threadId) {
      parked.set(fixId, threadId);
    },
  };
}
