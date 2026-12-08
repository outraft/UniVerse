# UniVerse

**A social network for verified university students.** Sign up with your `.edu.tr` address, confirm it with an emailed code, then share posts and lecture notes, join courses, make friends and chat in real time.

[![UniVerse CI](https://github.com/outraft/UniVerse/actions/workflows/ci.yml/badge.svg)](https://github.com/outraft/UniVerse/actions/workflows/ci.yml)
![Bun](https://img.shields.io/badge/Bun-1.4-000000?logo=bun)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

## Features

| Area | What you can do |
|---|---|
| **Verified sign-up** | Register with a university email and confirm it with a 6-digit code. Subdomains such as `ogr.itu.edu.tr` count as the same university. |
| **Home feed** | Post text and images, like, comment, and filter by *All Posts*, *My University* or *Friends*. |
| **Courses and notes** | Browse, create and join courses. Upload PDF lecture notes, which are announced in the feed and count their downloads. |
| **Friends** | Send, accept, decline and cancel requests, or remove a friend. |
| **Messages** | One-to-one chat delivered live over WebSocket, with unread counts and read receipts. |
| **Search** | Find students, courses and notes. Turkish letters are folded, so `yilmaz` finds `Yılmaz`. |
| **Profiles** | Set a photo, name, department and bio, and see a student's posts. |

The feed filters only change what you see. They are not privacy settings: every verified student can see every post.

## Tech stack

| Layer | Tools |
|---|---|
| Web app | React 19, Vite, plain CSS |
| API | [Hono](https://hono.dev) on [Bun](https://bun.sh), Zod validation, native WebSocket |
| Database | PostgreSQL with Drizzle ORM. Local development uses the embedded [PGlite](https://pglite.dev) |
| Shared contract | `@universe/shared`: TypeScript types and limits used by both sides |
| Testing and CI | `bun test`, Playwright, GitHub Actions |

```mermaid
flowchart LR
    web["Web app<br/>apps/web"] -- "HTTP (JSON, uploads)" --> api["API<br/>apps/api"]
    api -- "WebSocket events" --> web
    api --> db[("PostgreSQL<br/>or PGlite")]
    api --> disk[("Uploaded files<br/>on local disk")]
    api -- "confirmation codes" --> mail["Resend<br/>(console in development)"]
    shared["@universe/shared"] -.-> web
    shared -.-> api
```

## Getting started

You need [Bun](https://bun.sh) (CI uses 1.4.5). You don't need to install a database.

```sh
git clone https://github.com/outraft/UniVerse.git
cd UniVerse
bun install
bun run seed      # optional demo data; run it while the API is stopped
```

Then start the API and the web app in two terminals, both from the repository root:

```sh
bun run dev                   # terminal 1: API on http://localhost:3000
```

```sh
bun run --cwd apps/web dev    # terminal 2: web app on http://localhost:5173
```

Open <http://localhost:5173> and log in with a demo account.

| Email | Password |
|---|---|
| `elif@itu.edu.tr` | `password123` |
| `can@itu.edu.tr` | `password123` |
| `zeynep@metu.edu.tr` | `password123` |

To try live chat, log in as two different users in two browser windows.

If you register a new account in development, no email is sent. The confirmation code is printed in the API terminal.

## Configuration

Every setting is optional in development. To change one for the API, copy [`apps/api/.env.example`](apps/api/.env.example) to `apps/api/.env`.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | API port |
| `DATABASE_URL` | empty | PostgreSQL connection string. Empty means embedded PGlite |
| `DATA_DIR` | `./data` | Embedded database and uploaded files |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated origins allowed to call the API |
| `EXTRA_STUDENT_DOMAINS` | empty | Student domains accepted besides `*.edu.tr` |
| `RESEND_API_KEY` | empty | Sends real emails. Required in production |
| `MAIL_FROM` | `UniVerse <no-reply@example.com>` | Sender address |
| `NODE_ENV` | `development` | `development`, `test` or `production` |

The web app calls `http://localhost:3000` unless you set `VITE_API_URL`.

## Security

| Area | How it works |
|---|---|
| Passwords | Hashed with argon2id, 8 to 128 characters |
| Sessions | Random bearer tokens that last 30 days. Only their hash is stored, and logout revokes them |
| Email codes | 6 digits, valid for 15 minutes, 5 attempts |
| Rate limits | Applied to the sign-up and sign-in routes, per account and per IP |
| Uploads | Type is checked from the file's contents, not its name. Images up to 5 MB, PDFs up to 20 MB |
| Input and headers | Request input is validated with Zod. CORS allow-list and secure headers are on |

Uploaded images are readable by anyone who has their URL, which contains a random ID. PDF notes require a signed-in user.

## Data model

The main tables and how they relate. The full definition is in [`schema.ts`](apps/api/src/db/schema.ts).

```mermaid
erDiagram
    universities ||--o{ users : has
    universities ||--o{ courses : offers
    users ||--o{ posts : writes
    users ||--o{ comments : writes
    users ||--o{ likes : gives
    users ||--o{ notes : uploads
    users ||--o{ course_members : joins
    users ||--o{ friendships : "requests or receives"
    users ||--o{ messages : "sends or receives"
    courses ||--o{ course_members : includes
    courses |o--o{ notes : groups
    posts ||--o{ comments : has
    posts ||--o{ likes : has
    notes |o--o{ posts : "announced by"
```

## Project structure

```
UniVerse/
├── apps/
│   ├── api/                 Backend
│   │   ├── src/modules/     auth, users, posts, notes, courses, friends, messages, files, search
│   │   ├── src/db/          schema and connection
│   │   ├── src/realtime/    WebSocket hub
│   │   ├── drizzle/         generated SQL migrations
│   │   ├── scripts/         demo data seeder
│   │   └── test/            API tests
│   └── web/                 Frontend
│       ├── src/pages/       one file per screen
│       ├── src/components/  shared UI pieces
│       ├── src/services/    API client
│       └── e2e/             Playwright tests
├── packages/shared/         API types and limits
└── .github/workflows/       CI pipeline
```

## Scripts

Run these from the repository root.

| Command | What it does |
|---|---|
| `bun run dev` | Start the API and restart it on changes |
| `bun run --cwd apps/api start` | Start the API without watching |
| `bun run --cwd apps/web dev` | Start the web app |
| `bun run --cwd apps/web build` | Build the web app into `apps/web/dist` |
| `bun run seed` | Add demo data |
| `bun test` | Run the API tests |
| `bun run typecheck` | Typecheck the shared package and the API |
| `bun run --cwd apps/api db:generate` | Create a migration after editing `schema.ts` |

## Testing

```sh
bun run typecheck                # shared package and API
bun run --cwd apps/web build     # typecheck and build the web app
bun test                         # API tests over real HTTP and WebSocket
```

The browser tests need the seeded data and both servers running. In a third terminal (bash syntax):

```sh
cd apps/web
bunx playwright install chromium    # first time only
QA_EMAIL=elif@itu.edu.tr QA_PASSWORD=password123 bunx playwright test
```

On Windows, see the [end-to-end test guide](apps/web/e2e/README.md) for Command Prompt syntax.

On every push and pull request, CI runs the typecheck, API tests, web build and browser tests, then uploads a release package.

## Deployment

The repository has no hosting setup; CI stops at the `universe-release` artifact, which holds the source and the built web app and is kept for 30 days.

1. **API:** set `NODE_ENV=production`, `DATABASE_URL`, `RESEND_API_KEY`, `MAIL_FROM` and `CORS_ORIGINS`, then run `bun run --cwd apps/api start`. Migrations are applied at startup.
2. **Web app:** build it with `VITE_API_URL` set to the public API address, then serve `apps/web/dist` from any static host. The API does not serve it.
3. **Storage:** keep `DATA_DIR` on a persistent volume, because uploads are written there.

The `universe-release` package is built with the default API address, so rebuild the web app for any other one.

## Contributing

- Put request and response types in `packages/shared`, so the API and web app stay in step.
- After changing the database schema, generate a migration and commit it. Don't edit migrations by hand.
- Run the typecheck, tests and web build before opening a pull request.
- Review ownership is set in [`CODEOWNERS`](.github/CODEOWNERS).

## API

The [API documentation](apps/api/README.md) lists every endpoint, the error format, pagination and the WebSocket events.

## Current limitations

- The web app keeps the session in memory, so refreshing the page logs you out.
- Not built yet: password reset, account deletion, a notifications screen, moderation and reporting.
- Uploads are stored on local disk, and rate limits live in memory, so run a single API instance.
- The API has been run with PGlite only. The external PostgreSQL path is still untested.

## License

[MIT](LICENSE)
