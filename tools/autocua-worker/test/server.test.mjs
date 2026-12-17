import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createWorker } from '../server.mjs';

const pidfile = join(mkdtempSync(join(tmpdir(), 'autocua-worker-')), 'slow.pid');
process.env.FAKE_AUTOCUA_PIDFILE = pidfile;
const TOKEN = 'test-token';
const server = createWorker({
  AUTOCUA_WORKER_TOKEN: TOKEN,
  AUTOCUA_ALLOWED_HOSTS: 'docs.example.com, Vendor.Example.com',
  AUTOCUA_BIN: fileURLToPath(new URL('./fake-autocua.mjs', import.meta.url)),
  AUTOCUA_WORKER_TIMEOUT_MS: '500',
});
let base;

before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  await server.doctor;
});
after(() => server.close());

const crawl = (body, token = TOKEN) =>
  fetch(`${base}/crawl`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test('health reports the doctor result', async () => {
  const res = await fetch(`${base}/health`);
  assert.deepEqual(await res.json(), { ok: true, autocua: true });
});

test('a crawl returns the parsed autocua JSON and passes the fixed flags', async () => {
  const res = await crawl({ task: 'find it', url: 'https://docs.example.com/changelog' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.deepEqual(body.url_visited, ['https://docs.example.com/changelog']);
  assert.equal(body.answer, 'args:--json --max-steps 15 --timeout 120 --task find it --url https://docs.example.com/changelog');
});

test('a failed task is 422 with the autocua JSON', async () => {
  const res = await crawl({ task: 'fail', url: 'https://vendor.example.com/' });
  assert.equal(res.status, 422);
  assert.equal((await res.json()).error, 'step cap reached');
});

test('a missing environment is 503', async () => {
  const res = await crawl({ task: 'env', url: 'https://docs.example.com/' });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'autocua environment missing' });
});

test('a bad or missing token is 401', async () => {
  assert.equal((await crawl({ task: 'x', url: 'https://docs.example.com/' }, 'wrong')).status, 401);
  const res = await fetch(`${base}/crawl`, { method: 'POST', body: '{}' });
  assert.equal(res.status, 401);
});

test('a host outside the allowlist is 403', async () => {
  for (const url of ['https://evil.example.com/', 'https://docs.example.com.evil.io/', 'https://x@evil.io/']) {
    assert.equal((await crawl({ task: 'x', url })).status, 403, url);
  }
  assert.equal((await crawl({ task: 'x', url: 'file:///etc/passwd' })).status, 400);
});

test('a second crawl while busy is 429, and the timeout kills the process', async () => {
  const slow = crawl({ task: 'slow', url: 'https://docs.example.com/' });
  for (let i = 0; i < 300 && !existsSync(pidfile); i++) await sleep(10);
  const busy = await crawl({ task: 'x', url: 'https://docs.example.com/' });
  assert.equal(busy.status, 429);
  assert.ok(busy.headers.get('retry-after'));
  const res = await slow;
  assert.equal(res.status, 504);
  assert.equal(alive(Number(readFileSync(pidfile, 'utf8'))), false);
  assert.equal((await crawl({ task: 'again', url: 'https://docs.example.com/' })).status, 200);
});

test('a NUL in the task is 400 and never holds the crawl slot', async () => {
  assert.equal((await crawl({ task: 'a\0b', url: 'https://docs.example.com/' })).status, 400);
  assert.equal((await crawl({ task: 'next', url: 'https://docs.example.com/' })).status, 200);
});
