/**
 * /files : images (post photos, avatars).
 *
 * GET is public on purpose: <img src> cannot send an Authorization header. The
 * id is a random UUID that only signed-in users are ever told. PDFs are NOT
 * served here; notes go through /notes/:id/download.
 */
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { UploadedImage } from "@universe/shared";
import type { AppEnv, Deps } from "../../context";
import { files } from "../../db/schema";
import { notFound } from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";
import { fileUrl } from "./url";

export function fileRoutes({ db, storage }: Deps) {
  const app = new Hono<AppEnv>();

  app.post("/", requireAuth(db), async (c) => {
    const form = await c.req.parseBody();
    const file = await storage.save(db, c.get("userId"), form["file"], "image");
    return c.json<UploadedImage>({ id: file.id, url: fileUrl(file.id) }, 201);
  });

  app.get("/:id", async (c) => {
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) throw notFound("File");
    const [file] = await db.select().from(files).where(and(eq(files.id, id.data), eq(files.kind, "image")));
    if (!file) throw notFound("File");
    return new Response(Bun.file(storage.pathOf(file.id)), {
      headers: {
        "Content-Type": file.mime,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=31536000, immutable",
        "Cross-Origin-Resource-Policy": "cross-origin",
      },
    });
  });

  return app;
}
