// Stands in for the `autocua` CLI in tests: the task picks the behaviour. No network, no Chrome.
import { writeFileSync } from 'node:fs';

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'doctor') {
  console.log(JSON.stringify({ ok: true, checks: [] }));
  process.exit(0);
}
const task = rest[rest.indexOf('--task') + 1];
const url = rest[rest.indexOf('--url') + 1];
const result = { ok: true, answer: `args:${rest.join(' ')}`, url_visited: [url], steps: 2, duration_s: 1.5, recording: null };

if (task === 'fail') {
  console.log(JSON.stringify({ ...result, ok: false, answer: null, error: 'step cap reached' }));
  process.exit(1);
} else if (task === 'env') {
  process.exit(3);
} else if (task === 'slow') {
  if (process.env.FAKE_AUTOCUA_PIDFILE) writeFileSync(process.env.FAKE_AUTOCUA_PIDFILE, String(process.pid));
  setInterval(() => {}, 1000);
} else {
  console.log(JSON.stringify(result));
}
