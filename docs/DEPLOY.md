# Deploying Mend on Vercel

Mend is one Vercel project. `web/` is served as static files, and `api/` runs as Vercel Functions (Node, Fluid compute, region `cdg1` next to Atlas Paris). There's no always-on server, and every piece of state lives in MongoDB Atlas (#88). `vercel.json` holds the setup, so there's nothing to tick in the dashboard.

## 1. Import the repo (once)
1. Go to vercel.com → **Add New → Project** and import `PersiaF04/mend` on the Hobby plan.
2. Leave Framework Preset as **Other**, Root Directory as `./` and the Build and Output settings as they are (`vercel.json` sets them).
3. Only `main` deploys. Lane branches get no preview deploys, and commits that don't touch `web/`, `src/`, `api/`, `vercel.json` or `package*.json` skip the build.

## 2. Connect Atlas
Pick one:
- **A. Your existing M0 cluster (recommended; it already has the seed data and search indexes).** In Atlas → Network Access, add `0.0.0.0/0`, because Vercel Functions have no fixed IPs. Use a database user with a long random password (`openssl rand -base64 24`) and only `readWrite` on `mend`. Paste its connection string as `MONGODB_URI` in step 3.
- **B. The MongoDB Atlas integration** from the Vercel Marketplace (Project → Storage → MongoDB Atlas). It creates a cluster and sets `MONGODB_URI` for you. Seed it afterwards with `MONGODB_URI=… npm run seed` from your laptop.

## 3. Environment variables
Go to Project → Settings → Environment Variables and add these for Production. Add the **names only** here; the values never go in git.

| Name | What |
|---|---|
| `MONGODB_URI` | Atlas connection string (set automatically by option B) |
| `VOYAGE_API_KEY` | Atlas Model API key (Voyage via `https://ai.mongodb.com/v1`) |
| `ANTHROPIC_API_KEY` | optional; without it, fixes come from the rule-based drafts |
| `MEND_TRIGGER_TOKEN` | protects shipping a change, approvals and the demo routes |
| `N8N_WEBHOOK_SECRET` | the n8n Error Trigger sends it in a header |
| `MEND_PHONE_LINK_KEY` | optional; signs the phone-approve links `POST /api/approvals/phone` accepts (unset: closed) |
| `MEND_SESSION_SECRET` | signs the session cookie; 32+ characters. Unset, every signed-in route (and the demo sign-in) answers 503 `auth_not_configured` |
| `MEND_ENCRYPTION_KEY` | encrypts connection secrets (AES-256-GCM); 32 bytes of base64 |
| `GITHUB_CLIENT_ID` | the GitHub OAuth app's client id; Sign in with GitHub shows only when both GitHub names are set |
| `GITHUB_CLIENT_SECRET` | the GitHub OAuth app's client secret |
| `MEND_PUBLIC_URL` | optional; the app's public origin (`https://<your-app>.vercel.app`), used in share and undo links and as the CORS origin |

Generate each of the two tokens with `openssl rand -hex 32` and keep a copy in your password manager. Then redeploy (Deployments → ⋯ → Redeploy) so the functions pick them up.

### Sign-in and secrets
- **Session:** `MEND_SESSION_SECRET=$(openssl rand -hex 32)`. The cookie is httpOnly, signed with HMAC and `SameSite=Lax`. Rotating the secret signs everyone out.
- **Connection secrets:** `MEND_ENCRYPTION_KEY=$(openssl rand -base64 32)`. To rotate, move the old key to `MEND_ENCRYPTION_KEYS_OLD` as `1:<old base64>`, set the new key and `MEND_ENCRYPTION_KEY_VERSION=2`, then redeploy. Old secrets still decrypt. Losing the key loses every saved connection secret.
- **Sign in with GitHub:** in GitHub, go to Settings → Developer settings → OAuth Apps → New. Set the homepage to `https://<your-app>.vercel.app` and the callback to `https://<your-app>.vercel.app/api/auth/github/callback`. Paste the client id and secret into `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. Until both are set, only the demo sign-in shows.
- **Demo sign-in:** `POST /api/auth/demo` signs in to the seeded demo workspace for 8 hours, and seeds it on a fresh Atlas. `MEND_DEMO_SIGNIN=0` turns it off.

## 4. n8n Error Trigger → Mend
In n8n cloud:
1. Create a workflow called **"Mend: report failures"** with an **Error Trigger** node feeding an **HTTP Request** node:
   - Method `POST`, URL `https://<your-app>.vercel.app/api/ingest/n8n`
   - Authentication: Generic → **Header Auth** credential, with name `x-mend-webhook-secret` and value set to the `N8N_WEBHOOK_SECRET` value
   - Body: JSON, `{{ $json }}` (the execution id, URL, error and workflow)
2. Save it and activate it.
3. Open the demo workflow (`3uYBw1cQvJGTzd5G`) → Settings → **Error workflow** and choose "Mend: report failures".
4. Test it by sending the Basil-shaped event. A new failure should appear in Atlas `runs` and `failures`.

## 5. Check it
```sh
curl -s https://<your-app>.vercel.app/healthz       # {"ok":true}
curl -s https://<your-app>.vercel.app/readyz        # {"ok":true} means Atlas is reachable
curl -s https://<your-app>.vercel.app/api/version   # version and git sha
```

## Rollback
```sh
npx vercel rollback            # production goes back to the previous deployment
npx vercel rollback <url>      # or to a specific earlier deployment
```
You can also do it in the dashboard: Deployments → pick a good one → ⋯ → **Instant Rollback**. This takes seconds and doesn't rebuild. On Hobby, you can only roll back to the previous production deployment.

## Stage checklist
- [ ] **URL:** `https://<your-app>.vercel.app` opens on the laptop, and `/readyz` returns `{"ok":true}`.
- [ ] **Demo sign-in:** in a private window, open the URL and choose "Try the demo workspace". It should land signed in, with the seeded clients showing. If it shows 503 `auth_not_configured`, `MEND_SESSION_SECRET` is missing.
- [ ] **Warm-up:** open the URL and `/api/impacts` once, 5 minutes before going on.
- [ ] **QR page:** `/map` shows the QR. It encodes `https://<your-app>.vercel.app/s` (the "Ship the Stripe change" page). Scan it with a second phone on mobile data, not the venue wifi.
- [ ] **Phone approve:** the Slack button opens `/approve?…`; `/a?…` is the short form. Approve once in rehearsal and check the record in `approvals`.
- [ ] **Live updates:** keep `/api/events` open in a tab and ship the change. The tab should show `flagged` frames within seconds.
- [ ] **Offline fallback:** on the laptop, `npm run demo -- --offline` (recorded, with no network). Keep the 90-second MP4 open in another window, and switch within 10 s if `/readyz` fails.
- [ ] **Hotspot:** keep the phone hotspot on and the laptop already paired to it.
