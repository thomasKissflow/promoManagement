// GET-only: what does one process item look like in full (child tables), and is its step history readable?
import { readFileSync } from "node:fs";
import path from "node:path";
import { RAW, readonlyClient } from "./kf-readonly.mjs";
const kf = readonlyClient();
const pid = "Trade_Activity_Agreement__Yguj";
const rows = JSON.parse(readFileSync(path.join(RAW, `21-process-items-${pid}.json`), "utf8")).body;
const list = Array.isArray(rows) ? rows : rows.Data ?? rows.data;
const it = list[0];
for (const p of [`/process/2/${kf.acc}/${pid}/${it._id}`, `/process/2/${kf.acc}/${pid}/${it._id}/${it._activity_instance_id}`, `/process/2/${kf.acc}/${pid}/${it._id}/history`, `/process/2/${kf.acc}/${pid}/${it._id}/activity_log`, `/process/2/${kf.acc}/${pid}/${it._id}/progress`]) {
  const r = await kf.call("GET", p);
  const b = r.body;
  const keys = b && typeof b === "object" ? Object.keys(Array.isArray(b) ? b[0] ?? {} : b) : [];
  const tables = b && typeof b === "object" && !Array.isArray(b) ? Object.entries(b).filter(([, v]) => Array.isArray(v) && v.length && typeof v[0] === "object").map(([k, v]) => `${k}[${v.length}]`) : [];
  console.log(r.status, p.replace(kf.acc, "{acc}").replace(it._id, "{id}").replace(it._activity_instance_id, "{aiid}"), "keys", keys.length, Array.isArray(b) ? `array(${b.length})` : "", "tables:", tables.join(" "));
}
