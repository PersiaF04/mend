# Approvals

Mend is change control, not self-healing: it **never auto-applies** a fix. Every change waits for a person to review the before/after diff and green proof, then approve or reject it.

## Where you approve
- **Slack:** click Approve or Reject directly on the notification card showing the before/after summary.
- **Web app:** review the full proof and approve in Mend's UI (also the backup if Slack is unavailable).
- **Phone link:** open a short signed approval link (`/approve` or `/a`) to review and sign off from mobile.

## Guardrails
- **Expiry:** stale approval requests expire (30 minutes by default) so old decisions cannot apply unexpectedly.
- **Two-person rule:** high-impact clients can require two different people to approve before a fix deploys; one person can always reject immediately.
- **Rollback and audit:** every decision is logged with who approved, when, and where; approved fixes can be rolled back to their recorded before-state and are saved to memory for future breaks.

<details><summary>Details</summary>
`src/approve/approve.ts` writes `approvals` and only invokes platform appliers on `"approved"`. `quorum.ts` enforces two distinct approvers, `expiry.ts` enforces `DEFAULT_WINDOW_MS` (30 min), and `phoneLink.ts` signs mobile links with HMAC-SHA256 (15-min TTL).
</details>
