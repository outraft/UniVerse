# UniVerse API

Backend for UniVerse. This file is the handoff for whoever builds the frontend or wires it to the API.

## Run it

```sh
bun install        # repo root
bun run seed       # optional demo data (run while the server is stopped)
bun run dev        # http://localhost:3000
bun test           # end-to-end tests
bun run typecheck
```

No database install is needed: without `DATABASE_URL` an embedded Postgres (PGlite) stores data in `apps/api/data/`. Settings are listed in [.env.example](.env.example).

Demo accounts after seeding (password `password123`): `elif@itu.edu.tr`, `can@itu.edu.tr`, `zeynep@metu.edu.tr`. The seeded photo and PDF are tiny placeholders.

## Rules for the client

- **Types:** import them from `@universe/shared` ([source](../../packages/shared/src/index.ts)). Add `"@universe/shared": "workspace:*"` to `apps/web/package.json`.
- **Auth:** send `Authorization: Bearer <token>`. Tokens last 30 days. On `401`, return to the login screen.
- **CORS:** the frontend's origin must be in `CORS_ORIGINS` (default `http://localhost:5173`).
- **Bodies:** JSON, except the two uploads (`multipart/form-data`).
- **Errors:** `{ "error": { "code", "message", "details?" } }`. Switch on `code`.
- **Lists:** `?limit=` (default 20, max 50) and `?cursor=`. The response is `{ items, nextCursor }`; `nextCursor: null` means the end.
- **URLs:** `imageUrl`, `avatarUrl` and `downloadUrl` are relative to the API origin; prefix them.
- **Images** work directly in `<img src>`. **PDF downloads** need the header, so `fetch` them and save the blob.

## Endpoints

Everything needs a token except `/health`, `/auth/*` (apart from logout) and `GET /files/:id`.

### Auth

| Method and path | Body | Returns |
|---|---|---|
| `POST /auth/register` | `{email, password, name}` | `201 {ok}`, and a 6-digit code is emailed |
| `POST /auth/verify` | `{email, password, code}` | `Session` |
| `POST /auth/resend` | `{email}` | `{ok}` (at most one mail per minute) |
| `POST /auth/login` | `{email, password}` | `Session` |
| `POST /auth/logout` | none | `204` |

- Only `*.edu.tr` addresses (plus `EXTRA_STUDENT_DOMAINS`) can register.
- `verify` needs the password again, so keep it in memory between the two screens.
- A code lasts 15 minutes and allows 5 attempts.
- In development the code is printed in the server console.
- Error codes: `not_student_email`, `email_taken`, `invalid_credentials`, `not_verified`, `already_verified`, `wrong_code`, `code_expired`, `rate_limited`, `mail_failed`.

### Home feed

| Method and path | Body / query | Returns |
|---|---|---|
| `GET /posts` | `scope=all\|university\|friends` | `Page<Post>`, newest first |
| `POST /posts` | `{body, imageId?}` | `201 Post` |
| `GET /posts/:id` | | `Post` |
| `DELETE /posts/:id` | author only | `204` |
| `PUT /posts/:id/like`, `DELETE /posts/:id/like` | | `Post` |
| `GET /posts/:id/comments` | | `Page<Comment>`, **oldest** first |
| `POST /posts/:id/comments` | `{body}` | `201 Comment` |
| `DELETE /posts/:id/comments/:commentId` | comment or post author | `204` |
| `POST /files` | multipart: `file` (PNG, JPEG, GIF, WebP, up to 5 MB) | `201 UploadedImage` |
| `GET /files/:id` | public | image bytes |

To post a photo, call `POST /files`, then pass the returned `id` as `imageId`.
The three scopes are viewing filters, not privacy settings. `friends` includes your own posts.

### Notes and courses

| Method and path | Body / query | Returns |
|---|---|---|
| `GET /notes` | `courseId=`, `uploaderId=` | `Page<Note>` |
| `POST /notes` | multipart: `file` (PDF, up to 20 MB), `title`, `courseId?`, `body?` | `201 Note` (also creates a feed post) |
| `GET /notes/:id` | | `Note` |
| `GET /notes/:id/download` | | PDF; increments `downloadCount` |
| `DELETE /notes/:id` | uploader only; removes its posts too | `204` |
| `GET /courses` | `filter=university\|mine\|all`, `q=` | `Page<Course>` |
| `POST /courses` | `{code, name}` | `201 Course` in your university, already joined |
| `GET /courses/:id` | | `Course` |
| `PUT /courses/:id/membership`, `DELETE ...` | join / leave | `Course` |

### People

| Method and path | Body | Returns |
|---|---|---|
| `GET /users/me` | | `Me` |
| `PATCH /users/me` | `{name?, bio?, department?, avatarId?}` (`avatarId: null` removes it) | `Me` |
| `GET /users/:id` | | `UserProfile` (use `friendStatus` for the button) |
| `GET /users/:id/posts` | | `Page<Post>` |
| `GET /friends` | | `{items: UserSummary[]}` |
| `GET /friends/requests` | | `FriendRequests` |
| `POST /friends/requests/:userId` | send (accepts theirs if one is pending) | `UserProfile` |
| `POST /friends/requests/:userId/accept` | | `UserProfile` |
| `DELETE /friends/:userId` | unfriend, decline or cancel | `204` |
| `GET /search?q=` | | `SearchResults` (up to 8 of each; ignores Turkish accents) |

### Messages

| Method and path | Body | Returns |
|---|---|---|
| `GET /messages/conversations` | | `{items: Conversation[]}` (100 most recent) |
| `GET /messages/:userId` | | `Page<Message>`, newest first |
| `POST /messages/:userId` | `{body}` | `201 Message` |
| `POST /messages/:userId/read` | | `{updated}` |

## Live updates (WebSocket)

```ts
const ws = new WebSocket("ws://localhost:3000/ws");
ws.onopen = () => ws.send(JSON.stringify({ type: "auth", token })); // within 10 s
ws.onmessage = (m) => {
  const event: ServerEvent = JSON.parse(m.data); // "ready", "message.new", ...
};
```

Events are listed in `ServerEvent`. `message.new` also goes to the sender, so de-duplicate by `message.id`. Events are not replayed: after reconnecting, reload over HTTP. Close code `4001` means the session is no longer valid.

## Code map

```
src/index.ts       entry point
src/server.ts      Bun server: HTTP + /ws
src/app.ts         middleware, route table, error handler
src/env.ts         settings
src/db/            schema.ts (source of truth), connection + migrations
src/lib/           errors, validation, pagination, crypto, mail, storage, search
src/middleware/    auth, rate limit
src/modules/<x>/   routes.ts (HTTP) and service.ts (queries that build responses)
src/realtime/      WebSocket hub
drizzle/           generated SQL migrations (do not edit by hand)
```

After changing `schema.ts`, run `bun run db:generate` inside `apps/api` and commit the new migration.

## Before going live

- Set `NODE_ENV=production`, `DATABASE_URL`, `RESEND_API_KEY`, `MAIL_FROM`, `CORS_ORIGINS`. **The real-Postgres path has not been run yet**; tests and local runs used PGlite.
- Uploads are on local disk (`DATA_DIR/uploads`): use a persistent volume, or replace `lib/storage.ts`.
- Rate limits and WebSocket presence are in memory, so run a single instance. Behind a reverse proxy, the per-IP limit sees the proxy's address.
- Not built: password reset, changing or deleting accounts, notifications, moderation and reporting, cleanup of uploads that were never used or whose post was deleted.
