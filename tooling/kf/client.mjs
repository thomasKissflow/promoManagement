// Minimal Kissflow REST client for tooling scripts (never bundled into the Custom UI).
// Reads the project-root .env; never prints secrets. `{acc}` and `{app}` in paths are substituted.
// Retries with backoff (master.md §3.1): GET on 423/429/5xx; POST/PUT/DELETE ONLY on 423/429. A write that
// answered 5xx may have COMMITTED server-side, so a blind retry can duplicate items, grants or flows; the
// caller reads back and decides (final-review ruling, 2026-09-25). ALWAYS read back after a write: 200 is a
// claim, not proof.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export function loadEnv() {
  const out = {};
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

export function client() {
  const env = loadEnv();
  const host = env.KF_DOMAIN.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const acc = env.KF_ACCOUNT_ID;
  const app = env.KF_APP_ID;
  const headers = { "X-Access-Key-Id": env.KF_ACCESS_KEY_ID, "X-Access-Key-Secret": env.KF_ACCESS_KEY_SECRET, "Content-Type": "application/json" };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function call(method, path, body, { retries = 4 } = {}) {
    const url = `https://${host}${path.replaceAll("{acc}", acc).replaceAll("{app}", app)}`;
    for (let i = 0; ; i++) {
      const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await res.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        json = text;
      }
      const retryable = String(method).toUpperCase() === "GET" ? [423, 429, 500, 502, 503, 504] : [423, 429];
      if (retryable.includes(res.status) && i < retries) {
        await sleep(1500 * (i + 1) + Math.random() * 500);
        continue;
      }
      return { status: res.status, body: json };
    }
  }
  return { call, acc, app, host };
}
