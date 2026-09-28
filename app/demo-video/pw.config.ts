// Records the narrated client demo video (render.sh runs it) against the running dev server, with live Gemini (no
// stub header). A true 1920x1080 viewport (Chrome screencasts CSS pixels); the recorder zooms the app 1.25x. Chrome's
// microphone is a fake device that plays Joel's voice note (voice/joel.wav, from narrate.mjs) once, so the app's real
// voice update hears it.
import { defineConfig } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PG_PORT ?? 5192);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const JOEL = path.resolve(HERE, "voice/joel.wav");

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
    actionTimeout: 30_000,
    permissions: ["microphone"],
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${JOEL}%noloop`] }
  },
  webServer: { command: "npm run dev", cwd: path.resolve(HERE, ".."), url: `http://127.0.0.1:${PORT}`, reuseExistingServer: true, timeout: 60_000, env: { PG_PORT: String(PORT) } }
});
