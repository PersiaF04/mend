/**
 * Client sign-off data (lane 5): the plain-data shape every approve surface —
 * Slack message, in-app endpoint, phone page — renders from. `signoffData`
 * builds it from the real contract docs (a failure, a fix, a proof and the
 * impacted reach) so surfaces only place strings and rows, never compute them.
 */
import type { Fix } from "../core/types.ts";

export interface SignoffData {
  workflowLabel: string;
  breakage: { client: string; platform: string; node: string; error: string };
  patchPairs: { node: string; before: string; after: string }[];
  proofLine: string;
  reachLine: string;
  verdict: "green" | "red";
}

export function signoffData(
  failure: { client: string; platform: string; node: string; message: string },
  fix: Fix,
  proof: { passed: number; failed: number; verdict?: "green" | "red" },
  impacts: { client: string; platform: string }[],
  reach?: { workflows?: number; clients?: number; platforms?: number },
): SignoffData {
  const clients = reach?.clients ?? new Set(impacts.map((i) => i.client)).size;
  const platforms = reach?.platforms ?? new Set(impacts.map((i) => i.platform)).size;
  const workflows = reach?.workflows ?? impacts.length;
  return {
    workflowLabel: fix.workflowId,
    breakage: {
      client: failure.client,
      platform: failure.platform,
      node: failure.node,
      error: failure.message,
    },
    patchPairs: fix.patches,
    proofLine: `${proof.passed}/${proof.passed + proof.failed} replayed runs pass`,
    reachLine: `${workflows} workflows · ${clients} clients · ${platforms} platforms`,
    verdict: proof.verdict ?? (proof.failed === 0 ? "green" : "red"),
  };
}
