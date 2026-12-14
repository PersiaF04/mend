/**
 * Platform appliers: the real-shape n8n applier, which PUTs the fix's patched
 * workflow definition, and recorded fakes for Make and Zapier.
 *
 * Credentials are injected by the caller — no URL or key is ever a literal in
 * lane code, and without them every platform falls back to an honest recorded
 * apply (the demo path). The n8n applier is exercised only against recorded
 * responses: tests inject a fake `fetchImpl` and nothing real is called.
 */
import type { Fix, Platform } from "../core/types.ts";
import type { ApplyResult, FixApplier } from "./ports.ts";

/** Real-shape n8n applier. Never throws — every failure is an ApplyResult. */
export function n8nApplier(opts: { baseUrl: string; apiKey: string; fetchImpl?: typeof fetch }): FixApplier {
  const doFetch = opts.fetchImpl ?? fetch;
  const fail = (detail: string): ApplyResult => ({ platform: "n8n", ok: false, detail });
  return {
    platform: "n8n",
    async apply(fix: Fix): Promise<ApplyResult> {
      if (fix.patchedDefinition === undefined) return fail("no patched definition to PUT");
      let res: Response;
      try {
        res = await doFetch(`${opts.baseUrl}/api/v1/workflows/${encodeURIComponent(fix.workflowId)}`, {
          method: "PUT",
          headers: { "X-N8N-API-KEY": opts.apiKey, "content-type": "application/json" },
          body: JSON.stringify(fix.patchedDefinition),
        });
      } catch {
        return fail("n8n unreachable");
      }
      if (!res.ok) return fail(`n8n answered ${res.status}`);
      return { platform: "n8n", ok: true };
    },
  };
}

/** Recorded fake for the demo: reports the apply, plays nothing on the platform. */
export function recordedApplier(platform: Platform, note = "recorded apply (fixture)"): FixApplier {
  return {
    platform,
    async apply(): Promise<ApplyResult> {
      return { platform, ok: true, detail: note };
    },
  };
}

/**
 * One applier per platform. n8n is real only when both env vars are present;
 * with no keys the result is honest fakes all the way down — recorded by
 * default is the point.
 */
export function platformAppliers(env: { N8N_URL?: string; N8N_API_KEY?: string } = {}): FixApplier[] {
  const n8n =
    env.N8N_URL && env.N8N_API_KEY
      ? n8nApplier({ baseUrl: env.N8N_URL, apiKey: env.N8N_API_KEY })
      : recordedApplier("n8n");
  return [n8n, recordedApplier("make"), recordedApplier("zapier")];
}
