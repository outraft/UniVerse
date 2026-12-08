# Frontend end-to-end tests

These Playwright tests exercise the existing local UniVerse API through Chromium, without mocks. They are separate from `bun test` (the API suite). Use a verified, seeded development account; never run against production.

Start the API at `http://localhost:3000` and Vite at `http://localhost:5173` in separate terminals. Do not reseed an existing database just to run these tests. In a third Windows CMD, from `apps/web`:

```cmd
bunx playwright install chromium
set "QA_EMAIL=your-local-demo-email"
set "QA_PASSWORD=your-local-demo-password"
bunx playwright test --config playwright.config.ts
set "QA_EMAIL="
set "QA_PASSWORD="
```

The Chromium download is only needed once; Playwright itself comes with `bun install`. Tests run sequentially; repeated sign-ins within 15 minutes may trigger the API's per-account authentication rate limiter (10 attempts), so avoid repeated full-suite runs without waiting or using another verified demo account.

| ID | Scenario |
|---|---|
| E2E-01 | Login and logout |
| E2E-02 | Wrong password |
| E2E-03 | Empty login validation |
| E2E-04 | Empty search result |
| E2E-05 | Account and own profile |
| E2E-06 | Blank post and text-length UI boundary |
| E2E-07 | Create, like, unlike, comment, delete |
| E2E-08 | Revoke token, verify 401 redirects to login |

The post lifecycle test creates a unique temporary post and removes it through the UI, with API cleanup on assertion failure. Session revocation uses the real API. The text-boundary test checks the UI constraint, not server-side acceptance of the maximum-length payload. Test outputs are ignored; traces, screenshots and videos are disabled to reduce accidental credential capture. No test password is committed. CI also runs this suite on every push and pull request, against freshly seeded data.
