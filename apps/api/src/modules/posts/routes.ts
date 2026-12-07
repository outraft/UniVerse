/**
 * /posts : the Home feed, likes and comments.
 *
 * The scope chips are viewing filters, not privacy settings: every verified
 * student can see every post.
 */
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { LIMITS, type Comment, type FeedScope, type Page } from "@universe/shared";
import type { AppEnv, Deps } from "../../context";
import type { Db } from "../../db/client";
import { comments, files, likes, posts, users } from "../../db/schema";
import { badRequest, forbidden, notFound } from "../../lib/errors";
import { toPage } from "../../lib/page";
import { pageQuery, paramId, parse, parseJson, text } from "../../lib/validate";
import { friendIds, requireUser, userSummaries } from "../users/service";
import { getPost, listPosts, requirePost } from "./service";

const feedQuery = z.object({ ...pageQuery.shape, scope: z.enum(["all", "university", "friends"]).default("all") });
const createBody = z.object({ body: text(LIMITS.postBodyMax), imageId: z.uuid().optional() });
const commentBody = z.object({ body: text(LIMITS.commentMax) });

async function scopeFilter(db: Db, viewerId: number, scope: FeedScope) {
  if (scope === "all") return undefined;
  // "Friends" includes your own posts, so a new post does not vanish from the tab.
  if (scope === "friends") return inArray(posts.authorId, [viewerId, ...(await friendIds(db, viewerId))]);
  const me = await requireUser(db, viewerId);
  return inArray(
    posts.authorId,
    db.select({ id: users.id }).from(users).where(eq(users.universityId, me.universityId)),
  );
}

async function toComments(db: Db, rows: (typeof comments.$inferSelect)[]): Promise<Comment[]> {
  const people = await userSummaries(db, rows.map((r) => r.authorId));
  return rows.map((r) => ({
    id: r.id,
    postId: r.postId,
    author: people.get(r.authorId)!,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
  }));
}

export function postRoutes({ db }: Deps) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const q = parse(feedQuery, c.req.query());
    const me = c.get("userId");
    return c.json(await listPosts(db, me, q, await scopeFilter(db, me, q.scope)));
  });

  app.post("/", async (c) => {
    const me = c.get("userId");
    const input = await parseJson(c, createBody);
    if (input.imageId) {
      const [file] = await db.select().from(files).where(and(eq(files.id, input.imageId), eq(files.ownerId, me)));
      if (file?.kind !== "image") throw badRequest("invalid_image", "imageId must be an image you uploaded");
    }
    const [row] = await db
      .insert(posts)
      .values({ authorId: me, body: input.body, imageFileId: input.imageId })
      .returning({ id: posts.id });
    return c.json(await getPost(db, me, row!.id), 201);
  });

  app.get("/:id", async (c) => c.json(await getPost(db, c.get("userId"), paramId(c))));

  app.delete("/:id", async (c) => {
    const post = await requirePost(db, paramId(c));
    if (post.authorId !== c.get("userId")) throw forbidden("Only the author can delete a post");
    await db.delete(posts).where(eq(posts.id, post.id));
    return c.body(null, 204);
  });

  // PUT/DELETE are idempotent, so double clicks and retries are harmless.
  app.put("/:id/like", async (c) => {
    const post = await requirePost(db, paramId(c));
    await db.insert(likes).values({ postId: post.id, userId: c.get("userId") }).onConflictDoNothing();
    return c.json(await getPost(db, c.get("userId"), post.id));
  });

  app.delete("/:id/like", async (c) => {
    const post = await requirePost(db, paramId(c));
    await db.delete(likes).where(and(eq(likes.postId, post.id), eq(likes.userId, c.get("userId"))));
    return c.json(await getPost(db, c.get("userId"), post.id));
  });

  /** Oldest first (reading order), unlike the other lists. */
  app.get("/:id/comments", async (c) => {
    const post = await requirePost(db, paramId(c));
    const q = parse(pageQuery, c.req.query());
    const rows = await db
      .select()
      .from(comments)
      .where(and(eq(comments.postId, post.id), q.cursor ? gt(comments.id, q.cursor) : undefined))
      .orderBy(asc(comments.id))
      .limit(q.limit + 1);
    const page = toPage(rows, q.limit);
    return c.json<Page<Comment>>({ items: await toComments(db, page.items), nextCursor: page.nextCursor });
  });

  app.post("/:id/comments", async (c) => {
    const post = await requirePost(db, paramId(c));
    const input = await parseJson(c, commentBody);
    const rows = await db
      .insert(comments)
      .values({ postId: post.id, authorId: c.get("userId"), body: input.body })
      .returning();
    return c.json((await toComments(db, rows))[0]!, 201);
  });

  /** Allowed for the comment's author and for the owner of the post. */
  app.delete("/:id/comments/:commentId", async (c) => {
    const post = await requirePost(db, paramId(c));
    const [comment] = await db
      .select()
      .from(comments)
      .where(and(eq(comments.id, paramId(c, "commentId")), eq(comments.postId, post.id)));
    if (!comment) throw notFound("Comment");
    const me = c.get("userId");
    if (comment.authorId !== me && post.authorId !== me) throw forbidden();
    await db.delete(comments).where(eq(comments.id, comment.id));
    return c.body(null, 204);
  });

  return app;
}
