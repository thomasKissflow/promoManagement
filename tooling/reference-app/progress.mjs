// GET-only: each process item's workflow progress (steps taken, who, when), and child tables via the admin item read.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { RAW, readonlyClient } from "./kf-readonly.mjs";
const kf = readonlyClient();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Try admin detail paths once, on the first item, to learn which (if any) returns the full item with tables.
const files = readdirSync(RAW).filter((f) => f.startsWith("21-process-items-"));
let detailPath = null;
{
  const f = files.find((x) => x.includes("Trade_Activity")) ?? files[0];
  const pid = f.replace("21-process-items-", "").replace(".json", "");
  const b = JSON.parse(readFileSync(path.join(RAW, f), "utf8")).body;
  const it = (Array.isArray(b) ? b : b.Data ?? b.data)[0];
  for (const tpl of ["/process/2/{acc}/admin/{pid}/{id}", "/process/2/{acc}/admin/{pid}/item/{id}", "/process/2/{acc}/{pid}/{id}/{aiid}/detail", "/process/2/{acc}/{pid}/item/{id}"]) {
    const p = tpl.replace("{acc}", kf.acc).replace("{pid}", pid).replace("{id}", it._id).replace("{aiid}", it._activity_instance_id);
    const r = await kf.call("GET", p);
    const tables = r.body && typeof r.body === "object" && !Array.isArray(r.body) ? Object.entries(r.body).filter(([, v]) => Array.isArray(v) && v.length && typeof v[0] === "object").map(([k]) => k) : [];
    console.log(r.status, tpl, `tables: ${tables.join(",")}`);
    if (r.status === 200 && detailPath === null) detailPath = tpl;
    await sleep(500);
  }
}
let n = 0;
for (const f of files) {
  const pid = f.replace("21-process-items-", "").replace(".json", "");
  const b = JSON.parse(readFileSync(path.join(RAW, f), "utf8")).body;
  const items = Array.isArray(b) ? b : b.Data ?? b.data ?? [];
  const progress = {}, details = {};
  for (const it of items) {
    const r = await kf.call("GET", `/process/2/${kf.acc}/${pid}/${it._id}/progress`);
    progress[it._id] = r.status === 200 ? r.body : { status: r.status };
    if (detailPath !== null) {
      const d = await kf.call("GET", detailPath.replace("{acc}", kf.acc).replace("{pid}", pid).replace("{id}", it._id).replace("{aiid}", it._activity_instance_id));
      details[it._id] = d.status === 200 ? d.body : { status: d.status };
    }
    n += 1;
    await sleep(350);
  }
  writeFileSync(path.join(RAW, `22-progress-${pid}.json`), JSON.stringify(progress, null, 1));
  if (detailPath !== null) writeFileSync(path.join(RAW, `23-details-${pid}.json`), JSON.stringify(details, null, 1));
  console.log(`${pid}: ${items.length} items`);
}
console.log(`progress read for ${n} items (detail path: ${detailPath ?? "none"})`);
