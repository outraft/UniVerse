/** Token, code and password helpers (Web Crypto + Bun.password). */

export function sha256(input: string): string {
  return new Bun.CryptoHasher("sha256").update(input).digest("hex");
}

/** 256 bits of randomness, URL-safe. */
export function randomToken(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
}

/** Uniform 6-digit code (rejection sampling avoids modulo bias). */
export function randomCode(): string {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  do crypto.getRandomValues(buf);
  while (buf[0]! >= limit);
  return String(buf[0]! % 1_000_000).padStart(6, "0");
}

export const hashPassword = (password: string) => Bun.password.hash(password, "argon2id");
export const verifyPassword = (password: string, hash: string) => Bun.password.verify(password, hash);
