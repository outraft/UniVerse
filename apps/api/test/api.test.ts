/**
 * End-to-end tests over real HTTP and WebSocket, against an in-memory database.
 * Run with `bun test` from the repo root.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Conversation, Course, Note, Page, Post, SearchResults, ServerEvent, Session } from "@universe/shared";
import { loadEnv } from "../src/env";
import { universityDomain } from "../src/modules/auth/studentEmail";
import { startServer } from "../src/server";

const dataDir = mkdtempSync(join(tmpdir(), "universe-test-"));
const codes = new Map<string, string>();
let app: Awaited<ReturnType<typeof startServer>>;
let base: string;
let elif: Session;
let can: Session;
let zeynep: Session;

/** JSON or multipart request; returns status and parsed body. */
async function call<T = any>(method: string, path: string, token?: string, body?: unknown) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload: string | FormData | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    payload = JSON.stringify(body);
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(base + path, { method, headers, body: payload });
  const isJson = res.headers.get("content-type")?.includes("json");
  return { status: res.status, body: (isJson ? await res.json() : await res.text()) as T };
}

async function signUp(email: string, name: string): Promise<Session> {
  const password = "password123";
  expect((await call("POST", "/auth/register", undefined, { email, password, name })).status).toBe(201);
  const res = await call<Session>("POST", "/auth/verify", undefined, { email, password, code: codes.get(email) });
  expect(res.status).toBe(200);
  return res.body;
}

function upload(name: string, content: string | Uint8Array<ArrayBuffer>, fields: Record<string, string> = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  form.set("file", new File([content], name));
  return form;
}

beforeAll(async () => {
  const env = loadEnv({ NODE_ENV: "test", PORT: "0", DATA_DIR: dataDir });
  app = await startServer(env, { inMemoryDb: true, mailer: { sendCode: async (to, code) => void codes.set(to, code) } });
  base = `http://localhost:${app.server.port}`;
  elif = await signUp("elif@itu.edu.tr", "Elif Demir");
  can = await signUp("can@ogr.itu.edu.tr", "Can Yılmaz");
  zeynep = await signUp("zeynep@metu.edu.tr", "Zeynep Kaya");
}, 60_000);

afterAll(async () => {
  await app?.stop();
  rmSync(dataDir, { recursive: true, force: true });
});

describe("auth", () => {
  test("recognises student domains", () => {
    expect(universityDomain("a@ogr.itu.edu.tr", [])).toBe("itu.edu.tr");
    expect(universityDomain("a@gmail.com", [])).toBeNull();
    expect(universityDomain("a@edu.tr", [])).toBeNull();
    expect(universityDomain("a@fakeedu.tr", [])).toBeNull();
    expect(universityDomain("a@cs.mit.edu", ["mit.edu"])).toBe("mit.edu");
  });

  test("rejects non-students, duplicates and anonymous access", async () => {
    const body = { email: "x@gmail.com", password: "password123", name: "X" };
    expect((await call("POST", "/auth/register", undefined, body)).body.error.code).toBe("not_student_email");
    expect((await call("POST", "/auth/register", undefined, { ...body, email: "elif@itu.edu.tr" })).status).toBe(409);
    for (const path of ["/posts", "/posts/1", "/users/me", "/notes", "/courses", "/friends", "/messages/1", "/search?q=a"]) {
      expect((await call("GET", path)).status).toBe(401);
    }
  });

  test("unverified accounts cannot sign in and codes lock after 5 tries", async () => {
    const creds = { email: "new@itu.edu.tr", password: "password123" };
    await call("POST", "/auth/register", undefined, { ...creds, name: "New" });
    expect((await call("POST", "/auth/login", undefined, creds)).body.error.code).toBe("not_verified");
    const right = codes.get(creds.email)!;
    const wrong = right === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      expect((await call("POST", "/auth/verify", undefined, { ...creds, code: wrong })).body.error.code).toBe("wrong_code");
    }
    expect((await call("POST", "/auth/verify", undefined, { ...creds, code: right })).body.error.code).toBe("code_expired");
  });

  test("logout revokes the token", async () => {
    const res = await call<Session>("POST", "/auth/login", undefined, { email: "elif@itu.edu.tr", password: "password123" });
    expect((await call("POST", "/auth/logout", res.body.token)).status).toBe(204);
    expect((await call("GET", "/users/me", res.body.token)).status).toBe(401);
    expect((await call("GET", "/users/me", elif.token)).status).toBe(200);
  });
});

