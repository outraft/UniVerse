/** Input parsing. Every value from the client goes through one of these. */
import type { Context } from "hono";
import { z } from "zod";
import { LIMITS } from "@universe/shared";
import { ApiError, badRequest, notFound } from "./errors";

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    throw new ApiError(400, "validation_failed", "Invalid input", details);
  }
  return result.data;
}

export async function parseJson<T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> {
  const body: unknown = await c.req.json().catch(() => {
    throw badRequest("invalid_json", "Request body must be JSON");
  });
  return parse(schema, body);
}

const MAX_ID = 2_147_483_647; // Postgres integer
export const idSchema = z.coerce.number().int().positive().max(MAX_ID);

/** Reads a numeric path parameter; anything that is not a valid id is a 404. */
export function paramId(c: Context, name = "id"): number {
  const result = idSchema.safeParse(c.req.param(name));
  if (!result.success) throw notFound("Resource");
  return result.data;
}

/** ?cursor=&limit= , shared by every paginated list. Spread `.shape` to add filters. */
export const pageQuery = z.object({
  cursor: idSchema.optional(),
  limit: z.coerce.number().int().min(1).max(LIMITS.pageSizeMax).default(LIMITS.pageSizeDefault),
});

/** A required, trimmed, non-empty string. */
export const text = (max: number) => z.string().trim().min(1).max(max);
