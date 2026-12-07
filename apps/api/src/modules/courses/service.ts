/** Course read models with member and note counters. */
import { and, count, eq, inArray } from "drizzle-orm";
import type { Course } from "@universe/shared";
import type { Db } from "../../db/client";
import { courseMembers, courses, notes, universities } from "../../db/schema";

/** Returns courses in the order of `ids`. */
export async function coursesByIds(db: Db, viewerId: number, ids: number[]): Promise<Course[]> {
  if (ids.length === 0) return [];
  const [rows, members, noteRows, mine] = await Promise.all([
    db
      .select({ course: courses, university: universities })
      .from(courses)
      .innerJoin(universities, eq(universities.id, courses.universityId))
      .where(inArray(courses.id, ids)),
    db.select({ id: courseMembers.courseId, n: count() }).from(courseMembers).where(inArray(courseMembers.courseId, ids)).groupBy(courseMembers.courseId),
    db.select({ id: notes.courseId, n: count() }).from(notes).where(inArray(notes.courseId, ids)).groupBy(notes.courseId),
    db.select({ id: courseMembers.courseId }).from(courseMembers).where(and(inArray(courseMembers.courseId, ids), eq(courseMembers.userId, viewerId))),
  ]);
  const byId = new Map<number, Course>(
    rows.map(({ course, university }) => [
      course.id,
      {
        id: course.id,
        code: course.code,
        name: course.name,
        university,
        memberCount: members.find((m) => m.id === course.id)?.n ?? 0,
        noteCount: noteRows.find((m) => m.id === course.id)?.n ?? 0,
        joinedByMe: mine.some((m) => m.id === course.id),
      },
    ]),
  );
  return ids.flatMap((id) => byId.get(id) ?? []);
}
