/**
 * Reads an explain() result: the stages of the winning plan only (rejected plans don't run).
 * `planProblems` names what makes a hot query slow on a big collection: a COLLSCAN, or a
 * blocking in-memory SORT when the index should have given the order.
 */
type Node = Record<string, unknown>;

export function winningStages(explain: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown, inWinning: boolean): void => {
    if (Array.isArray(v)) return v.forEach((x) => walk(x, inWinning));
    if (!v || typeof v !== "object") return;
    for (const [k, child] of Object.entries(v as Node)) {
      if (k === "rejectedPlans" || k === "slotBasedPlan") continue;
      if (inWinning && k === "stage" && typeof child === "string") out.push(child);
      walk(child, inWinning || k === "winningPlan");
    }
  };
  walk(explain, false);
  return out;
}

export function planProblems(explain: unknown, opts: { allowSort?: boolean } = {}): string[] {
  const stages = winningStages(explain);
  if (!stages.length) return ["no winning plan in explain output"];
  const bad = stages.filter((s) => s === "COLLSCAN" || (!opts.allowSort && s === "SORT"));
  return bad.map((s) => `${s} in winning plan: ${stages.join(" > ")}`);
}
