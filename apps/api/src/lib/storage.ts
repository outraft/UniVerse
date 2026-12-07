/**
 * Upload storage on local disk: <DATA_DIR>/uploads/<file id>.
 * The type is decided from the file's first bytes, never from the client's
 * Content-Type or file name. To move to S3 or similar, change only this file.
 */
import { mkdirSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { LIMITS } from "@universe/shared";
import type { Db } from "../db/client";
import { files } from "../db/schema";
import { ApiError, badRequest } from "./errors";

type Kind = "image" | "pdf";

function sniffMime(b: Uint8Array): string | null {
  const starts = (sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  return null;
}

export function createStorage(dataDir: string) {
  const dir = join(dataDir, "uploads");
  mkdirSync(dir, { recursive: true });
  const pathOf = (id: string) => join(dir, id);

  return {
    pathOf,

    /** Validates an uploaded form field, writes it to disk and records it. */
    async save(db: Db, ownerId: number, input: unknown, kind: Kind) {
      if (!(input instanceof File)) throw badRequest("file_required", "Attach a file in the 'file' field");
      const max = kind === "image" ? LIMITS.imageMaxBytes : LIMITS.pdfMaxBytes;
      if (input.size > max) throw new ApiError(413, "file_too_large", `Maximum size is ${max} bytes`);

      const bytes = new Uint8Array(await input.arrayBuffer());
      const mime = sniffMime(bytes);
      const ok = kind === "pdf" ? mime === "application/pdf" : mime?.startsWith("image/");
      if (!mime || !ok) {
        throw new ApiError(415, "unsupported_file", kind === "pdf" ? "Only PDF files" : "Only PNG, JPEG, GIF or WebP");
      }

      const id = crypto.randomUUID();
      await Bun.write(pathOf(id), bytes);
      const name = input.name.replace(/[\u0000-\u001f\u007f/\\]/g, "_").slice(-200) || "file";
      const [row] = await db
        .insert(files)
        .values({ id, ownerId, kind, mime, name, sizeBytes: bytes.length })
        .returning();
      return row!;
    },

    async remove(db: Db, id: string) {
      await db.delete(files).where(eq(files.id, id));
      await unlink(pathOf(id)).catch(() => {}); // already gone is fine
    },
  };
}

export type Storage = ReturnType<typeof createStorage>;
