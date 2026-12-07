/**
 * `bun run seed`: demo data matching the Figma Home screen, so the frontend has
 * something to render. Every account's password is "password123".
 * Stop the dev server first: the embedded database allows one process at a time.
 */
import { eq } from "drizzle-orm";
import { openDatabase } from "../src/db/client";
import * as s from "../src/db/schema";
import { loadEnv } from "../src/env";
import { hashPassword } from "../src/lib/crypto";
import { createStorage } from "../src/lib/storage";

const env = loadEnv();
if (env.NODE_ENV === "production") throw new Error("Refusing to seed a production database");
const { db, close } = await openDatabase({ url: env.DATABASE_URL, dataDir: env.DATA_DIR });
const storage = createStorage(env.DATA_DIR);

async function university(domain: string, name: string) {
  await db.insert(s.universities).values({ domain, name }).onConflictDoNothing();
  const [row] = await db.select().from(s.universities).where(eq(s.universities.domain, domain));
  return row!.id;
}

async function seed() {
  const passwordHash = await hashPassword("password123");
  const itu = await university("itu.edu.tr", "Istanbul Technical University");
  const metu = await university("metu.edu.tr", "Middle East Technical University");

  const [elif, can, zeynep] = await db
    .insert(s.users)
    .values(
      [
        { email: "elif@itu.edu.tr", name: "Elif Demir", universityId: itu },
        { email: "can@itu.edu.tr", name: "Can Yılmaz", universityId: itu },
        { email: "zeynep@metu.edu.tr", name: "Zeynep Kaya", universityId: metu },
      ].map((u) => ({ ...u, passwordHash, verifiedAt: new Date() })),
    )
    .returning();

  await db.insert(s.friendships).values({ requesterId: elif!.id, addresseeId: can!.id, status: "accepted" });
  const [course] = await db.insert(s.courses).values({ universityId: itu, code: "MAT102", name: "Calculus II" }).returning();
  await db.insert(s.courseMembers).values({ courseId: course!.id, userId: can!.id });

  // A 1x1 PNG and an empty PDF stand in for real uploads.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4ceLEfwAIDQNZ7SxsSwAAAABJRU5ErkJggg==", "base64");
  const photo = await storage.save(db, elif!.id, new File([png], "photo.png"), "image");
  const pdf = await storage.save(db, can!.id, new File(["%PDF-1.4\n%%EOF\n"], "calculus-ii-midterm.pdf"), "pdf");
  const [note] = await db
    .insert(s.notes)
    .values({ uploaderId: can!.id, courseId: course!.id, fileId: pdf.id, title: "Calculus II Midterm Summary", downloadCount: 31 })
    .returning();

  // Inserted oldest first, so the feed shows them in the Figma order.
  await db.insert(s.posts).values({ authorId: zeynep!.id, body: "Looking for teammates for the campus hackathon next month!" });
  await db.insert(s.posts).values({ authorId: can!.id, body: "Shared a note: Calculus II Midterm Summary (PDF)", noteId: note!.id });
  await db.insert(s.posts).values({ authorId: elif!.id, body: "Photos from the inter-university football match. What a game!", imageFileId: photo.id });
  await db.insert(s.messages).values({ senderId: can!.id, recipientId: elif!.id, body: "Did you see the midterm summary?" });

  console.log("Seeded: elif@itu.edu.tr, can@itu.edu.tr, zeynep@metu.edu.tr (password123)");
}

const existing = await db.select().from(s.users).where(eq(s.users.email, "elif@itu.edu.tr"));
if (existing.length) console.log("Already seeded.");
else await seed();
await close();
