// Proves the built bundle carries no secret from the project .env (Phase 6: the Kissflow keys stay in the dev server).
// Runs after every `npm run build` and on its own as `npm run kf:secrets`. Prints variable names only, never a value.
//
// Checked: every .env variable whose name contains KEY, SECRET, TOKEN or PASSWORD (the Kissflow access key id and
// secret, the Gemini and Maps keys). `--allow NAME` exempts one on purpose (Phase 7 bundles the Gemini key, D21).
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const allow = new Set(args.flatMap((a, i) => (a === "--allow" ? [args[i + 1]] : [])));
const envFile = process.env.KF_ENV_FILE ?? path.resolve(APP, "..", ".env");
const dist = path.resolve(APP, args.includes("--dir") ? args[args.indexOf("--dir") + 1] : "dist");

let envText;
try {
  envText = readFileSync(envFile, "utf8");
} catch {
  console.log(`secrets check: no .env at ${envFile}; nothing to compare (skipped)`);
  process.exit(0);
}
const secrets = [];
for (const line of envText.split("\n")) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
  if (!m) continue;
  const value = m[2].replace(/^["']|["']$/g, "");
  if (/KEY|SECRET|TOKEN|PASSWORD/.test(m[1]) && !allow.has(m[1]) && value.length >= 8) secrets.push({ name: m[1], value });
}

function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const full = path.join(dir, n);
    return statSync(full).isDirectory() ? files(full) : [full];
  });
}

let all;
try {
  all = files(dist);
} catch {
  console.error(`secrets check: no build at ${dist}; run npm run build first`);
  process.exit(1);
}
const hits = [];
for (const f of all) {
  const body = readFileSync(f).toString("latin1");
  for (const s of secrets) if (body.includes(s.value)) hits.push(`${s.name} in ${path.relative(APP, f)}`);
}
if (hits.length > 0) {
  console.error(`secrets check FAILED: ${hits.length} secret(s) found in the bundle:\n  ${hits.join("\n  ")}`);
  process.exit(1);
}
console.log(`secrets check: ${all.length} files in ${path.relative(APP, dist)}/ hold none of ${secrets.length} .env secrets (${secrets.map((s) => s.name).join(", ")})`);
