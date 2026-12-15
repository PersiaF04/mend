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
      const def = fix.patchedDefinition as { id?: string; name?: string; nodes?: unknown; connections?: unknown; settings?: unknown };
      // A Make or Zapier fix is not this applier's to PUT.
      if (!Array.isArray(def.nodes) || !def.connections) return { platform: "n8n", ok: true, detail: "not an n8n workflow; nothing to apply" };
      // The definition's own id is n8n's (Mend's workflowId is not), and the public API rejects read-only fields.
      const id = def.id ?? fix.workflowId;
      let res: Response;
      try {
        res = await doFetch(`${opts.baseUrl.replace(/\/+$/, "")}/api/v1/workflows/${encodeURIComponent(id)}`, {
          method: "PUT",
          headers: { "X-N8N-API-KEY": opts.apiKey, "content-type": "application/json" },
          body: JSON.stringify({ name: def.name, nodes: def.nodes, connections: def.connections, settings: def.settings ?? {} }),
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
 * One applier per platform. n8n is real only when N8N_API_URL (or N8N_URL) and N8N_API_KEY are set;
 * with no keys the result is honest fakes all the way down — recorded by
 * default is the point.
 */
export function platformAppliers(env: { N8N_API_URL?: string; N8N_URL?: string; N8N_API_KEY?: string } = {}): FixApplier[] {
  const baseUrl = env.N8N_API_URL || env.N8N_URL;
  const n8n =
    baseUrl && env.N8N_API_KEY
      ? n8nApplier({ baseUrl, apiKey: env.N8N_API_KEY })
      : recordedApplier("n8n");
  return [n8n, recordedApplier("make"), recordedApplier("zapier")];
}
