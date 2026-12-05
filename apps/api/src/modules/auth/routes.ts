/** /auth : register -> emailed code -> verify (first session) ; login ; logout. */
import { and, eq, lt, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { LIMITS, type Session } from "@universe/shared";
import type { AppEnv, Deps } from "../../context";
import { emailCodes, sessions, universities, users } from "../../db/schema";
import { hashPassword, randomCode, sha256, verifyPassword } from "../../lib/crypto";
import { ApiError, badRequest } from "../../lib/errors";
import { parseJson, text } from "../../lib/validate";
import { requireAuth } from "../../middleware/auth";
import { createRateLimiter } from "../../middleware/rateLimit";
import { getMe } from "../users/service";
import { createSession } from "./session";
import { universityDomain, universityName } from "./studentEmail";

const CODE_TTL_MS = 15 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const password = z.string().min(LIMITS.passwordMin).max(LIMITS.passwordMax);

const registerBody = z.object({ email, password, name: text(LIMITS.nameMax) });
// verify also needs the password: otherwise someone who re-registered your
// address with their own password could have you confirm *their* account.
const verifyBody = z.object({ email, password, code: z.string().trim().regex(/^\d{6}$/) });
const loginBody = z.object({ email, password });
const resendBody = z.object({ email });

/** Compared against when the email is unknown, so timing does not reveal it. */
const dummyHash = hashPassword("not-a-real-password");

export function authRoutes({ env, db, mailer, hub }: Deps) {
  const app = new Hono<AppEnv>();
  const limit = createRateLimiter();

  // Per-IP limit is generous because a whole campus may share one address.
  app.use("*", async (c, next) => {
    if (c.req.method === "POST") limit(`ip:${c.env?.ip ?? "unknown"}`, 200, WINDOW_MS);
    await next();
  });

  /** Issues and mails a new code, unless one was sent within the cooldown. */
  async function sendCode(userId: number, to: string) {
    const [existing] = await db.select().from(emailCodes).where(eq(emailCodes.userId, userId));
    if (existing && Date.now() - existing.sentAt.getTime() < RESEND_COOLDOWN_MS) return;

    const code = randomCode();
    const row = {
      codeHash: sha256(`${userId}:${code}`),
      attempts: 0,
      sentAt: new Date(),
      expiresAt: new Date(Date.now() + CODE_TTL_MS),
    };
    await db.insert(emailCodes).values({ userId, ...row }).onConflictDoUpdate({ target: emailCodes.userId, set: row });
    try {
      await mailer.sendCode(to, code);
    } catch (err) {
      await db.delete(emailCodes).where(eq(emailCodes.userId, userId)); // allow an immediate retry
      console.error(err);
      throw new ApiError(502, "mail_failed", "Could not send the confirmation email");
    }
  }

  /** Loads a user and checks the password; the same error for either failure. */
  async function checkCredentials(address: string, plain: string) {
    limit(`pw:${address}`, 10, WINDOW_MS);
    const [user] = await db.select().from(users).where(eq(users.email, address));
    const ok = await verifyPassword(plain, user?.passwordHash ?? (await dummyHash));
    if (!user || !ok) throw new ApiError(401, "invalid_credentials", "Wrong email or password");
    return user;
  }

  async function startSession(userId: number): Promise<Session> {
    return { ...(await createSession(db, userId)), user: await getMe(db, userId) };
  }

  app.post("/register", async (c) => {
    const body = await parseJson(c, registerBody);
    const domain = universityDomain(body.email, env.EXTRA_STUDENT_DOMAINS);
    if (!domain) throw badRequest("not_student_email", "Use your university (.edu.tr) email address");
    limit(`register:${body.email}`, 5, WINDOW_MS);

    await db.insert(universities).values({ domain, name: universityName(domain) }).onConflictDoNothing();
    const [university] = await db.select().from(universities).where(eq(universities.domain, domain));

    // A not-yet-verified account may be overwritten; a verified one may not.
    const fields = { name: body.name, passwordHash: await hashPassword(body.password) };
    const [user] = await db
      .insert(users)
      .values({ email: body.email, universityId: university!.id, ...fields })
      .onConflictDoUpdate({ target: users.email, set: fields, setWhere: sql`${users.verifiedAt} is null` })
      .returning({ id: users.id });
    if (!user) throw new ApiError(409, "email_taken", "An account with this email already exists");

    await sendCode(user.id, body.email);
    return c.json({ ok: true }, 201);
  });

  app.post("/resend", async (c) => {
    const body = await parseJson(c, resendBody);
    limit(`resend:${body.email}`, 5, WINDOW_MS);
    const [user] = await db.select().from(users).where(eq(users.email, body.email));
    if (user && !user.verifiedAt) await sendCode(user.id, body.email);
    return c.json({ ok: true }); // same answer whether or not the account exists
  });

  app.post("/verify", async (c) => {
    const body = await parseJson(c, verifyBody);
    const user = await checkCredentials(body.email, body.password);
    if (user.verifiedAt) throw new ApiError(409, "already_verified", "Account is already verified, sign in");

    // Count the attempt atomically before comparing, so parallel guesses cannot exceed the cap.
    const [pending] = await db
      .update(emailCodes)
      .set({ attempts: sql`${emailCodes.attempts} + 1` })
      .where(and(eq(emailCodes.userId, user.id), lt(emailCodes.attempts, MAX_CODE_ATTEMPTS)))
      .returning();
    if (!pending || pending.expiresAt < new Date()) throw badRequest("code_expired", "Request a new code");
    if (pending.codeHash !== sha256(`${user.id}:${body.code}`)) throw badRequest("wrong_code", "Wrong code");

    await db.update(users).set({ verifiedAt: new Date() }).where(eq(users.id, user.id));
    await db.delete(emailCodes).where(eq(emailCodes.userId, user.id));
    return c.json(await startSession(user.id));
  });

  app.post("/login", async (c) => {
    const body = await parseJson(c, loginBody);
    const user = await checkCredentials(body.email, body.password);
    if (!user.verifiedAt) throw new ApiError(403, "not_verified", "Confirm your email first");
    await db.delete(sessions).where(and(eq(sessions.userId, user.id), lt(sessions.expiresAt, new Date())));
    return c.json(await startSession(user.id));
  });

  app.post("/logout", requireAuth(db), async (c) => {
    await db.delete(sessions).where(eq(sessions.tokenHash, c.get("tokenHash")));
    hub.closeSession(c.get("tokenHash"));
    return c.body(null, 204);
  });

  return app;
}
