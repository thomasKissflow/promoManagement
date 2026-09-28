// Records the client demo video (npx playwright test -c demo-video/pw.config.ts) against the running dev server, with
// live Gemini (no stub header). A true 1920x1080 viewport (Chrome screencasts CSS pixels); the app itself is zoomed
// 1.25x by the recorder so it reads like a 1536-wide screen.
import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.PG_PORT ?? 5192);

export default defineConfig({
  testDir: ".",
  testMatch: /record\.spec\.ts$/,
  timeout: 20 * 60_000,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${PORT}`, viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, colorScheme: "light", actionTimeout: 30_000 },
  webServer: { command: "npm run dev", url: `http://127.0.0.1:${PORT}`, reuseExistingServer: true, timeout: 60_000, env: { PG_PORT: String(PORT) } }
});
