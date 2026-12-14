/**
 * Secret envelope for platform API keys (#149): AES-256-GCM, a fresh random
 * 12-byte IV per seal, and the key version stored beside the ciphertext so
 * keys can rotate. Plaintext is never logged, returned by the API or put in
 * an error message; callers show `last4()` only.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { SealedSecret } from "../core/types.ts";

export interface Keyring {
  current: number;
  keys: Map<number, Buffer>;
}

function decodeKey(b64: string, label: string): Buffer {
  const key = Buffer.from(b64.trim(), "base64");
  if (key.length !== 32) throw new Error(`${label} must be 32 bytes of base64 (openssl rand -base64 32)`);
  return key;
}

/**
 * Reads MEND_ENCRYPTION_KEY (the current key), MEND_ENCRYPTION_KEY_VERSION
 * (default 1) and, after a rotation, MEND_ENCRYPTION_KEYS_OLD ("1:<base64>,2:<base64>").
 */
export function keyringFromEnv(env: NodeJS.ProcessEnv = process.env): Keyring {
  if (!env.MEND_ENCRYPTION_KEY) throw new Error("MEND_ENCRYPTION_KEY is not set");
  const current = Number(env.MEND_ENCRYPTION_KEY_VERSION ?? 1);
  if (!Number.isInteger(current) || current < 1) throw new Error("MEND_ENCRYPTION_KEY_VERSION must be a positive integer");
  const keys = new Map<number, Buffer>();
  for (const entry of (env.MEND_ENCRYPTION_KEYS_OLD ?? "").split(",").filter(Boolean)) {
    const [v, b64] = entry.split(":");
    keys.set(Number(v), decodeKey(b64 ?? "", `MEND_ENCRYPTION_KEYS_OLD v${v}`));
  }
  keys.set(current, decodeKey(env.MEND_ENCRYPTION_KEY, "MEND_ENCRYPTION_KEY"));
  return { current, keys };
}

/** Encrypts with the current key. `aad` binds the envelope to its owner (e.g. the connection id). */
export function seal(plaintext: string, ring: Keyring, aad = ""): SealedSecret {
  const key = ring.keys.get(ring.current);
  if (!key) throw new Error(`no key for version ${ring.current}`);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(aad));
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return { v: ring.current, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") };
}

/** Decrypts with the key the envelope names; throws a plaintext-free error if it was tampered with. */
export function open(sealed: SealedSecret, ring: Keyring, aad = ""): string {
  const key = ring.keys.get(sealed.v);
  if (!key) throw new Error(`no key for version ${sealed.v}`);
  try {
    const tag = Buffer.from(sealed.tag, "base64");
    if (tag.length !== 16) throw new Error("short tag"); // a truncated GCM tag is forgeable (#400)
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(sealed.iv, "base64"), { authTagLength: 16 }).setAAD(Buffer.from(aad));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(Buffer.from(sealed.data, "base64")), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("secret could not be decrypted (wrong key or tampered)");
  }
}

/** True when the envelope was sealed with an older key and should be re-sealed. */
export const needsRotation = (sealed: SealedSecret, ring: Keyring): boolean => sealed.v !== ring.current;

/** The only part of a secret the API ever shows. */
export const last4 = (secret: string): string => secret.slice(-4);
