/**
 * Database schema (Postgres, via Drizzle ORM). This file is the source of truth.
 * After editing it run `bun run db:generate` inside apps/api to write a
 * migration into apps/api/drizzle/; migrations are applied at startup.
 */
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Small column helpers so every table declares ids and timestamps the same way.
const id = () => integer("id").primaryKey().generatedAlwaysAsIdentity();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const time = (name: string) => timestamp(name, { withTimezone: true });

/** Created on the first sign-up from a student email domain. */
export const universities = pgTable("universities", {
  id: id(),
  domain: text("domain").notNull().unique(),
  name: text("name").notNull(),
});

export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull().unique(), // always stored lowercased
    passwordHash: text("password_hash").notNull(), // argon2id
    name: text("name").notNull(),
    bio: text("bio").notNull().default(""),
    department: text("department").notNull().default(""),
    avatarFileId: uuid("avatar_file_id"), // -> files.id (no FK: would be circular)
    universityId: integer("university_id").notNull().references(() => universities.id),
    /** null until the emailed code is confirmed; such users cannot sign in. */
    verifiedAt: time("verified_at"),
    createdAt: createdAt(),
  },
  (t) => [index("users_university_idx").on(t.universityId)],
);

/** At most one pending confirmation code per user. */
export const emailCodes = pgTable("email_codes", {
  userId: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  sentAt: time("sent_at").notNull(),
  expiresAt: time("expires_at").notNull(),
});

/** Login sessions. Only a hash of the token is stored. */
export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: time("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Metadata of uploads; the bytes live on disk (see lib/storage.ts). */
export const files = pgTable("files", {
  id: uuid("id").primaryKey(),
  ownerId: integer("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["image", "pdf"] }).notNull(),
  mime: text("mime").notNull(),
  name: text("name").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  createdAt: createdAt(),
});

export const courses = pgTable(
  "courses",
  {
    id: id(),
    universityId: integer("university_id").notNull().references(() => universities.id),
    code: text("code").notNull(), // stored uppercased without spaces, e.g. "MAT102"
    name: text("name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("courses_university_code_idx").on(t.universityId, t.code)],
);

export const courseMembers = pgTable(
  "course_members",
  {
    courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.courseId, t.userId] })],
);

export const notes = pgTable(
  "notes",
  {
    id: id(),
    uploaderId: integer("uploader_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    courseId: integer("course_id").references(() => courses.id, { onDelete: "set null" }),
    fileId: uuid("file_id").notNull().references(() => files.id),
    title: text("title").notNull(),
    downloadCount: integer("download_count").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("notes_course_idx").on(t.courseId)],
);

export const posts = pgTable(
  "posts",
  {
    id: id(),
    authorId: integer("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    imageFileId: uuid("image_file_id").references(() => files.id),
    noteId: integer("note_id").references(() => notes.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [index("posts_author_idx").on(t.authorId)],
);

export const likes = pgTable(
  "likes",
  {
    postId: integer("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] })],
);

export const comments = pgTable(
  "comments",
  {
    id: id(),
    postId: integer("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
    authorId: integer("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("comments_post_idx").on(t.postId)],
);

/**
 * One row per pair of users. "pending" = requester is waiting for addressee.
 * The expression index forbids a second row in the opposite direction.
 */
export const friendships = pgTable(
  "friendships",
  {
    requesterId: integer("requester_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    addresseeId: integer("addressee_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["pending", "accepted"] }).notNull().default("pending"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("friendships_pair_idx").on(
      sql`least(${t.requesterId}, ${t.addresseeId})`,
      sql`greatest(${t.requesterId}, ${t.addresseeId})`,
    ),
    check("friendships_not_self", sql`${t.requesterId} <> ${t.addresseeId}`),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: id(),
    senderId: integer("sender_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    recipientId: integer("recipient_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    readAt: time("read_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("messages_sender_idx").on(t.senderId, t.recipientId),
    index("messages_recipient_idx").on(t.recipientId, t.senderId),
  ],
);
