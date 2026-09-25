// Build and package dist/ as a Kissflow Custom UI zip (Settings → Custom UI → Zip).
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ZipArchive } from "archiver"; // archiver 8 exposes named classes, no default export

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { name } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const dist = path.join(root, "dist");
const zipPath = path.join(root, `${name}.zip`);
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

execSync("npm run build", { cwd: root, stdio: "inherit" });

// Kissflow's proxied hosting fails the CORS stylesheet check when Vite stamps crossorigin (master.md §6.12).
for (const f of fs.readdirSync(dist)) {
  if (!f.endsWith(".html")) continue;
  const p = path.join(dist, f);
  fs.writeFileSync(p, fs.readFileSync(p, "utf8").replace(/\s+crossorigin(="[^"]*")?/g, ""));
}
if (!fs.existsSync(path.join(dist, "manifest.json"))) throw new Error("dist/manifest.json is missing");
// D21: only a zip built with BUNDLE_AI_KEY=1 may carry the Gemini key; every other zip is checked for it.
if (process.env.BUNDLE_AI_KEY !== "1") execSync("node scripts/check-no-key.mjs", { cwd: root, stdio: "inherit" });
else console.log("BUNDLE_AI_KEY=1: this zip carries the Gemini key (D21). Keep it private.");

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
if (mb >= 5) throw new Error(`The zip is ${mb.toFixed(2)} MB; Kissflow's ceiling is 5 MB`);
console.log(`Packaged ${zipPath} (${mb.toFixed(2)} MB)`);
