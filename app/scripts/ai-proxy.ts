// The /ai-proxy dev middleware (Phase 7, D21 a): the browser posts generateContent bodies here and the dev server adds
// the Gemini key in the x-goog-api-key header from the repo's .env, so the key never reaches the page. Only the
// generateContent path is forwarded. A request carrying `x-pg-ai-stub: 1` (Playwright sets it) or a server started
// with AI_PROXY_STUB=1 never reaches Google. The key is never logged or echoed.
import type { IncomingMessage, ServerResponse } from "node:http";
import { loadEnv, type Plugin } from "vite";

const GOOGLE = "https://generativelanguage.googleapis.com";
const ALLOWED = /^\/v1beta\/models\/[\w.-]+:generateContent$/;
const MAX_BODY = 20 * 1024 * 1024;

function keyFrom(envDir: string): string {
  return (process.env.GEMINI_API_KEY ?? loadEnv("development", envDir, "GEMINI_").GEMINI_API_KEY ?? "").trim();
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Error("body too large");
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function aiProxyHandler(envDir: string) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = (req.url ?? "/").split("?")[0];
    const stubbed = req.headers["x-pg-ai-stub"] === "1" || process.env.AI_PROXY_STUB === "1";
    const key = keyFrom(envDir);
    if (req.method === "GET" && url === "/status") return send(res, 200, { key: stubbed ? "stubbed" : key !== "" ? "present" : "missing" });
    if (req.method !== "POST" || !ALLOWED.test(url)) return send(res, 404, { error: { message: "Only generateContent is proxied." } });
    if (stubbed) return send(res, 503, { error: { message: "AI calls are stubbed on this server." } });
    if (key === "") return send(res, 401, { error: { message: "No GEMINI_API_KEY in the dev server's .env." } });
    const t0 = Date.now();
    try {
      const body = await readBody(req);
      const r = await fetch(`${GOOGLE}${url}`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body });
      const text = await r.text();
      res.statusCode = r.status;
      res.setHeader("content-type", "application/json");
      res.setHeader("cache-control", "no-store");
      res.end(text);
      console.log(`[ai-proxy] ${url.replace("/v1beta/models/", "")} ${r.status} ${Date.now() - t0} ms`);
    } catch (e) {
      send(res, 502, { error: { message: `The proxy could not reach Gemini (${e instanceof Error ? e.message : "error"}).` } });
    }
  };
}

/** Vite plugin: the proxy on the dev server and on `vite preview`. envDir is where .env lives (the repo root). */
export function aiProxy(envDir: string): Plugin {
  const handler = aiProxyHandler(envDir);
  return {
    name: "pg-ai-proxy",
    configureServer(server) {
      server.middlewares.use("/ai-proxy", (req, res) => void handler(req, res));
    },
    configurePreviewServer(server) {
      server.middlewares.use("/ai-proxy", (req, res) => void handler(req, res));
    }
  };
}
