// READ-ONLY: the principal portal flows the integrations write to (portals do not list flows through the app API).
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { RAW, readonlyClient } from "./kf-readonly.mjs";
const kf = readonlyClient();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const save = (name, data) => writeFileSync(path.join(RAW, name), JSON.stringify(data, null, 1));
const s = readFileSync(path.join(RAW, "24-integration-details.json"), "utf8");
// Candidate flow ids: anything the portal integrations name that looks like a flow id.
const ids = [...new Set([...(s.match(/[A-Za-z0-9]+(?:_[A-Za-z0-9]+)*_Portal(?:_[A-Za-z0-9]+)*_A\d\d/g) ?? []), ...(s.match(/"ProcessId":"(Pk[A-Za-z0-9]+)"/g) ?? []).map((x) => x.slice(13, -1))])];
console.log("candidates:", ids.join(", "));
for (const id of ids) {
  for (const fam of ["process", "form"]) {
    const af = await kf.call("GET", `/${fam}/2/${kf.acc}/${id}/allfields`);
    await sleep(400);
    if (af.status !== 200) continue;
    const meta = await kf.call("GET", `/metadata/2/${kf.acc}/${fam}/${id}/draft`);
    const items = fam === "process" ? await kf.call("GET", `/process/2/${kf.acc}/admin/${id}/item?page_number=1&page_size=200`) : await kf.call("POST", `/form/2/${kf.acc}/${id}/allitems/list?page_size=200&page_number=1`, {});
    save(`P-flow-${fam}-${id}.json`, { allfields: af.body, metaStatus: meta.status, meta: meta.body, itemsStatus: items.status, items: items.body });
    const n = Array.isArray(items.body) ? items.body.length : (items.body?.Data ?? items.body?.data ?? []).length;
    console.log(`${fam} ${id}: fields ok, definition ${meta.status}, items ${items.status} (${n})`);
    break;
  }
}
