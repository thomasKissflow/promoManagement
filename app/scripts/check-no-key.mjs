// Proves a build carries no Gemini key (D21 c): fails if dist/ contains the key from .env, or anything shaped like a
// Google API key. Run after a default build: npm run build && npm run check:no-key. Prints no key material.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(app, "dist");
if (!fs.existsSync(dist)) throw new Error("dist/ is missing: run npm run build first");
let key = process.env.GEMINI_API_KEY ?? "";
for (const f of [path.join(app, "..", ".env"), path.join(app, ".env")]) {
  if (key === "" && fs.existsSync(f)) key = (/^GEMINI_API_KEY=(.*)$/m.exec(fs.readFileSync(f, "utf8"))?.[1] ?? "").trim().replace(/^["']|["']$/g, "");
}
const files = [];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.join(d, e.name))));
walk(dist);
const hits = files.filter((f) => {
  const text = fs.readFileSync(f).toString("latin1");
  return (key !== "" && text.includes(key)) || /AIza[0-9A-Za-z_-]{35}/.test(text);
});
if (hits.length > 0) {
  console.error(`A Gemini key is in the build: ${hits.map((f) => path.relative(app, f)).join(", ")}`);
  process.exit(1);
}
console.log(`No Gemini key in dist/ (${files.length} files checked${key === "" ? "; no .env key to compare, pattern check only" : ", against the .env key and the key pattern"}).`);
