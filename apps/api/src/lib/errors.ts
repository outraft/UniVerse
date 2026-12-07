/**
 * Throw ApiError anywhere in a request; app.ts turns it into the JSON shape
 * `ApiErrorBody` from @universe/shared. `code` is stable and machine-readable
 * (the frontend switches on it); `message` is for humans.
 */
import type { ContentfulStatusCode } from "hono/utils/http-status";

export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new ApiError(404, "not_found", `${what} not found`);
export const forbidden = (message = "Not allowed") => new ApiError(403, "forbidden", message);
export const badRequest = (code: string, message: string) => new ApiError(400, code, message);
