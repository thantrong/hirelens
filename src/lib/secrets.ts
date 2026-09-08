// ============================================================================
// Secret encryption at rest (AES-256-GCM) for SystemSetting values.
// Plaintext secrets (API keys, OAuth) are NEVER persisted; they are encrypted
// before DB write and decrypted only server-side at resolution time.
//
// Key material: SECRETS_KEY (64 hex chars = 32 bytes). If absent, a key is
// derived from AUTH_SECRET (SHA-256) so the feature works out of the box for
// demos; production should set SECRETS_KEY explicitly and treat it like a
// password: losing it makes stored secrets unrecoverable (re-enter them).
//
// Ciphertext format: "v1:<base64 iv>:<base64 authTag>:<base64 ciphertext>".
// Tamper/decrypt failure -> null (treated as unconfigured), never throws.
// ============================================================================
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const PREFIX = "v1";

export class SecretsKeyError extends Error {
  constructor() {
    super("SECRETS_KEY_UNAVAILABLE");
    this.name = "SecretsKeyError";
  }
}

function resolveKeyMaterial(): Buffer {
  const explicit = process.env.SECRETS_KEY?.trim();
  if (explicit) {
    if (/^[0-9a-fA-F]{64}$/.test(explicit)) return Buffer.from(explicit, "hex");
    throw new SecretsKeyError();
  }
  const authSecret = process.env.AUTH_SECRET?.trim();
  if (!authSecret) throw new SecretsKeyError();
  // Domain-separated derivation for demo convenience (documented in .env.example).
  return createHash("sha256")
    .update(`hirelens-system-settings:${authSecret}`)
    .digest();
}

export function isDedicatedSecretsKeyConfigured(): boolean {
  const explicit = process.env.SECRETS_KEY?.trim();
  return typeof explicit === "string" && /^[0-9a-fA-F]{64}$/.test(explicit);
}

export function encryptSecret(plaintext: string): string {
  const key = resolveKeyMaterial();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    PREFIX,
    iv.toString("base64"),
    tag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

export function decryptSecret(stored: string): string | null {
  const parts = stored.split(":");
  if (parts.length !== 4 || parts[0] !== PREFIX) return null;
  let key: Buffer;
  try {
    key = resolveKeyMaterial();
  } catch {
    return null;
  }
  try {
    const iv = Buffer.from(parts[1], "base64");
    const tag = Buffer.from(parts[2], "base64");
    const data = Buffer.from(parts[3], "base64");
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString(
      "utf8",
    );
  } catch {
    // Wrong key or tampered value: treat as unconfigured, never leak details.
    return null;
  }
}

// Hien thi an toan cho UI: giu 4 ky tu dau + do dai, khong bao gio full secret.
export function maskSecret(plaintext: string): string {
  if (plaintext.length <= 4) return "••••";
  return `${plaintext.slice(0, 4)}••••`;
}
