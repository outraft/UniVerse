/**
 * WebSocket endpoint (GET /ws) used to push events to signed-in users.
 *
 * Protocol: connect, send {type:"auth", token} within 10 s, receive
 * {type:"ready"}. The token is sent as a message, not in the URL, so it does
 * not end up in access logs. Writes happen over HTTP; the socket only pushes.
 */
import type { ServerWebSocket, WebSocketHandler } from "bun";
import type { ClientEvent, ServerEvent } from "@universe/shared";
import type { Db } from "../db/client";
import { findSession } from "../middleware/auth";

export interface SocketData {
  userId: number | null;
  tokenHash: string | null;
  authTimer?: ReturnType<typeof setTimeout>;
  expiryTimer?: ReturnType<typeof setTimeout>;
}

type Socket = ServerWebSocket<SocketData>;

const AUTH_TIMEOUT_MS = 10_000;
const MAX_TIMER_MS = 2_147_000_000; // setTimeout overflows above this
const OPEN = 1;

export function createHub() {
  /** userId -> open sockets (one per tab/device). */
  const online = new Map<number, Set<Socket>>();
  const send = (ws: Socket, event: ServerEvent) => void ws.send(JSON.stringify(event));

  return {
    /** Delivers an event to every connection of a user; no-op if offline. */
    emit(userId: number, event: ServerEvent) {
      for (const ws of online.get(userId) ?? []) send(ws, event);
    },

    /** Called on logout so a revoked session stops receiving events. */
    closeSession(tokenHash: string) {
      for (const sockets of online.values())
        for (const ws of sockets) if (ws.data.tokenHash === tokenHash) ws.close(4001, "signed out");
    },

    handlers(db: Db): WebSocketHandler<SocketData> {
      return {
        maxPayloadLength: 4096,

        open(ws) {
          ws.data.authTimer = setTimeout(() => ws.close(4001, "auth timeout"), AUTH_TIMEOUT_MS);
        },

        async message(ws, raw) {
          let event: ClientEvent;
          try {
            event = JSON.parse(String(raw));
          } catch {
            return ws.close(4000, "invalid json");
          }
          if (event?.type === "ping") return send(ws, { type: "pong" });
          if (event?.type !== "auth" || typeof event.token !== "string" || ws.data.userId !== null) return;

          const session = await findSession(db, event.token).catch(() => null);
          if (!session) return ws.close(4001, "unauthorized");
          if (ws.readyState !== OPEN || ws.data.userId !== null) return; // changed while querying

          clearTimeout(ws.data.authTimer);
          ws.data.userId = session.userId;
          ws.data.tokenHash = session.tokenHash;
          const remaining = session.expiresAt.getTime() - Date.now();
          ws.data.expiryTimer = setTimeout(() => ws.close(4001, "session expired"), Math.min(remaining, MAX_TIMER_MS));
          const set = online.get(session.userId) ?? new Set<Socket>();
          online.set(session.userId, set.add(ws));
          send(ws, { type: "ready", userId: session.userId });
        },

        close(ws) {
          clearTimeout(ws.data.authTimer);
          clearTimeout(ws.data.expiryTimer);
          if (ws.data.userId === null) return;
          const set = online.get(ws.data.userId);
          set?.delete(ws);
          if (set?.size === 0) online.delete(ws.data.userId);
        },
      };
    },
  };
}

export type Hub = ReturnType<typeof createHub>;
