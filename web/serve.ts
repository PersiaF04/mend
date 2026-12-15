// Serves the built app (web/dist, run `npm run build -w web` first) for the demo (#1): files by
// path, any other page path -> index.html so the React routes load, and prints the LAN URL the
// on-screen QR encodes so a phone on the same network can open /ship. /api/* proxies to
// MEND_API_URL so pages stay same-origin; POSTs get MEND_TRIGGER_TOKEN injected so the secret
// never reaches a phone page.
import { createServer, request, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("dist/", import.meta.url));
const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
function proxy(apiBase: string, triggerToken: string, req: IncomingMessage, res: ServerResponse): void {
  if (!apiBase) {
    res.writeHead(502).end("MEND_API_URL is not set");
    return;
  }
  const headers = { ...req.headers, host: new URL(apiBase).host };
  if (req.method === "POST" && triggerToken) headers.authorization = `Bearer ${triggerToken}`;
  const up = request(new URL(req.url ?? "/", apiBase), { method: req.method, headers }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  up.on("error", () => res.writeHead(502).end("api unreachable"));
  req.pipe(up);
}

export function makeHandler({ apiBase = process.env.MEND_API_URL ?? "", triggerToken = process.env.MEND_TRIGGER_TOKEN ?? "" } = {}) {
  return function handler(req: IncomingMessage, res: ServerResponse): void {
    if ((req.url ?? "").startsWith("/api/")) return proxy(apiBase, triggerToken, req, res);
    let raw: string;
    try {
      raw = decodeURIComponent((req.url ?? "/").split("?")[0]);
    } catch {
      res.writeHead(400).end();
      return;
    }
    const rel = extname(raw) ? raw.replace(/^([/\\])+/, "") : "index.html"; // SPA fallback
    const file = resolve(root, rel);
    if (!file.startsWith(root)) {
      res.writeHead(403).end();
      return;
    }
    const type = types[extname(file)];
    if (!type) {
      res.writeHead(404).end("not found");
      return;
    }
    readFile(file).then(
      (body) => res.writeHead(200, { "content-type": type }).end(body),
      () => res.writeHead(404).end("not found"),
    );
  };
}

export function lanAddress(port: number): string {
  for (const addrs of Object.values(networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family === "IPv4" && !a.internal) return `http://${a.address}:${port}`;
    }
  }
  return `http://localhost:${port}`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8020);
  createServer(makeHandler()).listen(port, "0.0.0.0", () => {
    console.log(`Mend UI: http://localhost:${port}`);
    console.log(`Phone on the same network (the QR encodes this): ${lanAddress(port)}/ship`);
  });
}
