/**
 * HTTP endpoint (lane 5): POST /api/approvals records a decision — in-app calls
 * default to channel "app", phone calls must carry a signed link from
 * phoneLink.ts whose ids win over the body's — and POST /api/approvals/rollback
 * re-applies the pre-fix state. In-app decisions and rollback need a signed-in
 * engineer or owner (#205); a phone link works once, then its nonce is spent.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Approval, Fix, Role } from "../core/types.ts";
import type { Approver } from "./approve.ts";
import { verifyPhoneLink, type PhoneNonces } from "./phoneLink.ts";

/** The signed-in caller and their role in the workspace, or null (src/auth session + members). */
export type WhoIs = (req: IncomingMessage) => Promise<{ login: string; role?: Role } | null>;
const MAY_DECIDE: Role[] = ["engineer", "owner"];

async function readBody(req: IncomingMessage): Promise<Record<string, unknown> | undefined> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 64_000) return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

/** `link` may be the full signed URL or only its query string ("f=..&p=..&t=..&s=.."). */
function linkQuery(link: unknown): URLSearchParams | Record<string, undefined> {
  if (typeof link !== "string" || !link) return {};
  try {
    return new URL(link).searchParams;
  } catch {
    return new URLSearchParams(link);
  }
}

export function approveHttpHandler({
  approver,
  key,
  getFix,
  getApproval,
  whoIs,
  nonces,
  now = () => new Date(),
}: {
  approver: Approver;
  key?: string;
  getFix: (id: string) => Promise<Fix | undefined>;
  getApproval?: (id: string) => Promise<Approval | undefined>;
  /** Without it, in-app approve and rollback are closed (401). */
  whoIs?: WhoIs;
  /** Without it, phone links are refused: a link must be single-use. */
  nonces?: PhoneNonces;
  now?: () => Date;
}) {
  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    const body = req.method === "POST" ? await readBody(req) : undefined;
    /** 401 without a session, 403 below engineer; else the login. */
    const signedIn = async (): Promise<string | number> => {
      const who = whoIs ? await whoIs(req) : null;
      if (!who) return 401;
      return who.role && MAY_DECIDE.includes(who.role) ? who.login : 403;
    };
    const denied = (code: number) => send(res, code, { error: code === 401 ? "sign in first" : "needs the engineer role" });
    if (req.method === "POST" && body === undefined) return send(res, 400, { error: "bad json" });

    if (req.method === "POST" && path === "/api/approvals" && body) {
      const { decision } = body;
      let by = body.by;
      if ((decision !== "approved" && decision !== "rejected") || typeof by !== "string" || !by)
        return send(res, 400, { error: "missing decision or by" });
      let fixId = typeof body.fixId === "string" ? body.fixId : undefined;
      let proofId = typeof body.proofId === "string" ? body.proofId : undefined;
      let channel: Approval["channel"] = "app";
      if (body.channel === "phone" || body.link !== undefined) {
        channel = "phone";
        const check = key ? verifyPhoneLink(linkQuery(body.link), key, now) : { ok: false as const };
        if (!check.ok || !nonces) return send(res, 401, { error: "link expired or invalid" });
        fixId = check.fixId!; // trust the signed link, never the body
        proofId = check.proofId!;
        if (!(await nonces.consume(check.nonce!, { fixId, proofId, expires: check.expires! })))
          return send(res, 409, { error: "link already used" });
      } else {
        const who = await signedIn();
        if (typeof who === "number") return denied(who);
        by = who; // the session's login, never the body's
      }
      if (!fixId || !proofId) return send(res, 400, { error: "missing fixId or proofId" });
      const fix = await getFix(fixId);
      if (!fix) return send(res, 404, { error: "unknown fix" });
      const { approval, applied } = await approver.decide({ fix, proofId, decision, by: by as string, channel });
      return send(res, 200, { approval, applied });
    }

    if (req.method === "POST" && path === "/api/approvals/rollback" && body) {
      const who = await signedIn();
      if (typeof who === "number") return denied(who);
      const approval =
        getApproval && typeof body.approvalId === "string" ? await getApproval(body.approvalId) : undefined;
      const fix = typeof body.fixId === "string" ? await getFix(body.fixId) : undefined;
      if (!approval || !fix) return send(res, 404, { error: "not found" });
      return send(res, 200, { applied: await approver.rollback(approval, fix) });
    }

    return send(res, 404, { error: "not found" });
  };
}
