// AutoCua worker (#950): runs the `autocua` CLI behind a bearer token and a host allowlist,
// one crawl at a time. Dependency-free Node 22. Never logs request bodies, tokens or env values.
import { spawn, spawnSync } from 'node:child_process';
import { timingSafeEqual, createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const MAX_BODY = 16 * 1024;

/** Runs `autocua <args>`; a .js/.mjs AUTOCUA_BIN runs under this Node (the tests' fake). */
function run(bin, args, opts = {}) {
  const script = /\.m?js$/.test(bin);
  return spawn(script ? process.execPath : bin, script ? [bin, ...args] : args, {
    stdio: ['ignore', 'pipe', 'ignore'],
    detached: process.platform !== 'win32',
    windowsHide: true,
    ...opts,
  });
}

function killTree(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    else process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

function collect(child) {
  return new Promise((resolve) => {
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (out += d));
    child.on('error', () => resolve({ code: null, out }));
    child.on('close', (code) => resolve({ code, out }));
  });
}

const sameToken = (a, b) =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (d) => {
      size += d.length;
      if (size > MAX_BODY) {
        req.removeAllListeners('data').resume();
        reject(new Error('too large'));
      } else chunks.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Builds the worker from `env`; call `.listen()` on the returned server. */
export function createWorker(env = process.env) {
  const token = env.AUTOCUA_WORKER_TOKEN;
  const hosts = (env.AUTOCUA_ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  if (!token) throw new Error('AUTOCUA_WORKER_TOKEN is required');
  if (hosts.length === 0) throw new Error('AUTOCUA_ALLOWED_HOSTS is required');
  const bin = env.AUTOCUA_BIN || 'autocua';
  const timeoutMs = Number(env.AUTOCUA_WORKER_TIMEOUT_MS) || 125_000;
  let doctorOk = null;
  let busy = false;

  const doctor = collect(run(bin, ['doctor', '--json'])).then(({ code, out }) => {
    doctorOk = code === 0 && parseJson(out)?.ok === true;
  });

  async function crawl(req, res) {
    const auth = req.headers.authorization ?? '';
    if (!auth.startsWith('Bearer ') || !sameToken(auth.slice(7), token)) {
      return send(res, 401, { error: 'unauthorized' });
    }
    let body;
    try {
      body = parseJson(await readBody(req));
    } catch {
      return send(res, 413, { error: 'body too large' });
    }
    const { task, url } = body ?? {};
    if (typeof task !== 'string' || !task.trim() || task.includes('\0') || typeof url !== 'string') {
      return send(res, 400, { error: 'task and url are required strings' });
    }
    let host;
    try {
      const u = new URL(url);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('scheme');
      host = u.hostname.toLowerCase();
    } catch {
      return send(res, 400, { error: 'url is not a valid http(s) URL' });
    }
    if (!hosts.includes(host)) return send(res, 403, { error: 'host not allowed' });
    if (busy) return send(res, 429, { error: 'busy' }, { 'retry-after': '30' });

    busy = true;
    let code, out, timedOut = false;
    try {
      const args = ['crawl', '--json', '--max-steps', '15', '--timeout', '120', '--task', task, '--url', url];
      const child = run(bin, args);
      const timer = setTimeout(() => ((timedOut = true), killTree(child)), timeoutMs);
      const onClose = () => killTree(child);
      res.on('close', onClose);
      ({ code, out } = await collect(child));
      clearTimeout(timer);
      res.off('close', onClose);
    } finally {
      busy = false;
    }
    if (res.destroyed) return;
    if (timedOut) return send(res, 504, { error: 'autocua timed out' });
    if (code === 3) return send(res, 503, { error: 'autocua environment missing' });
    const result = parseJson(out);
    if (code === 0 && result) return send(res, 200, result);
    if (code === 1 && result) return send(res, 422, result);
    return send(res, 502, { error: `autocua failed (exit ${code})` });
  }

  const server = createServer((req, res) => {
    const path = (req.url ?? '').split('?')[0];
    if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true, autocua: doctorOk });
    if (req.method === 'POST' && path === '/crawl') {
      return crawl(req, res).catch(() => !res.headersSent && send(res, 500, { error: 'internal error' }));
    }
    send(res, 404, { error: 'not found' });
  });
  server.doctor = doctor;
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // Loopback by default: the tunnel (or a TLS proxy) is the only way in, so the token never crosses plain HTTP.
  const port = Number(process.env.PORT) || 8790;
  const host = process.env.HOST || '127.0.0.1';
  createWorker().listen(port, host, () => console.log(`autocua-worker listening on ${host}:${port}`));
}
