import { test } from "node:test";
import assert from "node:assert/strict";
import { maskAddress, sendEmail, type Email } from "./email.ts";

const email: Email = { to: ["ops@northlight.example"], subject: "Mend weekly digest", text: "3 changes caught.\nReply to persia@mend.example with questions." };

test("maskAddress keeps the first letters and the TLD only", () => {
  assert.equal(maskAddress("ops@northlight.example"), "o**@n*********.example");
  assert.equal(maskAddress("a@b.co"), "a*@b*.co");
});

test("without RESEND_API_KEY it dry-runs, logs a redacted preview and calls nothing", async () => {
  const lines: string[] = [];
  const fetch = (() => assert.fail("must not call out")) as unknown as typeof globalThis.fetch;
  const r = await sendEmail({ ...email, text: email.text + " " + "x".repeat(300) }, { env: {}, fetch, log: (l) => lines.push(l) });
  assert.equal(r.status, "dry-run");
  assert.equal(lines.length, 1);
  assert.doesNotMatch(lines[0] ?? "", /ops@northlight|persia@mend/);
  assert.match(lines[0] ?? "", /o\*\*@n\*+\.example/);
  if (r.status === "dry-run") assert.ok(r.preview.text.length <= 160);
});

test("with a key it POSTs to /emails with bearer auth, from, and the idempotency key", async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const fetch = (async (url: string, init: RequestInit) => ((seen = { url, init }), new Response(JSON.stringify({ id: "em_1" }), { status: 200 }))) as unknown as typeof globalThis.fetch;
  const env = { RESEND_API_KEY: "re_test", RESEND_BASE_URL: "https://mail.test/", MEND_EMAIL_FROM: "Mend <mend@northlight.example>" };
  const r = await sendEmail({ ...email, idempotencyKey: "digest:ws-1:2026-12-14" }, { env, fetch });
  assert.deepEqual(r, { status: "sent", id: "em_1" });
  assert.equal(seen?.url, "https://mail.test/emails");
  const headers = seen?.init.headers as Record<string, string>;
  assert.equal(headers.authorization, "Bearer re_test");
  assert.equal(headers["idempotency-key"], "digest:ws-1:2026-12-14");
  const body = JSON.parse(String(seen?.init.body));
  assert.deepEqual([body.from, body.to, body.subject], ["Mend <mend@northlight.example>", ["ops@northlight.example"], "Mend weekly digest"]);
});

test("a provider error throws without echoing the key; no recipients is refused", async () => {
  const fetch = (async () => new Response("nope", { status: 422 })) as unknown as typeof globalThis.fetch;
  await assert.rejects(sendEmail(email, { env: { RESEND_API_KEY: "re_secret" }, fetch }), (e: Error) => e.message === "email provider answered 422");
  await assert.rejects(sendEmail({ ...email, to: [] }, { env: {} }), /no recipients/);
});
