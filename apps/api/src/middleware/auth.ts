/** Bearer-token authentication: `Authorization: Bearer <session token>`. */
import { and, eq, gt } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../context";
import type { Db } from "../db/client";
import { sessions } from "../db/schema";
import { sha256 } from "../lib/crypto";
import { ApiError } from "../lib/errors";

/** Returns the live session for a token, or null. Also used by the WebSocket. */
export async function findSession(db: Db, token: string) {
  const [row] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())));
  return row ?? null;
}

export const requireAuth = (db: Db) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const token = c.req.header("Authorization")?.match(/^Bearer (.+)$/)?.[1];
    const session = token ? await findSession(db, token) : null;
    if (!session) throw new ApiError(401, "unauthorized", "Sign in required");
    c.set("userId", session.userId);
    c.set("tokenHash", session.tokenHash);
    await next();
  });
