/** /friends : requests and friend list (Friends page). */
import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { FriendRequests } from "@universe/shared";
import type { AppEnv, Deps } from "../../context";
import { friendships } from "../../db/schema";
import { ApiError, badRequest, notFound } from "../../lib/errors";
import { paramId } from "../../lib/validate";
import { between, friendIds, getProfile, requireUser, userList, userSummaries } from "../users/service";

export function friendRoutes({ db, hub }: Deps) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => c.json({ items: await userList(db, await friendIds(db, c.get("userId"))) }));

  app.get("/requests", async (c) => {
    const me = c.get("userId");
    const pending = eq(friendships.status, "pending");
    const [incoming, outgoing] = await Promise.all([
      db.select().from(friendships).where(and(pending, eq(friendships.addresseeId, me))).orderBy(desc(friendships.createdAt)),
      db.select().from(friendships).where(and(pending, eq(friendships.requesterId, me))).orderBy(desc(friendships.createdAt)),
    ]);
    return c.json<FriendRequests>({
      incoming: await userList(db, incoming.map((r) => r.requesterId)),
      outgoing: await userList(db, outgoing.map((r) => r.addresseeId)),
    });
  });

  /** Accepts the pending request that `from` sent to `me`. */
  async function accept(me: number, from: number) {
    const [row] = await db
      .update(friendships)
      .set({ status: "accepted" })
      .where(and(eq(friendships.requesterId, from), eq(friendships.addresseeId, me), eq(friendships.status, "pending")))
      .returning();
    if (!row) return false;
    hub.emit(from, { type: "friend.accepted", by: (await userSummaries(db, [me])).get(me)! });
    return true;
  }

  /** Send a request. If they already asked you, this accepts theirs. */
  app.post("/requests/:userId", async (c) => {
    const me = c.get("userId");
    const other = paramId(c, "userId");
    if (me === other) throw badRequest("self_request", "You cannot befriend yourself");
    await requireUser(db, other);

    const [created] = await db
      .insert(friendships)
      .values({ requesterId: me, addresseeId: other })
      .onConflictDoNothing()
      .returning();
    if (created) {
      hub.emit(other, { type: "friend.request", from: (await userSummaries(db, [me])).get(me)! });
    } else if (!(await accept(me, other))) {
      const [row] = await db.select().from(friendships).where(between(me, other));
      if (row?.status === "accepted") throw new ApiError(409, "already_friends", "You are already friends");
      // otherwise our own request is still pending: treat the repeat as success
    }
    return c.json(await getProfile(db, me, other));
  });

  app.post("/requests/:userId/accept", async (c) => {
    const me = c.get("userId");
    const other = paramId(c, "userId");
    if (!(await accept(me, other))) throw notFound("Friend request");
    return c.json(await getProfile(db, me, other));
  });

  /** Unfriend, decline an incoming request, or cancel an outgoing one. */
  app.delete("/:userId", async (c) => {
    await db.delete(friendships).where(between(c.get("userId"), paramId(c, "userId")));
    return c.body(null, 204);
  });

  return app;
}
