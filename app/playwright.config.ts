import { defineConfig, devices } from "@playwright/test";

// PG_PORT runs the suite against another dev server (a second worktree); 5192 by default.
const PORT = Number(process.env.PG_PORT ?? 5192);

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: true,
  reporter: [["list"]],
  // Playwright never calls Gemini: every request carries the stub header, so /ai-proxy answers "stubbed" (Phase 7).
  // Specs that show a live AI card fulfil /ai-proxy themselves with page.route.
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure", extraHTTPHeaders: { "x-pg-ai-stub": "1" } },
  webServer: { command: "npm run dev", url: `http://127.0.0.1:${PORT}`, reuseExistingServer: true, timeout: 60_000, env: { PG_PORT: String(PORT), AI_PROXY_STUB: "1" } },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }]
});
