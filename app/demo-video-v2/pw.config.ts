// Records the v2 client demo video (render.sh runs it) against the running dev server, with live Gemini (no stub
// header) for the AI the app really uses. A true 1920x1080 viewport (Chrome screencasts CSS pixels); the recorder zooms
// the app 1.25x. Demo data only: the recorder refuses any request to the Kissflow dev proxy.
import { defineConfig } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PG_PORT ?? 5192);
const HERE = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  testDir: ".",
  testMatch: /record\.spec\.ts$/,
  timeout: 25 * 60_000,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    colorScheme: "light",
    actionTimeout: 30_000
  },
  webServer: { command: "npm run dev", cwd: path.resolve(HERE, ".."), url: `http://127.0.0.1:${PORT}`, reuseExistingServer: true, timeout: 60_000, env: { PG_PORT: String(PORT) } }
});
