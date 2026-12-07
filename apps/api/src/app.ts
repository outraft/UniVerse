/**
 * Builds the HTTP application: global middleware, route mounting and the single
 * error handler. It does not listen on a port; server.ts does that.
 */
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { LIMITS, type ApiErrorBody } from "@universe/shared";
import type { AppEnv, Deps } from "./context";
import { ApiError } from "./lib/errors";
import { requireAuth } from "./middleware/auth";
import { authRoutes } from "./modules/auth/routes";
import { courseRoutes } from "./modules/courses/routes";
import { fileRoutes } from "./modules/files/routes";
import { friendRoutes } from "./modules/friends/routes";
import { messageRoutes } from "./modules/messages/routes";
import { noteRoutes } from "./modules/notes/routes";
import { postRoutes } from "./modules/posts/routes";
import { searchRoutes } from "./modules/search/routes";
import { userRoutes } from "./modules/users/routes";

/** Largest upload plus room for the multipart envelope and text fields. */
export const MAX_BODY_BYTES = LIMITS.pdfMaxBytes + 256 * 1024;

export function createApp(deps: Deps) {
  const app = new Hono<AppEnv>();

  app.use("*", secureHeaders({ crossOriginResourcePolicy: false }));
  app.use("*", cors({ origin: deps.env.CORS_ORIGINS, exposeHeaders: ["Content-Disposition"] }));
  app.use(
    "*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: () => {
        throw new ApiError(413, "body_too_large", "Request body is too large");
      },
    }),
  );

  app.get("/health", (c) => c.json({ ok: true }));
  app.route("/auth", authRoutes(deps));
  app.route("/files", fileRoutes(deps)); // handles its own auth (GET is public)

  // Everything below requires a session. A new module goes into this table.
  const protectedRoutes = {
    "/users": userRoutes,
    "/posts": postRoutes,
    "/notes": noteRoutes,
    "/courses": courseRoutes,
    "/friends": friendRoutes,
    "/messages": messageRoutes,
    "/search": searchRoutes,
  };
  for (const [path, routes] of Object.entries(protectedRoutes)) {
    app.use(`${path}/*`, requireAuth(deps.db)); // "/x/*" also matches "/x"
    app.route(path, routes(deps));
  }

  app.notFound((c) => c.json<ApiErrorBody>({ error: { code: "not_found", message: "No such route" } }, 404));
  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json<ApiErrorBody>({ error: { code: err.code, message: err.message, details: err.details } }, err.status);
    }
    if (err instanceof HTTPException) {
      return c.json<ApiErrorBody>({ error: { code: "http_error", message: err.message } }, err.status);
    }
    console.error(err);
    return c.json<ApiErrorBody>({ error: { code: "internal", message: "Something went wrong" } }, 500);
  });

  return app;
}
