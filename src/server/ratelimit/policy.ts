/**
 * Which routes are limited, and how hard (#349). Defaults are generous so a room of
 * phones behind one venue IP never trips them; each is overridable from env as
 * `MEND_RL_<NAME>=<perIp>/<perSession>/<windowSeconds>` (0 turns that half off).
 */
export interface Policy {
  name: string;
  method?: string;
  pattern: RegExp;
  perIp: number;
  perSession: number;
  windowSec: number;
}

const DEFAULTS: Policy[] = [
  { name: "signin", method: "GET", pattern: /^\/api\/auth\/github\/start$/, perIp: 60, perSession: 0, windowSec: 60 },
  { name: "oauth_callback", method: "GET", pattern: /^\/api\/auth\/github\/callback$/, perIp: 60, perSession: 0, windowSec: 60 },
  { name: "demo_signin", method: "POST", pattern: /^\/api\/auth\/demo$/, perIp: 120, perSession: 0, windowSec: 60 },
  { name: "ingest", method: "POST", pattern: /^\/api\/ingest(\/|$)/, perIp: 600, perSession: 0, windowSec: 60 },
  { name: "approve", method: "POST", pattern: /^\/api\/(approvals(\/rollback)?|incidents\/[\w.-]+\/decision)$/, perIp: 120, perSession: 30, windowSec: 60 },
  { name: "share", pattern: /^\/api\/share(\/|$)/, perIp: 240, perSession: 0, windowSec: 60 },
  { name: "test_connection", method: "POST", pattern: /^\/api\/connections\/[\w-]+\/test$/, perIp: 60, perSession: 20, windowSec: 60 },
];

/** Never limited: load balancers and uptime checks poll these. */
const EXEMPT = /^\/(api\/)?(healthz|readyz|version)$/;

function fromEnv(p: Policy, env: NodeJS.ProcessEnv): Policy {
  const raw = env[`MEND_RL_${p.name.toUpperCase()}`];
  const parts = raw?.split("/").map((s) => (s.trim() === "" ? NaN : Number(s)));
  if (!parts || parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0) || parts[2]! < 1) return p;
  return { ...p, perIp: parts[0]!, perSession: parts[1]!, windowSec: parts[2]! };
}

export function policies(env: NodeJS.ProcessEnv = process.env): Policy[] {
  return DEFAULTS.map((p) => fromEnv(p, env));
}

/** The policy for this request, or undefined when it isn't limited. */
export function match(list: Policy[], method: string | undefined, path: string): Policy | undefined {
  if (EXEMPT.test(path)) return undefined;
  return list.find((p) => (!p.method || p.method === method) && p.pattern.test(path));
}
