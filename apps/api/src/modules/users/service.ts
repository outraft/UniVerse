/**
 * User read models. Other modules embed users via `userSummaries`, which loads
 * many at once so lists never run one query per row.
 */
import { and, count, eq, inArray, or } from "drizzle-orm";
import type { FriendStatus, Me, UserProfile, UserSummary } from "@universe/shared";
import type { Db } from "../../db/client";
import { friendships, posts, universities, users } from "../../db/schema";
import { notFound } from "../../lib/errors";
import { fileUrl } from "../files/url";

export async function userSummaries(db: Db, ids: number[]): Promise<Map<number, UserSummary>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: users.id, name: users.name, avatarFileId: users.avatarFileId, university: universities })
    .from(users)
    .innerJoin(universities, eq(universities.id, users.universityId))
    .where(inArray(users.id, [...new Set(ids)]));
  return new Map(
    rows.map((r) => [r.id, { id: r.id, name: r.name, avatarUrl: fileUrl(r.avatarFileId), university: r.university }]),
  );
}

/** Keeps the order of `ids`. */
export async function userList(db: Db, ids: number[]): Promise<UserSummary[]> {
  const map = await userSummaries(db, ids);
  return ids.flatMap((id) => map.get(id) ?? []);
}

/** Throws 404 unless the id belongs to a verified user. */
export async function requireUser(db: Db, id: number) {
  const [user] = await db.select().from(users).where(eq(users.id, id));
  if (!user?.verifiedAt) throw notFound("User");
  return user;
}

/** The friendship row between two users, whichever of them sent it. */
export const between = (a: number, b: number) =>
  or(
    and(eq(friendships.requesterId, a), eq(friendships.addresseeId, b)),
    and(eq(friendships.requesterId, b), eq(friendships.addresseeId, a)),
  );

export async function friendIds(db: Db, userId: number): Promise<number[]> {
  const rows = await db
    .select()
    .from(friendships)
    .where(
      and(eq(friendships.status, "accepted"), or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId))),
    );
  return rows.map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId));
}

async function friendStatus(db: Db, viewerId: number, userId: number): Promise<FriendStatus> {
  if (viewerId === userId) return "self";
  const [row] = await db.select().from(friendships).where(between(viewerId, userId));
  if (!row) return "none";
  if (row.status === "accepted") return "friends";
  return row.requesterId === viewerId ? "request_sent" : "request_received";
}

export async function getProfile(db: Db, viewerId: number, userId: number): Promise<UserProfile> {
  const user = await requireUser(db, userId);
  const summary = (await userSummaries(db, [userId])).get(userId)!;
  const [postRow] = await db.select({ n: count() }).from(posts).where(eq(posts.authorId, userId));
  return {
    ...summary,
    bio: user.bio,
    department: user.department,
    createdAt: user.createdAt.toISOString(),
    friendStatus: await friendStatus(db, viewerId, userId),
    friendCount: (await friendIds(db, userId)).length,
    postCount: postRow!.n,
  };
}

export async function getMe(db: Db, userId: number): Promise<Me> {
  const user = await requireUser(db, userId);
  return { ...(await getProfile(db, userId, userId)), email: user.email };
}
