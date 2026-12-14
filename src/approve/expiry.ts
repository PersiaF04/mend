/**
 * Approval expiry guard (lane 5): a decision that arrives too long after the
 * approval request was raised must not apply the fix. `checkFresh` is the pure
 * test; `freshDecide` is a composable wrapper around any approver's `decide`
 * so the channel layer can refuse stale decisions without touching approve.ts.
 */
export const DEFAULT_WINDOW_MS = 30 * 60_000;

/** A pending approval request; its clock starts when the channel issues it. */
export interface ApprovalRequest {
  fixId: string;
  proofId: string;
  requestedAt: Date;
}

export interface FreshOptions {
  windowMs?: number;
  now?: Date;
}

/** Fresh iff (now - requestedAt) <= windowMs. Negative ages (clock skew) count as fresh. */
export function checkFresh(
  request: ApprovalRequest,
  opts: FreshOptions = {},
): { fresh: boolean; ageMs: number } {
  const windowMs = opts.windowMs ?? DEFAULT_WINDOW_MS;
  const now = opts.now ?? new Date();
  const ageMs = now.getTime() - request.requestedAt.getTime();
  return { fresh: ageMs <= windowMs, ageMs };
}

export type FreshResult<O> = { expired: true; ageMs: number } | { expired: false; result: O };

/**
 * Wrap an approver: stale requests return `{expired: true, ageMs}` without
 * calling decide; fresh ones pass the request through and return its result.
 */
export async function freshDecide<I extends ApprovalRequest, O>(
  approver: { decide(input: I): Promise<O> },
  request: I,
  opts: FreshOptions = {},
): Promise<FreshResult<O>> {
  const { fresh, ageMs } = checkFresh(request, opts);
  if (!fresh) return { expired: true, ageMs };
  return { expired: false, result: await approver.decide(request) };
}
