/**
 * /messages : direct messages (Messages page). Send and read over HTTP; the
 * other side is notified live through the WebSocket hub.
 */
import { and, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { LIMITS, type Conversation, type Message, type Page } from "@universe/shared";
import type { AppEnv, Deps } from "../../context";
import { messages } from "../../db/schema";
import { badRequest } from "../../lib/errors";
import { toPage } from "../../lib/page";
import { pageQuery, paramId, parse, parseJson, text } from "../../lib/validate";
import { requireUser, userSummaries } from "../users/service";

const MAX_CONVERSATIONS = 100;
const sendBody = z.object({ body: text(LIMITS.messageMax) });

const toMessage = (r: typeof messages.$inferSelect): Message => ({
  id: r.id,
  senderId: r.senderId,
  recipientId: r.recipientId,
  body: r.body,
  readAt: r.readAt?.toISOString() ?? null,
  createdAt: r.createdAt.toISOString(),
});

const thread = (a: number, b: number) =>
  or(and(eq(messages.senderId, a), eq(messages.recipientId, b)), and(eq(messages.senderId, b), eq(messages.recipientId, a)));

export function messageRoutes({ db, hub }: Deps) {
  const app = new Hono<AppEnv>();

  /** One entry per person you have talked to, most recent first. */
  app.get("/conversations", async (c) => {
    const me = c.get("userId");
    // "The other person" from my point of view. `me` is inlined with sql.raw
    // (safe: a number from our own session table) so that no bound parameter
    // appears inside the GROUP BY expression.
    const self = sql.raw(String(Number(me)));
    const partner = sql`case when ${messages.senderId} = ${self} then ${messages.recipientId} else ${messages.senderId} end`;
    const latest = await db
      .select({
        lastId: sql<number>`max(${messages.id})`.mapWith(Number),
        unread: sql<number>`count(*) filter (where ${messages.recipientId} = ${me} and ${messages.readAt} is null)`.mapWith(Number),
      })
      .from(messages)
      .where(or(eq(messages.senderId, me), eq(messages.recipientId, me)))
      .groupBy(partner)
      .orderBy(desc(sql`max(${messages.id})`))
      .limit(MAX_CONVERSATIONS);
    if (latest.length === 0) return c.json({ items: [] as Conversation[] });

    const rows = await db.select().from(messages).where(inArray(messages.id, latest.map((l) => l.lastId)));
    const byId = new Map(rows.map((r) => [r.id, r]));
    const otherOf = (r: (typeof rows)[number]) => (r.senderId === me ? r.recipientId : r.senderId);
    const people = await userSummaries(db, rows.map(otherOf));
    const items: Conversation[] = latest.map((l) => {
      const last = byId.get(l.lastId)!;
      return { user: people.get(otherOf(last))!, lastMessage: toMessage(last), unreadCount: l.unread };
    });
    return c.json({ items });
  });

  /** History with one user, newest first (reverse it for display). */
  app.get("/:userId", async (c) => {
    const me = c.get("userId");
    const other = paramId(c, "userId");
    await requireUser(db, other);
    const q = parse(pageQuery, c.req.query());
    const rows = await db
      .select()
      .from(messages)
      .where(and(thread(me, other), q.cursor ? lt(messages.id, q.cursor) : undefined))
      .orderBy(desc(messages.id))
      .limit(q.limit + 1);
    const page = toPage(rows, q.limit);
    return c.json<Page<Message>>({ items: page.items.map(toMessage), nextCursor: page.nextCursor });
  });

  app.post("/:userId", async (c) => {
    const me = c.get("userId");
    const other = paramId(c, "userId");
    if (me === other) throw badRequest("self_message", "You cannot message yourself");
    await requireUser(db, other);
    const input = await parseJson(c, sendBody);
    const [row] = await db.insert(messages).values({ senderId: me, recipientId: other, body: input.body }).returning();
    const message = toMessage(row!);
    hub.emit(other, { type: "message.new", message });
    hub.emit(me, { type: "message.new", message }); // keeps the sender's other tabs in sync
    return c.json(message, 201);
  });

  /** Marks everything received from this user as read. */
  app.post("/:userId/read", async (c) => {
    const me = c.get("userId");
    const other = paramId(c, "userId");
    const readAt = new Date();
    const updated = await db
      .update(messages)
      .set({ readAt })
      .where(and(eq(messages.senderId, other), eq(messages.recipientId, me), isNull(messages.readAt)))
      .returning({ id: messages.id });
    if (updated.length) hub.emit(other, { type: "message.read", byUserId: me, readAt: readAt.toISOString() });
    return c.json({ updated: updated.length });
  });

  return app;
}
