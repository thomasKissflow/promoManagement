import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: true,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:5192", trace: "retain-on-failure" },
  webServer: { command: "npm run dev", url: "http://127.0.0.1:5192", reuseExistingServer: true, timeout: 60_000 },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }]
});
