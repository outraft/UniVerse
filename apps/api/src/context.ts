/**
 * Shared wiring types. `Deps` is everything a route module needs; modules get
 * it as an argument (no global singletons) so tests can pass fakes.
 */
import type { Db } from "./db/client";
import type { Env } from "./env";
import type { Mailer } from "./lib/mailer";
import type { Storage } from "./lib/storage";
import type { Hub } from "./realtime/hub";

export interface Deps {
  env: Env;
  db: Db;
  mailer: Mailer;
  storage: Storage;
  hub: Hub;
}

/** Hono generics: `c.get("userId")` is set by the requireAuth middleware. */
export type AppEnv = {
  Variables: { userId: number; tokenHash: string };
  Bindings: { ip?: string };
};
