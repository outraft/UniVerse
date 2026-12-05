/** Entry point: `bun run dev` / `bun run start`. */
import { loadEnv } from "./env";
import { startServer } from "./server";

const { server, stop } = await startServer(loadEnv());
console.log(`UniVerse API listening on http://localhost:${server.port}`);

// Close the database cleanly; important for the embedded one.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void stop().then(() => process.exit(0)));
}
