/** /courses : per-university course directory (Courses page). */
import { and, desc, eq, inArray, lt, or } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { Course, Page } from "@universe/shared";
import type { AppEnv, Deps } from "../../context";
import { courseMembers, courses } from "../../db/schema";
import { ApiError, notFound } from "../../lib/errors";
import { toPage } from "../../lib/page";
import { matches } from "../../lib/search";
import { pageQuery, paramId, parse, parseJson, text } from "../../lib/validate";
import { requireUser } from "../users/service";
import { coursesByIds } from "./service";

const listQuery = z.object({
  ...pageQuery.shape,
  /** mine = joined, university = my university, all = every university */
  filter: z.enum(["mine", "university", "all"]).default("university"),
  q: z.string().trim().max(100).optional(),
});

const createBody = z.object({
  code: text(20).transform((s) => s.replace(/\s+/g, "").toUpperCase()),
  name: text(150),
});

export function courseRoutes({ db }: Deps) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const me = c.get("userId");
    const q = parse(listQuery, c.req.query());
    const user = await requireUser(db, me);
    const scope = {
      all: undefined,
      university: eq(courses.universityId, user.universityId),
      mine: inArray(courses.id, db.select({ id: courseMembers.courseId }).from(courseMembers).where(eq(courseMembers.userId, me))),
    }[q.filter];
    const rows = await db
      .select({ id: courses.id })
      .from(courses)
      .where(
        and(
          scope,
          q.cursor ? lt(courses.id, q.cursor) : undefined,
          q.q ? or(matches(courses.code, q.q), matches(courses.name, q.q)) : undefined,
        ),
      )
      .orderBy(desc(courses.id))
      .limit(q.limit + 1);
    const page = toPage(rows, q.limit);
    const items = await coursesByIds(db, me, page.items.map((r) => r.id));
    return c.json<Page<Course>>({ items, nextCursor: page.nextCursor });
  });

  /** Adds a course to the creator's university and joins them to it. */
  app.post("/", async (c) => {
    const me = c.get("userId");
    const input = await parseJson(c, createBody);
    const user = await requireUser(db, me);
    const [row] = await db
      .insert(courses)
      .values({ ...input, universityId: user.universityId })
      .onConflictDoNothing()
      .returning({ id: courses.id });
    if (!row) throw new ApiError(409, "course_exists", "Your university already has a course with this code");
    await db.insert(courseMembers).values({ courseId: row.id, userId: me });
    return c.json((await coursesByIds(db, me, [row.id]))[0]!, 201);
  });

  async function requireCourse(viewerId: number, id: number) {
    const [course] = await coursesByIds(db, viewerId, [id]);
    if (!course) throw notFound("Course");
    return course;
  }

  app.get("/:id", async (c) => c.json(await requireCourse(c.get("userId"), paramId(c))));

  app.put("/:id/membership", async (c) => {
    const me = c.get("userId");
    const { id } = await requireCourse(me, paramId(c));
    await db.insert(courseMembers).values({ courseId: id, userId: me }).onConflictDoNothing();
    return c.json(await requireCourse(me, id));
  });

  app.delete("/:id/membership", async (c) => {
    const me = c.get("userId");
    const { id } = await requireCourse(me, paramId(c));
    await db.delete(courseMembers).where(and(eq(courseMembers.courseId, id), eq(courseMembers.userId, me)));
    return c.json(await requireCourse(me, id));
  });

  return app;
}
