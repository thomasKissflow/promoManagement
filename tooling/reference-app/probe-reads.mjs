// Retries the reads that hit the rate limit, and tries GET-only ways to list ALL process items (the myitems query
// only returns items involving the key's user). Read-only through the same guard.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { RAW, readonlyClient } from "./kf-readonly.mjs";

const kf = readonlyClient();
const { acc } = kf;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flows = JSON.parse(readFileSync(path.join(RAW, "05-flows.json"), "utf8"));
const safe = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, "_");
const save = (name, data) => writeFileSync(path.join(RAW, name), JSON.stringify(data, null, 2));
const rowsOf = (b) => (Array.isArray(b) ? b : b?.Data ?? b?.data ?? b?.Items ?? b?.items ?? []);

// 1. Rate-limited reads, slowly.
for (const f of flows.filter((x) => x.family !== "list")) {
  const tag = `${f.family}-${safe(f.id)}`;
  for (const [file, p] of [[`11-metadata-${tag}.json`, `/metadata/2/${acc}/${f.family}/${f.id}/draft`], [`13-members-${tag}.json`, `/flow/2/${acc}/${f.family}/${f.id}/member`], [`10-allfields-${tag}.json`, `/${f.family}/2/${acc}/${f.id}/allfields`]]) {
    let prev;
    try { prev = JSON.parse(readFileSync(path.join(RAW, file), "utf8")); } catch { prev = { status: 0 }; }
    if (prev.status === 429 || prev.status === 0 || prev.status === 423) {
      await sleep(2500);
      const r = await kf.call("GET", p);
      save(file, { status: r.status, path: p, body: r.body });
      console.log(`retry ${r.status} ${p}`);
    }
  }
}

// 2. All items of each process, GET-only candidates.
const out = {};
for (const f of flows.filter((x) => x.family === "process")) {
  for (const p of [`/process/2/${acc}/${f.id}/allitems?page_number=1&page_size=200`, `/process/2/${acc}/admin/${f.id}/item?page_number=1&page_size=200`, `/process/2/${acc}/${f.id}/item?page_number=1&page_size=200`, `/process/2/${acc}/${f.id}/list?page_number=1&page_size=200`]) {
    await sleep(800);
    const r = await kf.call("GET", p);
    const n = rowsOf(r.body).length;
    (out[f.name] ??= []).push(`${r.status} n=${n} ${p.replace(acc, "{acc}")}`);
    if (r.status < 300 && n > 0) save(`21-process-items-${safe(f.id)}.json`, { path: p, body: r.body });
  }
}
console.log(JSON.stringify(out, null, 1));
