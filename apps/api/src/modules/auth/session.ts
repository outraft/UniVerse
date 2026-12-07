/** Creates login sessions. */
import type { Db } from "../../db/client";
import { sessions } from "../../db/schema";
import { randomToken, sha256 } from "../../lib/crypto";

const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

export async function createSession(db: Db, userId: number) {
  const token = randomToken(); // returned once to the client; only its hash is kept
  const expiresAt = new Date(Date.now() + SESSION_MS);
  await db.insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt });
  return { token, expiresAt: expiresAt.toISOString() };
}
