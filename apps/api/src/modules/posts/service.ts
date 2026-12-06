/** Post read models: turns post rows into the `Post` shape the feed renders. */
import { and, count, desc, eq, inArray, lt, type SQL } from "drizzle-orm";
import type { Page, Post } from "@universe/shared";
import type { Db } from "../../db/client";
import { comments, likes, posts } from "../../db/schema";
import { notFound } from "../../lib/errors";
import { toPage } from "../../lib/page";
import { fileUrl } from "../files/url";
import { notesByIds } from "../notes/service";
import { userSummaries } from "../users/service";

type Row = typeof posts.$inferSelect;

/** Loads authors, notes and counters for a whole page in a fixed number of queries. */
async function hydrate(db: Db, viewerId: number, rows: Row[]): Promise<Post[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [people, noteMap, likeRows, commentRows, mine] = await Promise.all([
    userSummaries(db, rows.map((r) => r.authorId)),
    notesByIds(db, rows.flatMap((r) => r.noteId ?? [])),
    db.select({ postId: likes.postId, n: count() }).from(likes).where(inArray(likes.postId, ids)).groupBy(likes.postId),
    db.select({ postId: comments.postId, n: count() }).from(comments).where(inArray(comments.postId, ids)).groupBy(comments.postId),
    db.select({ postId: likes.postId }).from(likes).where(and(inArray(likes.postId, ids), eq(likes.userId, viewerId))),
  ]);
  const likeCounts = new Map(likeRows.map((r) => [r.postId, r.n]));
  const commentCounts = new Map(commentRows.map((r) => [r.postId, r.n]));
  const liked = new Set(mine.map((r) => r.postId));

  return rows.map((r) => ({
    id: r.id,
    author: people.get(r.authorId)!,
    body: r.body,
    imageUrl: fileUrl(r.imageFileId),
    note: r.noteId ? (noteMap.get(r.noteId) ?? null) : null,
    likeCount: likeCounts.get(r.id) ?? 0,
    commentCount: commentCounts.get(r.id) ?? 0,
    likedByMe: liked.has(r.id),
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function listPosts(
  db: Db,
  viewerId: number,
  page: { cursor?: number; limit: number },
  filter?: SQL,
): Promise<Page<Post>> {
  const rows = await db
    .select()
    .from(posts)
    .where(and(filter, page.cursor ? lt(posts.id, page.cursor) : undefined))
    .orderBy(desc(posts.id))
    .limit(page.limit + 1);
  const result = toPage(rows, page.limit);
  return { items: await hydrate(db, viewerId, result.items), nextCursor: result.nextCursor };
}

export async function requirePost(db: Db, id: number): Promise<Row> {
  const [row] = await db.select().from(posts).where(eq(posts.id, id));
  if (!row) throw notFound("Post");
  return row;
}

export async function getPost(db: Db, viewerId: number, id: number): Promise<Post> {
  return (await hydrate(db, viewerId, [await requirePost(db, id)]))[0]!;
}
