# Security

Mend is designed so testing fixes never risks client data or leaks credentials.

## Secrets and credentials
- **Never in git:** all keys and tokens live in environment variables only (`.env.example` lists the names).
- **No client credentials in replay:** proofs run on recorded data in Mend's sandbox, never with live customer tokens.
- **Encrypted at rest:** stored platform API keys are encrypted before saving and never returned in API responses, logs, or error messages (only the last 4 characters are shown).

## Access and transport controls
- **Write endpoints:** shipping a change, approving fixes, and demo triggers require `MEND_TRIGGER_TOKEN`.
- **Failure webhooks:** incoming n8n Error Trigger calls are verified with `x-mend-webhook-secret` (`N8N_WEBHOOK_SECRET`).
- **Least-privilege database user:** connect MongoDB Atlas with a dedicated user granted only `readWrite` on the `mend` database.

<details><summary>Details</summary>
`src/crypto/envelope.ts` seals secrets with AES-256-GCM, a fresh 12-byte random IV per seal, associated data (`aad`) bound to the owner, and versioned keys (`MEND_ENCRYPTION_KEY`, `MEND_ENCRYPTION_KEY_VERSION`, `MEND_ENCRYPTION_KEYS_OLD`) for rotation.
</details>
