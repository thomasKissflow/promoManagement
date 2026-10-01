// Second READ-ONLY pass: account-level datasets the flows and integrations use (the live authority matrix, clusters,
// status maps, agreement elements, tax/GL maps), the separate Principal Portal app, and page layouts.
// Big master datasets (customers, articles) keep only their structure, a count and 50 sample rows.
import * as fs from "node:fs";
import { readFileSync, writeFileSync } from "node:fs";
globalThis.__fs = fs;
import path from "node:path";
import { RAW, readonlyClient } from "./kf-readonly.mjs";

const kf = readonlyClient();
const { acc, app } = kf;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const save = (name, data) => writeFileSync(path.join(RAW, name), JSON.stringify(data, null, 1));
const rowsOf = (b) => (Array.isArray(b) ? b : b?.Data ?? b?.data ?? b?.Items ?? b?.items ?? []);
const safe = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, "_");
const BIG = 2000, SAMPLE = 50;

// 1. Datasets on the account.
const ds = await kf.call("GET", `/flow/2/${acc}/dataset/?page_number=1&page_size=300`);
save("30-datasets.json", { status: ds.status, body: ds.body });
const list = rowsOf(ds.body);
console.log(`datasets on the account: ${ds.status} ${list.length}`);
// Which ones the app references (flow definitions and integrations).
const text = ["11-metadata-", "24-integration-details"].flatMap((p) => require_files(p)).join("\n");
function require_files(prefix) {
  return JSON.parse(readFileSync(path.join(RAW, "05-flows.json"), "utf8")) && readdirSafe().filter((f) => f.startsWith(prefix)).map((f) => readFileSync(path.join(RAW, f), "utf8"));
}
function readdirSafe() {
  return JSON.parse(JSON.stringify(require_fs().readdirSync(RAW)));
}
function require_fs() {
  return globalThis.__fs;
}
const used = list.filter((d) => text.includes(d._id ?? d.Id));
console.log(`referenced by the app: ${used.length}`);
const summary = [];
for (const d of used) {
  const id = d._id ?? d.Id;
  await sleep(500);
  const meta = await kf.call("GET", `/metadata/2/${acc}/dataset/${id}/draft`);
  let rows = [], total = null, status = 0;
  for (let page = 1; page <= 40; page += 1) {
    const r = await kf.call("GET", `/dataset/2/${acc}/${id}/list?page_number=${page}&page_size=200`);
    status = r.status;
    if (r.status >= 400) break;
    const part = rowsOf(r.body);
    total = r.body?.Total ?? r.body?.total ?? total;
    rows.push(...part);
    if (part.length < 200 || rows.length >= BIG) break;
    await sleep(300);
  }
  const big = rows.length >= BIG || (total ?? 0) > BIG;
  save(`31-dataset-${safe(id)}.json`, { id, name: d.Name, metaStatus: meta.status, meta: meta.body, listStatus: status, total: total ?? rows.length, truncated: big, rows: big ? rows.slice(0, SAMPLE) : rows });
  summary.push(`${d.Name} (${id}): ${big ? `${total ?? ">=" + rows.length} rows, ${SAMPLE} kept` : `${rows.length} rows`} [meta ${meta.status}, list ${status}]`);
}
save("31-dataset-summary.json", summary);
console.log(summary.join("\n"));

// 2. Other apps on the account (the Principal Portal).
await sleep(500);
const apps = await kf.call("GET", `/flow/2/${acc}/application/?page_number=1&page_size=100`);
save("40-applications.json", { status: apps.status, body: apps.body });
const appList = rowsOf(apps.body);
console.log(`applications: ${apps.status} ${appList.map((a) => a.Name).join(" | ")}`);

// 3. Page layouts (components), first page only, to learn the endpoint.
const pages = rowsOf(JSON.parse(readFileSync(path.join(RAW, "03-pages.json"), "utf8")).body);
for (const tpl of ["/metadata/2/{acc}/page/{id}/draft", "/metadata/2/{acc}/application/{app}/page/{id}/draft", "/flow/2/{acc}/application/{app}/page/{id}/layout"]) {
  const id = pages[0]?._id ?? pages[0]?.Id;
  const r = await kf.call("GET", tpl.replace("{acc}", acc).replace("{app}", app).replace("{id}", id));
  console.log(`page layout ${r.status} ${tpl}`);
  if (r.status === 200) {
    for (const pg of pages) {
      const pid = pg._id ?? pg.Id;
      const pr = await kf.call("GET", tpl.replace("{acc}", acc).replace("{app}", app).replace("{id}", pid));
      save(`32-page-layout-${safe(pid)}.json`, { status: pr.status, body: pr.body });
      await sleep(300);
    }
    break;
  }
  await sleep(500);
}
