// Dev-server-only Kissflow REST proxy (master.md §6.7: "the dev server can proxy /__kf/* to Kissflow with keys attached
// server-side (dev only; never vite build)"). The browser calls /kf-proxy/<Kissflow REST path>; this middleware adds the
// access-key headers from the project .env and forwards to https://<KF_DOMAIN>. Keys are read on each request, never
// logged, never echoed and never sent to the browser. `apply: "serve"` keeps it out of `vite build` entirely.
//
// Writes are blocked unless KF_PROXY_WRITES=1 is set for the dev server: part 1 of Phase 6 only reads, and a seeding
// run may be writing to the same app. The read POSTs (list endpoints) are allowed.
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

interface KfEnv {
  host: string;
  accountId: string;
  appId: string;
  keyId: string;
  keySecret: string;
}

export function readKfEnv(envFile: string): KfEnv | null {
  let text: string;
  try {
    text = readFileSync(envFile, "utf8");
  } catch {
    return null;
  }
  const env: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) env[m[1] as string] = (m[2] as string).replace(/^["']|["']$/g, "");
  }
  const host = (env.KF_DOMAIN ?? "").replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (!host || !env.KF_ACCOUNT_ID || !env.KF_APP_ID || !env.KF_ACCESS_KEY_ID || !env.KF_ACCESS_KEY_SECRET) return null;
  return { host, accountId: env.KF_ACCOUNT_ID, appId: env.KF_APP_ID, keyId: env.KF_ACCESS_KEY_ID, keySecret: env.KF_ACCESS_KEY_SECRET };
}

/** Read-only endpoints that use POST (list bodies carry paging and column choices, never data). */
const READ_POSTS = [/^\/form\/2\/[^/]+\/[^/]+\/allitems\/list$/, /^\/process\/2\/[^/]+\/[^/]+\/myitems\/[a-z]+$/, /^\/case\/2\/[^/]+\/[^/]+\/list$/];
const ALLOWED_ROOTS = /^\/(form|process|case|flow|user|app_role|metadata)\/2\//;
/**
 * Kissflow Custom Agent runs for the AI features (src/ai/agents.ts): reading a contract or a run, and starting a run.
 * A run writes no app data, so it is allowed without KF_PROXY_WRITES; only the app's own agents are reachable.
 */
