/** /notes : shared PDF lecture notes (Notes page). */
import { and, eq, lt, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { LIMITS } from "@universe/shared";
import type { AppEnv, Deps } from "../../context";
import { courses, files, notes, posts } from "../../db/schema";
import { badRequest, forbidden, notFound } from "../../lib/errors";
import { idSchema, pageQuery, paramId, parse, text } from "../../lib/validate";
import { listNotes, notesByIds } from "./service";

const createForm = z.object({
  title: text(LIMITS.noteTitleMax),
  courseId: idSchema.optional(),
  /** Text of the feed post; defaults to "Shared a note: <title> (PDF)". */
  body: z.string().trim().max(LIMITS.postBodyMax).optional(),
});

const listQuery = z.object({ ...pageQuery.shape, courseId: idSchema.optional(), uploaderId: idSchema.optional() });

export function noteRoutes({ db, storage }: Deps) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const q = parse(listQuery, c.req.query());
    const where = and(
      q.cursor ? lt(notes.id, q.cursor) : undefined,
      q.courseId ? eq(notes.courseId, q.courseId) : undefined,
      q.uploaderId ? eq(notes.uploaderId, q.uploaderId) : undefined,
    );
    return c.json(await listNotes(db, q.limit, where));
  });

  /** multipart/form-data. Creates the note and announces it in the feed. */
  app.post("/", async (c) => {
    const me = c.get("userId");
    const form = await c.req.parseBody();
    const input = parse(createForm, {
      title: form["title"],
      courseId: form["courseId"] || undefined,
      body: form["body"] || undefined,
    });
    if (input.courseId) {
      const [course] = await db.select().from(courses).where(eq(courses.id, input.courseId));
      if (!course) throw badRequest("unknown_course", "Course does not exist");
    }

    const file = await storage.save(db, me, form["file"], "pdf");
    const noteId = await db.transaction(async (tx) => {
      const [note] = await tx
        .insert(notes)
        .values({ uploaderId: me, courseId: input.courseId, fileId: file.id, title: input.title })
        .returning({ id: notes.id });
      await tx.insert(posts).values({
        authorId: me,
        noteId: note!.id,
        body: input.body || `Shared a note: ${input.title} (PDF)`,
      });
      return note!.id;
    });
    return c.json((await notesByIds(db, [noteId])).get(noteId)!, 201);
  });

  app.get("/:id", async (c) => {
    const id = paramId(c);
    const note = (await notesByIds(db, [id])).get(id);
    if (!note) throw notFound("Note");
    return c.json(note);
  });

  /** Serves the PDF and counts the download. */
  app.get("/:id/download", async (c) => {
    const [row] = await db
      .update(notes)
      .set({ downloadCount: sql`${notes.downloadCount} + 1` })
      .where(eq(notes.id, paramId(c)))
      .returning({ fileId: notes.fileId });
    if (!row) throw notFound("Note");
    const [file] = await db.select().from(files).where(eq(files.id, row.fileId));
    // RFC 5987 encoding keeps Turkish file names intact.
    const encoded = encodeURIComponent(file!.name).replace(/['()*]/g, "_");
    return new Response(Bun.file(storage.pathOf(row.fileId)), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename*=UTF-8''${encoded}`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  });

  /** Removes the note, its feed posts (cascade) and the PDF. */
  app.delete("/:id", async (c) => {
    const [note] = await db.select().from(notes).where(eq(notes.id, paramId(c)));
    if (!note) throw notFound("Note");
    if (note.uploaderId !== c.get("userId")) throw forbidden("Only the uploader can delete a note");
    await db.delete(notes).where(eq(notes.id, note.id));
    await storage.remove(db, note.fileId);
    return c.body(null, 204);
  });

  return app;
}
