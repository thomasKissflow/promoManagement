#!/usr/bin/env node
// npm run deploy:kissflow — build the Custom UI zip and put it into Promotion_Management_POC_A00's Custom UI.
// Follows CAFM's data-model/redeploy-ui.mjs (update in place: upload → trigger → poll → publish) and master.md §6.12 /
// §10.1 (base "", manifest.json at the zip root, crossorigin stripped, under 5 MB). The first time, when the app has no
// Application component yet, it turns Custom UI on and creates one (the plugin's deploy-ui.mjs ZIP legs); it never
// deletes a component, and with more than one it stops and lists them.
//
//   npm run deploy:kissflow                    DRY RUN (default): build and check the zip, read (GET only) which
//                                              component would be updated or whether one would be created. Uploads nothing.
//   npm run deploy:kissflow -- --offline       build and check the zip only (no Kissflow call at all)
//   npm run deploy:kissflow -- --apply         build, upload and publish
//   BUNDLE_AI_KEY=1 npm run deploy:kissflow …  (or --bundle-ai-key) only when asked: the Gemini key goes into the bundle
//                                              (D21: sent in the x-goog-api-key header; keep the zip private, rotate
//                                              the key after the POC). Every other build is checked to carry no key.
//
// The Kissflow keys are read from the project .env by tooling/kf/client.mjs and never printed.
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ZipArchive } from "archiver";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const OFFLINE = args.includes("--offline");
const BUNDLE_KEY = args.includes("--bundle-ai-key") || process.env.BUNDLE_AI_KEY === "1";
const APP_ID = "Promotion_Management_POC_A00";
const COMPONENT_NAME = "Promotion Governance";
const MAX_MB = 5;
const say = (...a) => console.log(...a);

