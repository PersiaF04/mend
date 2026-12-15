/**
 * Routes served by other lanes' services, injected at startup. A service that isn't
 * wired yet answers 501, which the e2e storyline reports as pending, not failed.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { toDecision, type Decision } from "../agent/ports.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";

import { HttpError } from "../product/http.ts";

/** One class for the whole server (#293): a product HttpError thrown here answers its status too. */
export { HttpError };

export interface Services {
  /** Lane 2: hybrid search over the fix memory; each result carries `scoreDetails`. */
  search?(q: string, ws?: string): Promise<unknown[]>;
  /** Lane 2: fixes that match a stored failure, best first (each has the fix's `_id`). */
  failureMatches?(failureId: string, ws?: string): Promise<unknown[]>;
  /** Lane 4: replay recorded runs through a naive or structural fix. */
  prove?(input: { workflowId: string; fix: "naive" | "structural" }): Promise<unknown>;
  /** Lane 5: approve a proof; returns the approval (with `fixId`). */
  approve?(input: { proofId: string; by: string; channel?: "app" | "phone" }): Promise<unknown>;
  /** #299: approve from a phone with a signed, single-use link instead of a session (phone.ts). */
  phoneApprove?(input: { link: string; by: string }): Promise<unknown>;
  /** Scoped to the session's workspace (#291); unscoped for a token-holding script. */
  approvals?(ws?: string): Promise<unknown[]>;
  /** Lane 7: inject the second, similar break; returns its failure id. */
  secondBreak?(): Promise<{ failureId: string }>;
  /** Stage kit (#351): restore the demo workspace to the pre-show state. */
  demoReset?(): Promise<unknown>;
  /** The orchestrator: an incident's state, and a person's decision on it. */
  incident?(changeId: string, ws?: string): Promise<unknown>;
  decide?(changeId: string, decision: Decision): Promise<unknown>;
  /** Lane 5: Slack's interactivity request, verified by its signing secret (reads the raw body). */
  slackInteractions?(req: IncomingMessage, res: ServerResponse): Promise<void>;
}

type Send = (res: ServerResponse, status: number, body: unknown) => void;
export type Route = [method: string, pattern: RegExp, handler: (req: IncomingMessage, res: ServerResponse, param: string) => Promise<void>];

const str = (body: Record<string, unknown>, key: string): string => {
  const v = body[key];
  if (typeof v !== "string" || !v) throw new HttpError(400, `${key} is required`);
  return v;
};

/** A signed-in person is recorded by their login; only a token-holding script may name `by` (#204). */
const by = (login: string | null, b: Record<string, unknown>): string => login ?? (typeof b.by === "string" && b.by ? b.by : "in-app");

export function serviceRoutes(s: Services, h: { send: Send; readJson(req: IncomingMessage): Promise<unknown>; guard(req: IncomingMessage): string | null; ws?(req: IncomingMessage): string | undefined }): Route[] {
  const need = <K extends keyof Services>(k: K): NonNullable<Services[K]> => {
    const fn = s[k];
    if (!fn) throw new HttpError(501, `${k} is not wired yet`);
    return fn.bind(s) as NonNullable<Services[K]>;
  };
  const body = async (req: IncomingMessage) => ((await h.readJson(req)) ?? {}) as Record<string, unknown>;
  const query = (req: IncomingMessage, key: string) => new URL(req.url ?? "/", "http://mend").searchParams.get(key) ?? "";

  return [
    ["GET", /^\/api\/search$/, async (req, res) => h.send(res, 200, { results: await need("search")(query(req, "q"), h.ws?.(req)) })],
    ["GET", /^\/api\/failures\/([\w.-]+)\/matches$/, async (req, res, id) => h.send(res, 200, { results: await need("failureMatches")(id, h.ws?.(req)) })],
    ["POST", /^\/api\/proofs$/, async (req, res) => {
      h.guard(req);
      const b = await body(req);
      const fix = str(b, "fix");
      if (fix !== "naive" && fix !== "structural") throw new HttpError(400, "fix is naive or structural");
      h.send(res, 201, await need("prove")({ workflowId: str(b, "workflowId"), fix }));
    }],
    ["POST", /^\/api\/approvals$/, async (req, res) => {
      const login = h.guard(req);
      const b = await body(req);
      h.send(res, 201, await need("approve")({ proofId: str(b, "proofId"), by: by(login, b) }));
    }],
    ["POST", /^\/api\/approvals\/phone$/, async (req, res) => {
      const b = await body(req); // public: the signed link is the credential
      const who = typeof b.by === "string" && b.by ? b.by.slice(0, 64) : "phone";
      h.send(res, 201, await need("phoneApprove")({ link: str(b, "link"), by: who }));
    }],
    ["GET", /^\/api\/approvals$/, async (req, res) => h.send(res, 200, { approvals: await need("approvals")(h.ws?.(req)) })],
    ["POST", /^\/api\/demo\/second-break$/, async (req, res) => (h.guard(req), h.send(res, 202, await need("secondBreak")()))],
    ["POST", /^\/api\/demo\/reset$/, async (req, res) => {
      h.guard(req);
      const ws = (await body(req)).workspaceId;
      if (ws !== undefined && ws !== DEMO_WORKSPACE_ID) throw new HttpError(403, "only the demo workspace can be reset");
      h.send(res, 200, await need("demoReset")());
    }],
    ["POST", /^\/api\/slack\/interactions$/, async (req, res) => need("slackInteractions")(req, res)],
    ["GET", /^\/api\/incidents\/([\w.-]+)$/, async (req, res, id) => h.send(res, 200, await need("incident")(id, h.ws?.(req)))],
    ["POST", /^\/api\/incidents\/([\w.-]+)\/decision$/, async (req, res, id) => {
      const login = h.guard(req);
      const b = await body(req);
      if (typeof b.approved !== "boolean") throw new HttpError(400, "approved must be true or false");
      h.send(res, 200, await need("decide")(id, toDecision({ approved: b.approved, by: by(login, b) })));
    }],
  ];
}
