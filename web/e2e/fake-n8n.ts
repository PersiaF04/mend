/** A fake n8n public API, in-process: GETs the live-demo workflow, PUTs the
 * patched definition back when Mend applies the approved fix, and reports a
 * recent execution so /api/stage/status has a next run to count down to. */
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export async function startFakeN8n(port = 5678): Promise<{ close: () => void; wasPatched: () => boolean }> {
  const baseline = JSON.parse(
    readFileSync(fileURLToPath(new URL("../../fixtures/live-demo/renewal-alerts.n8n.json", import.meta.url)), "utf8"),
  ) as Record<string, unknown>;
  const defs = new Map<string, Record<string, unknown>>();
  const server: Server = createServer(async (req, res) => {
    const u = new URL(req.url ?? "/", "http://fake-n8n");
    const send = (s: number, b: unknown) => void res.writeHead(s, { "content-type": "application/json" }).end(JSON.stringify(b));
    const m = /^\/api\/v1\/workflows\/([\w-]+)$/.exec(u.pathname);
    if (req.method === "GET" && m) return send(200, { ...baseline, ...(defs.get(m[1]) ?? {}), id: m[1] });
    if (req.method === "PUT" && m) {
      let raw = "";
      for await (const c of req) raw += c;
      defs.set(m[1], JSON.parse(raw));
      return send(200, { ...baseline, ...defs.get(m[1]), id: m[1] });
    }
    if (req.method === "GET" && u.pathname === "/api/v1/executions")
      return send(200, { data: [{ startedAt: new Date(Date.now() - 20_000).toISOString() }] });
    send(404, { error: "not found" });
  });
  await new Promise<void>((ok) => server.listen(port, "127.0.0.1", ok));
  return { close: () => server.close(), wasPatched: () => defs.size > 0 };
}
