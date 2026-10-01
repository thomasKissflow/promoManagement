// READ-ONLY Kissflow client for the customer's reference app (credentials in .env.reference, REF_ prefix).
// Hard guard, checked before any request leaves this machine:
//   - GET is allowed.
//   - POST is allowed ONLY for Kissflow's two record-LIST queries (they read rows; they create or change nothing):
//       /form/2/{acc}/{form}/allitems/list           and   /process/2/{acc}/{process}/myitems/{view}
//   - Every other method or path throws. PUT, PATCH and DELETE are never sent; neither is submit, publish or anything else.
// Every call (allowed or refused) is appended to reference-app/raw/_calls.log as an audit trail. Never prints the keys.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "../..");
export const RAW = path.join(ROOT, "reference-app", "raw");

const READ_POSTS = [
  /^\/form\/2\/[^/]+\/[^/]+\/allitems\/list(\?.*)?$/,
  /^\/process\/2\/[^/]+\/[^/]+\/myitems\/(draft|inprogress|completed|rejected|withdrawn)(\?.*)?$/
];

/** Throws unless the call is a read. Exported so the self-test can prove the guard without any network. */
export function assertRead(method, p) {
  const m = method.toUpperCase();
  if (m === "GET") return;
  if (m === "POST" && READ_POSTS.some((re) => re.test(p))) return;
  throw new Error(`[READ-ONLY] Refused ${m} ${p}: the reference app is never written to.`);
}

function loadRef() {
  const file = path.join(ROOT, ".env.reference");
  if (!existsSync(file)) throw new Error(".env.reference is missing");
  const env = {};
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = /^(REF_[A-Z_]+)=(.*)$/.exec(line.trim());
    if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  for (const k of ["REF_KF_DOMAIN", "REF_KF_ACCOUNT_ID", "REF_KF_APP_ID", "REF_KF_ACCESS_KEY_ID", "REF_KF_ACCESS_KEY_SECRET"]) if (!env[k]) throw new Error(`${k} is empty in .env.reference`);
  return env;
}

export function readonlyClient() {
  const env = loadRef();
  const domain = env.REF_KF_DOMAIN.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const acc = env.REF_KF_ACCOUNT_ID, app = env.REF_KF_APP_ID;
  const headers = { "X-Access-Key-Id": env.REF_KF_ACCESS_KEY_ID, "X-Access-Key-Secret": env.REF_KF_ACCESS_KEY_SECRET, "Content-Type": "application/json" };
  mkdirSync(RAW, { recursive: true });
  const log = (line) => appendFileSync(path.join(RAW, "_calls.log"), `${new Date().toISOString()} ${line}\n`);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let calls = 0;

  async function call(method, p, body) {
    try {
      assertRead(method, p);
    } catch (e) {
      log(`REFUSED ${method} ${p}`);
      throw e;
    }
    for (let i = 0; ; i += 1) {
      calls += 1;
      const res = await fetch(`https://${domain}${p}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await res.text();
      let json;
      try { json = JSON.parse(text); } catch { json = text; }
      log(`${method} ${p} -> ${res.status}`);
      if ([423, 429, 502, 503, 504].includes(res.status) && i < 4) {
        await sleep(1500 * (i + 1));
        continue;
      }
      return { status: res.status, body: json };
    }
  }
  return { call, acc, app, domain, calls: () => calls };
}
