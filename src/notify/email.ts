/**
 * Email over plain HTTP (#370), to a Resend-compatible `POST /emails` API.
 * Without `RESEND_API_KEY` it dry-runs: nothing leaves the box, and a redacted
 * preview (masked addresses, trimmed body) is logged instead, so the demo never
 * depends on an email provider.
 */
export interface Email {
  to: string[];
  subject: string;
  text: string;
  html?: string;
  /** Sent as `Idempotency-Key`, so a retried digest isn't delivered twice. */
  idempotencyKey?: string;
}

export interface EmailDeps {
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  log?: (line: string) => void;
}

export interface EmailPreview { to: string[]; subject: string; text: string }
export type EmailResult = { status: "sent"; id: string } | { status: "dry-run"; preview: EmailPreview };

const DEFAULT_BASE = "https://api.resend.com";
const DEFAULT_FROM = "Mend <onboarding@resend.dev>";

/** "ops@northlight.example" → "o**@n*********.example": enough to recognise, not enough to harvest. */
export function maskAddress(addr: string): string {
  const [user = "", domain = ""] = addr.split("@");
  const dot = domain.lastIndexOf(".");
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : "";
  const mask = (s: string) => (s ? s[0] + "*".repeat(Math.max(1, s.length - 1)) : "*");
  return `${mask(user)}@${mask(host)}${tld}`;
}

const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** The loggable shape of an email: masked addresses everywhere, body flattened and trimmed to 160 chars. */
export function redact(email: Email): EmailPreview {
  const text = email.text.replace(EMAIL_RE, maskAddress).replace(/\s+/g, " ").trim();
  return { to: email.to.map(maskAddress), subject: email.subject.replace(EMAIL_RE, maskAddress), text: text.length > 160 ? `${text.slice(0, 159)}…` : text };
}

export async function sendEmail(email: Email, deps: EmailDeps = {}): Promise<EmailResult> {
  const env = deps.env ?? process.env;
  const log = deps.log ?? ((line: string) => console.log(line));
  if (email.to.length === 0) throw new Error("email has no recipients");
  const key = env.RESEND_API_KEY;
  if (!key) {
    const preview = redact(email);
    log(JSON.stringify({ level: "info", msg: "email dry-run (RESEND_API_KEY not set)", ...preview }));
    return { status: "dry-run", preview };
  }
  const base = (env.RESEND_BASE_URL || DEFAULT_BASE).replace(/\/+$/, "");
  const res = await (deps.fetch ?? fetch)(`${base}/emails`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      ...(email.idempotencyKey ? { "idempotency-key": email.idempotencyKey } : {}),
    },
    body: JSON.stringify({ from: env.MEND_EMAIL_FROM || DEFAULT_FROM, to: email.to, subject: email.subject, text: email.text, ...(email.html ? { html: email.html } : {}) }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`email provider answered ${res.status}`);
  const body = (await res.json().catch(() => ({}))) as { id?: unknown };
  return { status: "sent", id: typeof body.id === "string" ? body.id : "" };
}
