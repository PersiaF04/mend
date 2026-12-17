# autocua-worker

AutoCua needs Chrome and a model key, so it can't run in Vercel's functions. This worker runs the
`autocua` CLI on a machine that can, and Mend calls it over HTTPS (#950). Dependency-free Node 22.

## Install AutoCua

```bash
git clone https://github.com/PersiaF04/harmony && pipx install ./harmony/tools/autocua
autocua doctor --json   # package, chrome and the model key must all be ok
```

Install Google Chrome yourself and put the provider key (`ANTHROPIC_API_KEY`, or the one for your
`--provider`) in the environment.

## Run

```bash
export AUTOCUA_WORKER_TOKEN=...            # long random secret, shared with Mend
export AUTOCUA_ALLOWED_HOSTS=docs.example.com,vendor.example.com
node tools/autocua-worker/server.mjs       # listens on 127.0.0.1:PORT, default 8790
cloudflared tunnel --url http://localhost:8790
```

| Env var | Meaning |
| --- | --- |
| `AUTOCUA_WORKER_TOKEN` | Required. Bearer token for `POST /crawl`, compared in constant time. |
| `AUTOCUA_ALLOWED_HOSTS` | Required, comma list. Any other host gets 403 and is never crawled. |
| `PORT` | Default 8790. |
| `HOST` | Default `127.0.0.1`, so the token only arrives through the tunnel; never expose plain HTTP. |
| `AUTOCUA_BIN` | Default `autocua`; a `.js`/`.mjs` path runs under Node (the tests' fake). |
| `AUTOCUA_WORKER_TIMEOUT_MS` | Default 125000; the crawl's process tree is killed after it. |

In Mend, set `AUTOCUA_URL` to the tunnel's `https://...trycloudflare.com` URL and `AUTOCUA_TOKEN` to
the same value as `AUTOCUA_WORKER_TOKEN`.

## API

- `GET /health` → `{ ok: true, autocua }`, where `autocua` is whether `autocua doctor --json` passed
  at start (`null` while it runs).
- `POST /crawl` with `{ task, url }` and `authorization: Bearer <token>` runs
  `autocua crawl --json --max-steps 15 --timeout 120 --task <task> --url <url>`, one at a time.

| Status | When |
| --- | --- |
| 200 | autocua's JSON `{ ok, answer, url_visited, steps, duration_s, recording?, error? }` |
| 400 / 401 / 403 | bad body, url or a NUL in `task` / bad token / host not allowed |
| 413 | body over 16 KB |
| 422 | the task failed (exit 1); body is autocua's JSON |
| 429 | a crawl is already running; `retry-after` says when to try again |
| 502 / 503 / 504 | unexpected exit / `{ error: "autocua environment missing" }` (exit 3) / timed out |

The process tree is also killed when the client disconnects. Request bodies, tokens and env values
are never logged.

## Tests

`node --test tools/autocua-worker/test/` (also part of `npm test`) runs against a fake `autocua`.
