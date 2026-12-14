// Serves web/ statically for the demo (#1): / -> index.html, and prints the LAN URL the
// on-screen QR encodes so a phone on the same network can open ship.html.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const types: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8" };

export function handler(req: IncomingMessage, res: ServerResponse): void {
  let path: string;
  try {
    path = normalize(decodeURIComponent((req.url ?? "/").split("?")[0]));
  } catch {
    res.writeHead(400).end();
    return;
  }
  const file = join(root, path === "\\" || path === "/" ? "index.html" : path.replace(/^([/\\])+/, ""));
  if (!file.startsWith(root)) {
    res.writeHead(403).end();
    return;
  }
  readFile(file).then(
    (body) => res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(body),
    () => res.writeHead(404).end("not found"),
  );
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
  createServer(handler).listen(port, "0.0.0.0", () => {
    console.log(`Mend UI: http://localhost:${port}`);
    console.log(`Phone on the same network (the QR encodes this): ${lanAddress(port)}/ship.html`);
  });
}
