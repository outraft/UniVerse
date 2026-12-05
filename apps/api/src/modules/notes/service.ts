/** Note read models (also embedded inside posts). */
import { desc, eq, inArray, type SQL } from "drizzle-orm";
import type { Note, Page } from "@universe/shared";
import type { Db } from "../../db/client";
import { courses, files, notes } from "../../db/schema";
import { toPage } from "../../lib/page";
import { userSummaries } from "../users/service";

const query = (db: Db) =>
  db
    .select({ note: notes, file: files, course: courses })
    .from(notes)
    .innerJoin(files, eq(files.id, notes.fileId))
    .leftJoin(courses, eq(courses.id, notes.courseId));

type Row = Awaited<ReturnType<typeof query>>[number];

async function hydrate(db: Db, rows: Row[]): Promise<Note[]> {
  const people = await userSummaries(db, rows.map((r) => r.note.uploaderId));
  return rows.map(({ note, file, course }) => ({
    id: note.id,
    title: note.title,
    course: course && { id: course.id, code: course.code, name: course.name },
    uploader: people.get(note.uploaderId)!,
    fileName: file.name,
    sizeBytes: file.sizeBytes,
    downloadCount: note.downloadCount,
    downloadUrl: `/notes/${note.id}/download`,
    createdAt: note.createdAt.toISOString(),
  }));
}

export async function notesByIds(db: Db, ids: number[]): Promise<Map<number, Note>> {
  if (ids.length === 0) return new Map();
  const list = await hydrate(db, await query(db).where(inArray(notes.id, ids)));
  return new Map(list.map((n) => [n.id, n]));
}

/** Newest first. `where` is the already-combined filter, including the cursor. */
export async function listNotes(db: Db, limit: number, where?: SQL): Promise<Page<Note>> {
  const rows = await query(db).where(where).orderBy(desc(notes.id)).limit(limit + 1);
  const page = toPage(rows.map((r) => ({ ...r, id: r.note.id })), limit);
  return { items: await hydrate(db, page.items), nextCursor: page.nextCursor };
}