// ── 1. build ─────────────────────────────────────────────────────────────────────────────────────────────────────
function build() {
  const env = { ...process.env, BUNDLE_AI_KEY: BUNDLE_KEY ? "1" : "" };
  say(`Building (${BUNDLE_KEY ? "WITH the Gemini key, BUNDLE_AI_KEY=1" : "no AI key in the bundle"}) …`);
  execSync("npx tsc -b && npx vite build", { cwd: APP_DIR, stdio: "inherit", env });
  const dist = path.join(APP_DIR, "dist");
  // Kissflow's proxied hosting fails the CORS stylesheet check when Vite stamps crossorigin (master §6.12).
  for (const f of fs.readdirSync(dist)) {
    if (!f.endsWith(".html")) continue;
    const p = path.join(dist, f);
    fs.writeFileSync(p, fs.readFileSync(p, "utf8").replace(/\s+crossorigin(="[^"]*")?/g, ""));
  }
  const manifest = path.join(dist, "manifest.json");
  if (!fs.existsSync(manifest)) throw new Error("dist/manifest.json is missing (vite.config.ts emit-kf-manifest)");
  const m = JSON.parse(fs.readFileSync(manifest, "utf8"));
  if (m.Category !== "Application" || m.Framework !== "React") throw new Error(`dist/manifest.json is ${JSON.stringify(m)}, not { Category: Application, Framework: React }`);
  const html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
  if (/(src|href)="\/(?!\/)/.test(html)) throw new Error('index.html references an absolute /path: vite base must be "" (master §6.12)');
  if (/crossorigin/.test(html)) throw new Error("index.html still carries crossorigin");
  // No secret in the bundle; the Gemini key only when it was asked for (D21).
  execSync(`node scripts/check-dist-secrets.mjs${BUNDLE_KEY ? " --allow GEMINI_API_KEY" : ""}`, { cwd: APP_DIR, stdio: "inherit" });
  return dist;
}

// ── 2. zip ───────────────────────────────────────────────────────────────────────────────────────────────────────
async function zip(dist) {
  const { name } = JSON.parse(fs.readFileSync(path.join(APP_DIR, "package.json"), "utf8"));
  const zipPath = path.join(APP_DIR, `${name}.zip`);
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  const out = fs.createWriteStream(zipPath);
  const archive = new ZipArchive({ zlib: { level: 9 } });
  const closed = new Promise((resolve, reject) => {
    out.on("close", resolve);
    archive.on("error", reject);
  });
  archive.pipe(out);
  archive.directory(dist, false);
  await archive.finalize();
  await closed;
  const mb = fs.statSync(zipPath).size / 1024 / 1024;
  if (mb >= MAX_MB) throw new Error(`The zip is ${mb.toFixed(2)} MB; Kissflow's ceiling is ${MAX_MB} MB`);
  say(`Zip: ${path.relative(process.cwd(), zipPath)} (${mb.toFixed(2)} MB, manifest.json at the root, crossorigin stripped)`);
  return zipPath;
}

// ── 3. Kissflow: find the component, then create (first time) or update in place ─────────────────────────────────
const asList = (b) => (Array.isArray(b) ? b : Array.isArray(b?.Data) ? b.Data : []);
const brief = (r) => `${r.status} ${JSON.stringify(r.body).slice(0, 200)}`;

async function deploy(zipPath) {
  const { client } = await import("../../tooling/kf/client.mjs");
  const kf = client();
  if (kf.app !== APP_ID) throw new Error(`.env KF_APP_ID is ${kf.app}, not ${APP_ID}; refusing to deploy`);
  const cbase = `/application/2/{acc}/${APP_ID}/component/custom`;
  let listed = await kf.call("GET", `${cbase}/list?page_number=1&page_size=300&Category=Application`);
  if (listed.status >= 300) listed = await kf.call("GET", `${cbase}/`);
  if (listed.status >= 300) throw new Error(`listing the Custom UI components failed: ${brief(listed)}`);
  const apps = asList(listed.body).filter((c) => c?.Category === "Application");
  if (apps.length > 1) throw new Error(`the app has ${apps.length} Application components (${apps.map((c) => `${c._id} "${c.Name}"`).join(", ")}); say which one to update. Nothing was changed.`);
  const existing = apps[0];
  say(existing ? `Component: ${existing._id} "${existing.Name}" → update in place` : "Component: none yet → turn Custom UI on and create one");
  if (!APPLY) {
    say("\nDRY RUN: nothing uploaded. Upload with: npm run deploy:kissflow -- --apply");
    return;
  }
  let componentId = existing?._id;
  if (componentId === undefined) {
    // The per-app flag must be on before a component can be created (plugin deploy-ui.mjs, verified 2026-07-20).
    const flag = await kf.call("PUT", `/flow/2/{acc}/application/${APP_ID}`, { _is_custom_ui_enabled: true });
    say(`  Custom UI flag ${flag.status}`);
    const cr = await kf.call("POST", `${cbase}/`, { Name: COMPONENT_NAME, Description: "Promotion Governance custom UI (Phase 6)", Category: "Application", Framework: "React", Layout: "web", _application_id: APP_ID });
    componentId = cr.body?._id;
    if (cr.status >= 300 || !componentId) throw new Error(`creating the component failed: ${brief(cr)}`);
    say(`  created component ${componentId}`);
  }
  // Upload legs (CAFM redeploy-ui.mjs, verified live there): signed URL → PUT bytes → trigger → poll → publish.
  const bytes = fs.readFileSync(zipPath), name = path.basename(zipPath), size = bytes.length;
  const aid = `Attach_${randomBytes(6).toString("base64url")}`;
  const init = await kf.call("POST", `/upload/2/{acc}/?_application_id=${APP_ID}`, { name, size, key: `/${APP_ID}/component/${componentId}/${aid}/${name}`, mimeType: "application/zip" });
  if (init.status >= 300 || !init.body?.Url) throw new Error(`upload init failed: ${brief(init)}`);
  const put = await fetch(init.body.Url, { method: "PUT", headers: { "Content-Type": "application/zip" }, body: bytes });
  say(`  upload ${put.status}`);
  if (put.status >= 300) throw new Error(`the zip upload answered ${put.status}`);
  const key = init.body.Key ?? `${APP_ID}/component/${componentId}/${aid}/${name}`;
  const now = new Date().toISOString();
  const trig = await kf.call("POST", `${cbase}/${componentId}/trigger?_application_id=${APP_ID}`, [{ uploaded: 100, name, id: aid, key, size, fileExtension: "zip", _modified_at: now, _created_at: now }]);
  if (trig.status >= 300) throw new Error(`trigger failed: ${brief(trig)}`);
  let status;
  for (let i = 0; i < 90; i++) {
    const r = await kf.call("GET", `${cbase}/${componentId}/upload/status`);
    status = r.body?.Status;
    if (!["Started", "InProgress"].includes(status)) break;
    await new Promise((res) => setTimeout(res, 1500));
  }
  say(`  ingest ${status}`);
  if (status !== "Completed") throw new Error(`Kissflow did not finish reading the zip (status ${status})`);
  const pub = await kf.call("POST", `${cbase}/${componentId}/publish?_application_id=${APP_ID}`, { Source: "Zip" });
  if (pub.status >= 300) throw new Error(`publish failed: ${brief(pub)}`);
  say(`  published ${pub.status}\n\nOpen https://${kf.host}/view/application/${APP_ID}/ui and check /dev/kf (presenter menu).`);
}

try {
  const zipPath = await zip(build());
  if (OFFLINE) say("\nOFFLINE: zip built and checked; no Kissflow call made.");
  else await deploy(zipPath);
} catch (e) {
  console.error(`deploy:kissflow failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
}
