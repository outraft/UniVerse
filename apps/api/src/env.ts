/**
 * Environment configuration, validated once at startup so that a bad value
 * fails loudly here instead of somewhere deep in a request.
 * Bun loads apps/api/.env automatically. See .env.example.
 */
import { z } from "zod";

/** "a, b,c" -> ["a","b","c"] */
const list = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean));

/** Treats `FOO=` (empty) the same as unset. */
const optional = z
  .string()
  .optional()
  .transform((s) => s || undefined);

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  /** postgres://... for a real server. Unset = embedded PGlite under DATA_DIR. */
  DATABASE_URL: optional,
  /** Holds the embedded database and uploaded files. */
  DATA_DIR: z.string().default("./data"),
  /** Browser origins allowed to call the API. */
  CORS_ORIGINS: list("http://localhost:5173"),
  /** Student domains accepted in addition to *.edu.tr */
  EXTRA_STUDENT_DOMAINS: list(""),
  /** Unset = confirmation codes are printed to the console (development only). */
  RESEND_API_KEY: optional,
  MAIL_FROM: z.string().default("UniVerse <no-reply@example.com>"),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const env = schema.parse(source);
  if (env.NODE_ENV === "production" && !env.RESEND_API_KEY) {
    // The console mailer would log secrets and nobody would receive a code.
    throw new Error("RESEND_API_KEY is required in production");
  }
  return env;
}
