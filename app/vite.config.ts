import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { writeFileSync } from "node:fs";
import { kfProxy } from "./vite/kf-proxy";

// Kissflow Custom UI hosting conventions (master.md §6.12): relative base, a single React copy,
// and manifest.json at the root of the zip.
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Dev server only (apply: "serve"): Kissflow REST with the .env keys attached server-side, for ?data=kf and kf:check.
    kfProxy({ envFile: process.env.KF_ENV_FILE ?? path.resolve(__dirname, "..", ".env") }),
    {
      name: "emit-kf-manifest",
      writeBundle() {
        writeFileSync(
          path.resolve(__dirname, "dist/manifest.json"),
          JSON.stringify({ Category: "Application", Framework: "React" }, null, 2)
        );
      }
    }
  ],
  base: "",
  resolve: {
    dedupe: ["react", "react-dom", "react-router-dom"],
    alias: { "@": path.resolve(__dirname, "src") }
  },
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
  server: { port: 5192, host: "127.0.0.1", strictPort: true },
  optimizeDeps: { include: ["react", "react-dom", "react-dom/client", "react-router-dom", "@radix-ui/react-dialog", "@radix-ui/react-dropdown-menu", "@radix-ui/react-popover", "@radix-ui/react-tabs", "@radix-ui/react-tooltip", "@tanstack/react-query", "lucide-react", "clsx", "tailwind-merge", "@kissflow/lowcode-client-sdk"] },
  test: { environment: "node", include: ["src/**/*.test.{ts,tsx}"] }
});
