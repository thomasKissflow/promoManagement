import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { realpathSync, writeFileSync } from "node:fs";
import { kfProxy } from "./vite/kf-proxy";
import { aiProxy } from "./scripts/ai-proxy";
import { bundledKey } from "./src/ai/bundleKey";

// The repo root holds .env (never committed). The dev proxies read it server-side only.
const ENV_DIR = path.resolve(__dirname, "..");
const PORT = Number(process.env.PG_PORT ?? 5192);

// Kissflow Custom UI hosting conventions (master.md §6.12): relative base, a single React copy,
// and manifest.json at the root of the zip.
export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    tailwindcss(),
    // Dev server only (apply: "serve"): Kissflow REST with the .env keys attached server-side, for ?data=kf and kf:check.
    kfProxy({ envFile: process.env.KF_ENV_FILE ?? path.resolve(__dirname, "..", ".env") }),
    aiProxy(ENV_DIR),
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
  // A second worktree shares node_modules through a symlink: PG_VITE_CACHE keeps its optimize cache apart.
  ...(process.env.PG_VITE_CACHE !== undefined ? { cacheDir: process.env.PG_VITE_CACHE } : {}),
  // D21: the key is in the bundle only for a zip built with BUNDLE_AI_KEY=1; every other build defines it as "".
  define: { __PG_AI_KEY__: JSON.stringify(bundledKey({ BUNDLE_AI_KEY: process.env.BUNDLE_AI_KEY, GEMINI_API_KEY: process.env.GEMINI_API_KEY ?? loadEnv("production", ENV_DIR, "GEMINI_").GEMINI_API_KEY }, command)) },
  resolve: {
    dedupe: ["react", "react-dom", "react-router-dom"],
    alias: { "@": path.resolve(__dirname, "src") }
  },
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
  // A worktree may symlink node_modules to another checkout: allow its real path, or fonts are refused (403).
  server: { port: PORT, host: "127.0.0.1", strictPort: true, fs: { allow: [ENV_DIR, realpathSync(path.resolve(__dirname, "node_modules"))] } },
  optimizeDeps: { include: ["react", "react-dom", "react-dom/client", "react-router-dom", "@radix-ui/react-dialog", "@radix-ui/react-dropdown-menu", "@radix-ui/react-popover", "@radix-ui/react-tabs", "@radix-ui/react-tooltip", "@tanstack/react-query", "lucide-react", "clsx", "tailwind-merge", "@kissflow/lowcode-client-sdk"] },
  test: { environment: "node", include: ["src/**/*.test.{ts,tsx}"] }
}));