const AGENT_PATH = /^\/application\/2\/[^/]+\/[^/]+\/sdk\/agent\/[\w-]+(?:\/execute|\/execution\/(?:[\w:-]|%3A)+)?$/i;

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function kfProxy(opts: { envFile: string; allowWrites?: boolean }): Plugin {
  const allowWrites = opts.allowWrites ?? process.env.KF_PROXY_WRITES === "1";
  return {
    name: "kf-dev-proxy",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/kf-proxy", (req, res) => {
        void (async () => {
          const env = readKfEnv(opts.envFile);
          const url = req.url ?? "/";
          if (url === "/__status" || url.startsWith("/__status?")) {
            send(res, 200, { configured: env !== null, host: env?.host ?? null, accountId: env?.accountId ?? null, appId: env?.appId ?? null, writes: allowWrites });
            return;
          }
          if (env === null) return send(res, 503, { error: "The Kissflow dev proxy has no keys in .env" });
          const method = (req.method ?? "GET").toUpperCase();
          if (url === "/__upload" && method === "POST") return send(res, ...(await uploadForAgent(env, await readBody(req))));
          const [pathPart, query = ""] = url.split("?", 2) as [string, string?];
          const path = pathPart.replaceAll("{acc}", env.accountId).replaceAll("%7Bacc%7D", env.accountId);
          const isAgent = AGENT_PATH.test(path) && path.split("/")[4] === env.appId;
          if (!ALLOWED_ROOTS.test(path) && !isAgent) return send(res, 400, { error: `Not a Kissflow REST path: ${pathPart}` });
          // Metadata is read only through the proxy (the write side reads board statuses there); a blueprint change never goes through it.
          if (path.startsWith("/metadata/") && method !== "GET") return send(res, 403, { error: "The dev proxy never writes Kissflow metadata" });
          const isRead = method === "GET" || (method === "POST" && (READ_POSTS.some((r) => r.test(path)) || (isAgent && path.endsWith("/execute"))));
          if (!isRead && !allowWrites) return send(res, 403, { error: `Writes are blocked by the dev proxy (${method} ${pathPart}). Start the dev server with KF_PROXY_WRITES=1 to allow them.` });
          if (method !== "GET" && method !== "POST" && method !== "PUT") return send(res, 405, { error: `Method ${method} is not proxied` });
          const params = new URLSearchParams(query);
          if (!params.has("_application_id")) params.set("_application_id", env.appId);
          const body = method === "GET" ? undefined : await readBody(req);
          const target = `https://${env.host}${path}?${params.toString()}`;
          const headers = { "X-Access-Key-Id": env.keyId, "X-Access-Key-Secret": env.keySecret, "Content-Type": "application/json" };
          // Reads retry on 423/429/5xx with backoff (tooling/kf/client.mjs); a write is never replayed.
          const retryable = isRead ? [423, 429, 500, 502, 503, 504] : [423, 429];
          for (let attempt = 0; ; attempt++) {
            let upstream: Response;
            try {
              upstream = await fetch(target, { method, headers, body: body === "" ? undefined : body });
            } catch (e) {
              return send(res, 502, { error: `Kissflow did not answer: ${e instanceof Error ? e.message : String(e)}` });
            }
            if (retryable.includes(upstream.status) && attempt < 3) {
              await sleep(1200 * (attempt + 1) + Math.random() * 400);
              continue;
            }
            return send(res, upstream.status, await upstream.text());
          }
        })().catch((e: unknown) => send(res, 500, { error: e instanceof Error ? e.message : "proxy error" }));
      });
    }
  };
}

/**
 * A file for an agent run (the claim reader, the photo check), uploaded server-side: Kissflow's signed upload URL, then
 * the bytes (the deploy script's route). Answers the agent's file input, { Key, FileName, Size }.
 */
async function uploadForAgent(env: KfEnv, raw: string): Promise<[number, unknown]> {
  let doc: { name?: unknown; mimeType?: unknown; base64?: unknown };
  try {
    doc = JSON.parse(raw) as typeof doc;
  } catch {
    return [400, { error: "The upload body is not JSON" }];
  }
  const name = typeof doc.name === "string" ? doc.name.replace(/[^\w.-]/g, "_") : "";
  const ok = ["application/pdf", "image/png", "image/jpeg"];
  if (name === "" || typeof doc.mimeType !== "string" || !ok.includes(doc.mimeType) || typeof doc.base64 !== "string") return [400, { error: "An agent file needs a name, a PDF/PNG/JPG type and base64 bytes" }];
  const bytes = Buffer.from(doc.base64, "base64");
  if (bytes.length === 0 || bytes.length > 5 * 1024 * 1024) return [400, { error: "An agent file must be 1 byte to 5 MB" }];
  const headers = { "X-Access-Key-Id": env.keyId, "X-Access-Key-Secret": env.keySecret, "Content-Type": "application/json" };
  const id = `Attach_${Math.random().toString(36).slice(2, 10)}`;
  const init = await fetch(`https://${env.host}/upload/2/${env.accountId}/?_application_id=${env.appId}`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name, size: bytes.length, key: `/${env.appId}/agent/${id}/${name}`, mimeType: doc.mimeType })
  });
  const signed = (await init.json().catch(() => null)) as { Url?: string; Key?: string } | null;
  if (!init.ok || typeof signed?.Url !== "string" || typeof signed.Key !== "string") return [502, { error: `Kissflow refused the upload (${init.status})` }];
  const put = await fetch(signed.Url, { method: "PUT", headers: { "Content-Type": doc.mimeType }, body: bytes });
  if (!put.ok) return [502, { error: `The file upload answered ${put.status}` }];
  return [200, { Key: signed.Key, FileName: name, Size: bytes.length }];
}
