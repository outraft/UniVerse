import { test, expect, type Page } from "@playwright/test";
import type { Session, Post } from "@universe/shared";

const API = "http://localhost:3000";
const email = process.env.QA_EMAIL;
const password = process.env.QA_PASSWORD;

// Test credentials are supplied locally through environment variables.
// Run against seeded development data only; never point this suite at production.
test.beforeAll(() => {
  if (!email || !password) {
    throw new Error("Set QA_EMAIL and QA_PASSWORD for a local verified demo account before running E2E tests.");
  }
});

async function openLogin(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
}

async function enterCredentials(page: Page, secret: string) {
  await page.getByLabel("University email").fill(email!);
  await page.getByLabel("Password").fill(secret);
}

async function signIn(page: Page): Promise<Session> {
  await openLogin(page);
  await enterCredentials(page, password!);
  const response = page.waitForResponse(r => r.url() === `${API}/auth/login` && r.request().method() === "POST");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  const result = await response;
  expect(result.status()).toBe(200);
  const session = await result.json() as Session;
  await expect(page.getByRole("heading", { name: "Home Feed" })).toBeVisible();
  await expect(page.getByRole("button", { name: "All Posts", exact: true })).toBeEnabled();
  return session;
}

function nav(page: Page, name: string) {
  return page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name, exact: true });
}

async function openComposer(page: Page) {
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test("E2E-01 valid login and logout", async ({ page }) => {
  await signIn(page);
  await page.locator(".uv-sidebar").getByRole("button", { name: "Log out", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("E2E-02 invalid password shows an error and stays on login", async ({ page }) => {
  await openLogin(page);
  await enterCredentials(page, `${password!}-wrong`);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Wrong email or password");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("E2E-03 empty login is rejected by the form", async ({ page }) => {
  await openLogin(page);
  let submitted = false;
  page.on("request", r => { if (r.url() === `${API}/auth/login` && r.method() === "POST") submitted = true; });
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByLabel("University email")).toBeFocused();
  expect(await page.getByLabel("University email").evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
  expect(submitted).toBe(false);
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("E2E-04 unmatched student search has an empty state", async ({ page }) => {
  await signIn(page);
  await nav(page, "Explore").click();
  await page.getByLabel("Search students, courses, notes").fill(`qa-no-match-${Date.now()}`);
  await page.getByRole("main").getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("No matching results.", { exact: true })).toBeVisible();
});

test("E2E-05 settings and own profile display the authenticated account", async ({ page }) => {
  const session = await signIn(page);
  await nav(page, "Settings").click();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(main.getByText(session.user.email, { exact: true })).toBeVisible();
  await main.getByRole("button", { name: "View profile", exact: true }).click();
  await expect(main.getByRole("heading", { name: `${session.user.name} Verified`, exact: true })).toBeVisible();
  await expect(main.getByRole("button", { name: "Edit Profile", exact: true })).toBeVisible();
});

test("E2E-06 post composer rejects blank input and limits text to 5000 characters", async ({ page }) => {
  await signIn(page);
  const dialog = await openComposer(page);
  const input = dialog.getByRole("textbox");
  const publish = dialog.getByRole("button", { name: "Publish", exact: true });
  await expect(publish).toBeDisabled();
  await input.fill("   ");
  await expect(publish).toBeDisabled();
  await input.fill("A".repeat(4999));
  await expect(publish).toBeEnabled();
  await input.press("End");
  await input.pressSequentially("A");
  await expect(input).toHaveValue("A".repeat(5000));
  await input.pressSequentially("A");
  await expect(input).toHaveValue("A".repeat(5000));
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).not.toBeVisible();
});

test("E2E-07 create, like, unlike, comment and delete a real post", async ({ page, request }) => {
  const session = await signIn(page);
  const text = `QA automated post ${Date.now()}`;
  const comment = `QA comment ${Date.now()}`;
  let postId: number | undefined;
  try {
    const dialog = await openComposer(page);
    await dialog.getByRole("textbox").fill(text);
    const response = page.waitForResponse(r => r.url() === `${API}/posts` && r.request().method() === "POST");
    await dialog.getByRole("button", { name: "Publish", exact: true }).click();
    const result = await response;
    expect(result.status()).toBe(201);
    postId = (await result.json() as Post).id;
    const card = page.getByRole("article").filter({ hasText: text });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Like · 0", exact: true }).click();
    await expect(card.getByRole("button", { name: "Liked · 1", exact: true })).toBeVisible();
    await card.getByRole("button", { name: "Liked · 1", exact: true }).click();
    await expect(card.getByRole("button", { name: "Like · 0", exact: true })).toBeVisible();
    await card.getByRole("button", { name: "Comment · 0", exact: true }).click();
    await card.getByLabel("Write a comment").fill(comment);
    await card.getByRole("button", { name: "Send", exact: true }).click();
    await expect(card.getByText(comment, { exact: true })).toBeVisible();
    await expect(card.getByRole("button", { name: "Comment · 1", exact: true })).toBeVisible();
    page.once("dialog", d => d.accept());
    await card.locator(".uv-actions").getByRole("button", { name: "Delete", exact: true }).click();
    await expect(card).toHaveCount(0);
    postId = undefined;
  } finally {
    // Clean up our own temporary record if an assertion fails before UI deletion.
    if (postId !== undefined) {
      const cleanup = await request.delete(`${API}/posts/${postId}`, { headers: { Authorization: `Bearer ${session.token}` } });
      if (![204, 404].includes(cleanup.status())) throw new Error(`QA post cleanup failed (${cleanup.status()}).`);
    }
  }
});

test("E2E-08 revoked token on a protected API request returns the UI to login", async ({ page, request }) => {
  const session = await signIn(page);
  const logout = await request.post(`${API}/auth/logout`, { headers: { Authorization: `Bearer ${session.token}` } });
  expect(logout.status()).toBe(204);
  const rejected = page.waitForResponse(r => r.url().startsWith(`${API}/posts?`) && r.status() === 401);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await rejected;
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toHaveCount(0);
});
