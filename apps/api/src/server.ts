/**
 * Assembles dependencies and starts Bun's server: /ws goes to the WebSocket
 * hub, everything else to the Hono app.
 */
import { createApp, MAX_BODY_BYTES } from "./app";
import type { Deps } from "./context";
import { openDatabase } from "./db/client";
import type { Env } from "./env";
import { createMailer, type Mailer } from "./lib/mailer";
import { createStorage } from "./lib/storage";
import { createHub, type SocketData } from "./realtime/hub";

/** `overrides` lets tests use an in-memory database and a fake mailer. */
export async function startServer(env: Env, overrides: { mailer?: Mailer; inMemoryDb?: boolean } = {}) {
  const database = await openDatabase({ url: env.DATABASE_URL, dataDir: overrides.inMemoryDb ? null : env.DATA_DIR });
  const deps: Deps = {
    env,
    db: database.db,
    mailer: overrides.mailer ?? createMailer(env),
    storage: createStorage(env.DATA_DIR),
    hub: createHub(),
  };
  const app = createApp(deps);

  const server = Bun.serve<SocketData>({
    port: env.PORT,
    maxRequestBodySize: MAX_BODY_BYTES,
    websocket: deps.hub.handlers(deps.db),
    fetch(req, srv) {
      if (new URL(req.url).pathname === "/ws") {
        const upgraded = srv.upgrade(req, { data: { userId: null, tokenHash: null } });
        return upgraded ? undefined : new Response("Expected a WebSocket request", { status: 426 });
      }
      return app.fetch(req, { ip: srv.requestIP(req)?.address });
    },
  });

  return {
    server,
    async stop() {
      await server.stop(true);
      await database.close();
    },
  };
}
