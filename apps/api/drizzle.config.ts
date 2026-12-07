// Used only by `bun run db:generate` (drizzle-kit) to turn schema.ts into SQL migrations.
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