describe("feed", () => {
  test("images, likes, comments, scopes and pagination", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
    const image = await call("POST", "/files", elif.token, upload("a.png", png));
    expect(image.status).toBe(201);
    expect((await fetch(base + image.body.url)).headers.get("content-type")).toBe("image/png");
    expect((await call("POST", "/files", elif.token, upload("a.png", "<script>"))).status).toBe(415);
    // someone else's upload cannot be attached
    expect((await call("POST", "/posts", can.token, { body: "x", imageId: image.body.id })).status).toBe(400);

    const mine = await call<Post>("POST", "/posts", elif.token, { body: "Football!", imageId: image.body.id });
    const other = await call<Post>("POST", "/posts", zeynep.token, { body: "Hackathon teammates?" });
    await call("PUT", `/posts/${mine.body.id}/like`, can.token);
    await call("PUT", `/posts/${mine.body.id}/like`, can.token);
    await call("POST", `/posts/${mine.body.id}/comments`, can.token, { body: "Great game" });

    const ids = async (scope: string) =>
      (await call<Page<Post>>("GET", `/posts?scope=${scope}`, can.token)).body.items.map((p) => p.id);
    expect(await ids("all")).toEqual([other.body.id, mine.body.id]);
    expect(await ids("university")).toEqual([mine.body.id]);
    expect(await ids("friends")).toEqual([]);

    const post = (await call<Post>("GET", `/posts/${mine.body.id}`, can.token)).body;
    expect(post).toMatchObject({ likeCount: 1, commentCount: 1, likedByMe: true });
    expect((await call("DELETE", `/posts/${mine.body.id}`, can.token)).status).toBe(403);

    const first = (await call<Page<Post>>("GET", "/posts?limit=1", can.token)).body;
    const second = (await call<Page<Post>>("GET", `/posts?limit=1&cursor=${first.nextCursor}`, can.token)).body;
    expect(second.items[0]!.id).toBe(mine.body.id);
    expect(second.nextCursor).toBeNull();
  });
});

describe("friends and messages", () => {
  test("request, accept, then friends scope", async () => {
    await call("POST", `/friends/requests/${elif.user.id}`, can.token);
    expect((await call("GET", "/friends/requests", elif.token)).body.incoming).toHaveLength(1);
    expect((await call("POST", `/friends/requests/${elif.user.id}/accept`, can.token)).status).toBe(404);
    const accepted = await call("POST", `/friends/requests/${can.user.id}/accept`, elif.token);
    expect(accepted.body.friendStatus).toBe("friends");
    const feed = (await call<Page<Post>>("GET", "/posts?scope=friends", can.token)).body.items;
    expect(feed.map((p) => p.author.id)).toEqual([elif.user.id]);
  });

  test("live delivery, conversations and read receipts", async () => {
    const ws = new WebSocket(base.replace("http", "ws") + "/ws");
    const events: ServerEvent[] = [];
    const waitFor = async (type: ServerEvent["type"]) => {
      for (let i = 0; i < 200; i++) {
        if (events.some((e) => e.type === type)) return;
        await Bun.sleep(10);
      }
      throw new Error(`no ${type} event`);
    };
    ws.onmessage = (m) => events.push(JSON.parse(String(m.data)));
    await new Promise((resolve) => (ws.onopen = resolve));
    ws.send(JSON.stringify({ type: "auth", token: elif.token }));
    await waitFor("ready");

    await call("POST", `/messages/${elif.user.id}`, can.token, { body: "one" });
    await call("POST", `/messages/${elif.user.id}`, can.token, { body: "two" });
    await call("POST", `/messages/${elif.user.id}`, zeynep.token, { body: "hello" });
    await waitFor("message.new");
    ws.close();

    const list = (await call<{ items: Conversation[] }>("GET", "/messages/conversations", elif.token)).body.items;
    expect(list.map((x) => [x.user.id, x.lastMessage.body, x.unreadCount])).toEqual([
      [zeynep.user.id, "hello", 1],
      [can.user.id, "two", 2],
    ]);
    expect((await call("POST", `/messages/${can.user.id}/read`, elif.token)).body.updated).toBe(2);
  });
});

describe("courses, notes and search", () => {
  test("share a note, download it, find it", async () => {
    const course = await call<Course>("POST", "/courses", can.token, { code: "mat 102", name: "Calculus II" });
    expect(course.body).toMatchObject({ code: "MAT102", memberCount: 1, joinedByMe: true });
    expect((await call("POST", "/courses", elif.token, { code: "MAT102", name: "dup" })).status).toBe(409);

    const bad = await call("POST", "/notes", can.token, upload("a.pdf", "nope", { title: "Bad" }));
    expect(bad.status).toBe(415);
    const note = await call<Note>(
      "POST",
      "/notes",
      can.token,
      upload("özet.pdf", "%PDF-1.4\n", { title: "Calculus II Midterm Summary", courseId: String(course.body.id) }),
    );
    expect(note.status).toBe(201);
    expect((await call("GET", note.body.downloadUrl)).status).toBe(401);
    expect((await call<string>("GET", note.body.downloadUrl, elif.token)).body).toStartWith("%PDF");

    const feed = (await call<Page<Post>>("GET", "/posts?limit=1", elif.token)).body.items[0]!;
    expect(feed.body).toBe("Shared a note: Calculus II Midterm Summary (PDF)");
    expect(feed.note?.downloadCount).toBe(1);

    const search = async (q: string) =>
      (await call<SearchResults>("GET", `/search?q=${encodeURIComponent(q)}`, elif.token)).body;
    expect((await search("yilmaz")).users.map((u) => u.id)).toEqual([can.user.id]);
    expect((await search("calculus")).notes).toHaveLength(1);
    expect((await search("mat1")).courses).toHaveLength(1);
    expect((await search("%")).users).toHaveLength(0);

    expect((await call("DELETE", `/notes/${note.body.id}`, can.token)).status).toBe(204);
    expect((await call("GET", `/posts/${feed.id}`, elif.token)).status).toBe(404);
  });
});
