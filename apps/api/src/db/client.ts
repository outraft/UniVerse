/**
 * Opens the database and applies pending migrations.
 *  - DATABASE_URL set   -> a real Postgres server (Bun's built-in SQL driver).
 *  - DATABASE_URL unset -> PGlite, a Postgres compiled to WASM that runs inside
 *    this process, so nothing needs installing for development or tests.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

/** Driver-independent database type; use this in function signatures. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface Database {
  db: Db;
  close: () => Promise<void>;
}

const migrationsFolder = join(import.meta.dir, "../../drizzle");

/** `dataDir: null` gives a throwaway in-memory database (used by tests). */
export async function openDatabase(opts: { url?: string; dataDir: string | null }): Promise<Database> {
  if (opts.url) {
    const { SQL } = await import("bun");
    const { drizzle } = await import("drizzle-orm/bun-sql");
    const { migrate } = await import("drizzle-orm/bun-sql/migrator");
    const client = new SQL(opts.url);
    const db = drizzle({ client, schema });
    await migrate(db, { migrationsFolder });
    return { db, close: () => client.close() };
  }

  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  let path: string | undefined;
  if (opts.dataDir) {
    mkdirSync(opts.dataDir, { recursive: true });
    path = join(opts.dataDir, "pglite");
  }
  const client = new PGlite(path);
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder });
  return { db, close: () => client.close() };
}
