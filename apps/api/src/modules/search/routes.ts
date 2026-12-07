/** GET /search?q= : the header search box ("Search notes, courses, people"). */
import { and, desc, isNotNull, or } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { SearchResults } from "@universe/shared";
import type { AppEnv, Deps } from "../../context";
import { courses, notes, users } from "../../db/schema";
import { matches } from "../../lib/search";
import { parse, text } from "../../lib/validate";
import { coursesByIds } from "../courses/service";
import { listNotes } from "../notes/service";
import { userList } from "../users/service";

const PER_GROUP = 8;
const query = z.object({ q: text(100) });

export function searchRoutes({ db }: Deps) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const { q } = parse(query, c.req.query());
    const [people, found, noteList] = await Promise.all([
      db.select({ id: users.id }).from(users).where(and(isNotNull(users.verifiedAt), matches(users.name, q))).limit(PER_GROUP),
      db.select({ id: courses.id }).from(courses).where(or(matches(courses.code, q), matches(courses.name, q))).orderBy(desc(courses.id)).limit(PER_GROUP),
      listNotes(db, PER_GROUP, matches(notes.title, q)),
    ]);
    return c.json<SearchResults>({
      users: await userList(db, people.map((r) => r.id)),
      courses: await coursesByIds(db, c.get("userId"), found.map((r) => r.id)),
      notes: noteList.items,
    });
  });

  return app;
}
