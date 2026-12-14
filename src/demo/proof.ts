/**
 * Live proof beats: lane 4's side-effect-free replay over 50 recorded Basil-shaped invoices,
 * 9 of them one-off sales with no subscription. The naive rename goes red on those; the
 * structural fix goes green. Runs in-process, so it is live even with --offline.
 */
import type { Mapping } from "../proof/expr.ts";
import { replay, type RecordedInput } from "../proof/replay.ts";
import type { BeatResult } from "./script.ts";

const SUB = "invoice.parent.subscription_details.subscription";

/** Stand-in until lane 0's fixture lands: every 5th of the first 45 invoices is a one-off. */
export function recordedInvoices(): RecordedInput[] {
  return Array.from({ length: 50 }, (_, i) => {
    const id = `in_demo_${String(i + 1).padStart(4, "0")}`;
    const oneOff = i % 5 === 0 && i < 45;
    const parent = oneOff ? null : { type: "subscription_details", subscription_details: { subscription: `sub_${i + 1}` } };
    return { runId: `run-${id}`, input: { invoice: { id, total: 4900, parent } } };
  });
}

export const NAIVE: Mapping = { amount: { path: "invoice.total" }, subscriptionId: { path: SUB } };
export const STRUCTURAL: Mapping = {
  amount: { path: "invoice.total" },
  subscriptionId: { if: { path: "invoice.parent.type", equals: "subscription_details" }, then: { path: SUB }, else: { literal: null } },
  kind: { if: { path: "invoice.parent.type", equals: "subscription_details" }, then: { literal: "renewal" }, else: { literal: "one-off sale" } },
};

export function prove(mapping: Mapping, runs = recordedInvoices()): { passed: number; total: number } {
  const results = replay(mapping, runs);
  return { passed: results.filter((r) => r.status === "success").length, total: results.length };
}

export async function proveNaive(): Promise<BeatResult> {
  const { passed, total } = prove(NAIVE);
  return { live: true, line: `Rename to ${SUB}: ${passed}/${total} passed, red on ${total - passed} one-off invoices` };
}

export async function proveStructural(): Promise<BeatResult> {
  const { passed, total } = prove(STRUCTURAL);
  return { live: true, line: `Check invoice.parent.type first, route one-offs to a sale: ${passed}/${total} passed, ${passed === total ? "green" : "red"}` };
}
