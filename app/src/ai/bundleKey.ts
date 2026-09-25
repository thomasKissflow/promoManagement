// D21 (b, c): the Gemini key enters the Kissflow bundle only when the zip is built with BUNDLE_AI_KEY=1. Every other
// build (and the dev server, which uses the /ai-proxy middleware instead) defines the key as "". vite.config.ts uses this.

/** The value Vite defines for __PG_AI_KEY__ in a build. */
export function bundledKey(env: { BUNDLE_AI_KEY?: string; GEMINI_API_KEY?: string }, command: "build" | "serve"): string {
  if (command !== "build" || env.BUNDLE_AI_KEY !== "1") return "";
  return (env.GEMINI_API_KEY ?? "").trim();
}
