// Phase 1 · READ-ONLY discovery of the customer's reference app: structure first (app, flows, fields, workflow
// definitions, roles, pages, integrations), then every record. All calls go through kf-readonly.mjs's guard.
// Output: reference-app/raw/*.json (gitignored; holds the customer's names and data, never committed).
// Usage: node tooling/reference-app/discover.mjs [--no-records]
import { writeFileSync } from "node:fs";
import path from "node:path";
import { RAW, readonlyClient } from "./kf-readonly.mjs";

const kf = readonlyClient();
// REF_APP=<app id> reads another app on the same account (e.g. the principal portal), into files prefixed P-.
const { acc } = kf;
const app = process.env.REF_APP ?? kf.app;
const PREFIX = process.env.REF_APP ? "P-" : "";
const noRecords = process.argv.includes("--no-records");
const save = (name, data) => writeFileSync(path.join(RAW, PREFIX + name), JSON.stringify(data, null, 2));
const rowsOf = (b) => (Array.isArray(b) ? b : b?.Data ?? b?.data ?? b?.Items ?? b?.items ?? []);
const safe = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, "_");
const issues = [];

async function get(name, p) {
  const r = await kf.call("GET", p);
  if (r.status >= 400) issues.push(`${r.status} GET ${p}`);
  save(name, { status: r.status, path: p, body: r.body });
  return r;
}

async function pageAll(fetchPage, size = 200) {
  const out = [];
  for (let page = 1; page <= 500; page += 1) {
    const r = await fetchPage(page, size);
    if (r.status >= 400) { issues.push(`${r.status} on page ${page}`); break; }
    const rows = rowsOf(r.body);
    out.push(...rows);
    if (rows.length < size) break;
  }
  return out;
}

console.log(`Reading ${app} (read-only) on ${kf.domain}`);
await get("00-app.json", `/flow/2/${acc}/application/${app}`);
const families = ["process", "form", "case", "list", "dataset"];
const flows = [];
for (const fam of families) {
  const r = await get(`01-flows-${fam}.json`, `/flow/2/${acc}/${fam}/?_application_id=${app}&page_number=1&page_size=300`);
  for (const f of rowsOf(r.body)) flows.push({ family: fam, id: f._id ?? f.Id, name: f.Name, status: f.Status });
}
const roles = await get("02-roles.json", `/app_role/2/${acc}/list?_application_id=${app}`);
const roleDetails = [];
for (const role of rowsOf(roles.body)) {
  const id = role._id ?? role.Id;
  if (id) roleDetails.push((await kf.call("GET", `/app_role/2/${acc}/${id}?_application_id=${app}`)).body);
}
save("02b-role-details.json", roleDetails);
const pages = await get("03-pages.json", `/flow/2/${acc}/application/${app}/page/`);
for (const pg of rowsOf(pages.body)) {
  const id = pg._id ?? pg.Id;
  if (id) await get(`03b-page-${safe(id)}.json`, `/flow/2/${acc}/application/${app}/page/${id}`);
}
await get("04-integrations.json", `/flow/2/${acc}/integration/?_application_id=${app}&page_number=1&page_size=300`);
save("05-flows.json", flows);
console.log(`${flows.length} flows, ${roleDetails.length} roles, ${rowsOf(pages.body).length} pages`);

for (const f of flows) {
  const tag = `${f.family}-${safe(f.id)}`;
  if (f.family === "list") {
    await get(`12-listitems-${tag}.json`, `/flow/2/${acc}/list/${f.id}/items`);
    continue;
  }
  const fields = await get(`10-allfields-${tag}.json`, `/${f.family}/2/${acc}/${f.id}/allfields`);
  await get(`11-metadata-${tag}.json`, `/metadata/2/${acc}/${f.family}/${f.id}/draft`);
  await get(`13-members-${tag}.json`, `/flow/2/${acc}/${f.family}/${f.id}/member`);
  if (noRecords) continue;
  // Records: read every item. Processes are read in each state with every field as a column.
  let rows = [];
  if (f.family === "form") {
    rows = await pageAll((page, size) => kf.call("POST", `/form/2/${acc}/${f.id}/allitems/list?page_size=${size}&page_number=${page}`, {}));
  } else if (f.family === "process") {
    const cols = rowsOf(fields.body).map((x) => x.Id ?? x._id).filter(Boolean).map((Id) => ({ Id }));
    const byId = new Map();
    for (const view of ["draft", "inprogress", "completed", "rejected", "withdrawn"]) {
      const part = await pageAll((page, size) => kf.call("POST", `/process/2/${acc}/${f.id}/myitems/${view}?apply_preference=false&page_size=${size}&page_number=${page}`, { Columns: cols }));
      for (const r of part) byId.set(r._id, { ...byId.get(r._id), ...r, _view: view });
    }
    rows = [...byId.values()];
  } else if (f.family === "case") {
    rows = await pageAll((page, size) => kf.call("GET", `/case/2/${acc}/${f.id}/list?page_size=${size}&page_number=${page}`));
  } else if (f.family === "dataset") {
    rows = await pageAll((page, size) => kf.call("GET", `/dataset/2/${acc}/${f.id}/list?page_size=${size}&page_number=${page}`));
  }
  save(`20-records-${tag}.json`, rows);
  console.log(`  [${f.family}] ${f.name}: ${rows.length} records`);
}
save("_issues.json", issues);
console.log(`Done: ${kf.calls()} read calls, ${issues.length} not readable (see _issues.json). Nothing was written.`);
