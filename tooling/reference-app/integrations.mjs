// GET-only: each integration's definition (their automations between flows and to other systems), and one more try
// at the locked Training Calendar definition.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { RAW, readonlyClient } from "./kf-readonly.mjs";
const kf = readonlyClient();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = JSON.parse(readFileSync(path.join(RAW, "04-integrations.json"), "utf8")).body;
const list = Array.isArray(b) ? b : b.Data ?? b.data ?? [];
const out = {};
let tpl = null;
for (const it of list) {
  const id = it._id ?? it.Id;
  const tries = tpl ? [tpl] : ["/metadata/2/{acc}/integration/{id}/draft", "/flow/2/{acc}/integration/{id}", "/integration/2/{acc}/{id}"];
  for (const t of tries) {
    const r = await kf.call("GET", t.replace("{acc}", kf.acc).replace("{id}", id));
    if (r.status === 200) { out[id] = { name: it.Name, summary: it, definition: r.body }; tpl = t; break; }
    if (tries.length > 1) console.log(r.status, t);
    await sleep(400);
  }
  if (!out[id]) out[id] = { name: it.Name, summary: it, definition: null };
  await sleep(350);
}
writeFileSync(path.join(RAW, "24-integration-details.json"), JSON.stringify(out, null, 1));
console.log(`integrations: ${Object.values(out).filter((x) => x.definition).length} of ${list.length} definitions read (via ${tpl})`);
await sleep(2000);
const tc = await kf.call("GET", `/metadata/2/${kf.acc}/process/Training_Calendar_A01/draft`);
if (tc.status === 200) writeFileSync(path.join(RAW, "11-metadata-process-Training_Calendar_A01.json"), JSON.stringify({ status: 200, body: tc.body }, null, 2));
console.log(`Training Calendar definition: ${tc.status}`);
