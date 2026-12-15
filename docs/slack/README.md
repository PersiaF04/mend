# Mend's Slack app

Mend posts to Slack in three places: the **approval request** (before and after, the replay proof, and Approve or Reject buttons), the **new break alert**, and the **digest**. You set the channel per workspace in Settings → Notifications (`PUT /api/settings/notifications`).

## Install it in one step

1. Open <https://api.slack.com/apps?new_app=1> and choose **From an app manifest**.
2. Pick your Slack workspace, then paste [`manifest.yaml`](./manifest.yaml).
3. Before you click **Create**, change `mend.example.com` in `request_url` to your Mend host, the same value as `MEND_PUBLIC_URL`. On Vercel, that's the production domain.
4. Click **Install to Workspace** and allow it.
5. Copy two values into the deployment's environment. Never put them in git.

| Env var | Where in the Slack app settings |
|---|---|
| `SLACK_BOT_TOKEN` | OAuth & Permissions → Bot User OAuth Token (`xoxb-…`) |
| `SLACK_SIGNING_SECRET` | Basic Information → App Credentials → Signing Secret |

6. To post in a private channel, invite the bot there first with `/invite @Mend`. Public channels work without an invite, because the app has `chat:write.public`.

## What the app asks for

- **`chat:write`** posts messages as Mend.
- **`chat:write.public`** posts to a public channel the bot hasn't joined.
- **Interactivity** sends the Approve and Reject button presses to `POST /api/slack/interactions`. Mend checks Slack's signature over the raw body with `SLACK_SIGNING_SECRET` (`src/notify/slack/verify.ts`) before deciding anything.

> **Status (14 Dec):** the handler is `src/notify/slack/interactivity.ts`, but no server route mounts it yet (#299). The approver allowlist and replay guard are in #339. Until both land, approve in the app or on the phone page.

Mend never reads channel history and never asks for user scopes.

## Without Slack

Everything works without the app. Approvals fall back to the in-app Approve button and the phone page. Alerts and digests still go by email if recipients are set, and without `RESEND_API_KEY` they're a logged, redacted dry run.

## Keeping the manifests in step

`src/notify/slack/manifest.json` is the same app in JSON for scripts. `src/notify/slack/manifest.test.ts` fails if the two disagree on name, scopes or the interactivity path.
