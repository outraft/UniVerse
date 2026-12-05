/** /users : own profile, other profiles, and a user's posts (Profile page). */
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { LIMITS } from "@universe/shared";
import type { AppEnv, Deps } from "../../context";
import { files, posts, users } from "../../db/schema";
import { badRequest } from "../../lib/errors";
import { pageQuery, paramId, parse, parseJson, text } from "../../lib/validate";
import { listPosts } from "../posts/service";
import { getMe, getProfile, requireUser } from "./service";

const updateBody = z.object({
  name: text(LIMITS.nameMax).optional(),
  bio: z.string().trim().max(LIMITS.bioMax).optional(),
  department: z.string().trim().max(LIMITS.nameMax).optional(),
  /** id from POST /files, or null to remove the avatar */
  avatarId: z.uuid().nullable().optional(),
});

export function userRoutes({ db }: Deps) {
  const app = new Hono<AppEnv>();

  app.get("/me", async (c) => c.json(await getMe(db, c.get("userId"))));

  app.patch("/me", async (c) => {
    const me = c.get("userId");
    const { avatarId, ...rest } = await parseJson(c, updateBody);
    if (avatarId) {
      const [file] = await db.select().from(files).where(and(eq(files.id, avatarId), eq(files.ownerId, me)));
      if (file?.kind !== "image") throw badRequest("invalid_image", "avatarId must be an image you uploaded");
    }
    const changes = { ...rest, ...(avatarId !== undefined && { avatarFileId: avatarId }) };
    if (Object.values(changes).some((v) => v !== undefined)) {
      await db.update(users).set(changes).where(eq(users.id, me));
    }
    return c.json(await getMe(db, me));
  });

  app.get("/:id", async (c) => c.json(await getProfile(db, c.get("userId"), paramId(c))));

  app.get("/:id/posts", async (c) => {
    const id = paramId(c);
    await requireUser(db, id);
    return c.json(await listPosts(db, c.get("userId"), parse(pageQuery, c.req.query()), eq(posts.authorId, id)));
  });

  return app;
}
