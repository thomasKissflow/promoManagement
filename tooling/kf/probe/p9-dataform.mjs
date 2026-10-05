// P9 — dataform self-reference and Multiselect writes (design-v2 §7). Dataform "ZZ Rebase Account":
//   Account Name, Account Code, Parent Chain (Reference → ZZ Rebase Account itself), Suspected Units (Multiselect,
//   list ZZ Rebase Units). The flow published with the self-reference (p0-apply evidence). Here: a chain row and a
//   store row pointing at it (batch create), a partial update of the multi-select, an off-list value, read-backs.
// The process-side multi-select write (Finance_Decision on the assignee route) is in p6-loops. Rows are [TEST].
// usage: node tooling/kf/probe/p9-dataform.mjs
import { recorder } from "./lib.mjs";
import { R } from "./rebase-ir.mjs";
import { kf, Q, rows, rid, items, saveItem, out, sleep } from "./rebase-lib.mjs";

const ev = recorder("rebase-p9-dataform");
const F = rid(R.account);
const batch = (body) => kf.call("POST", `/form/2/{acc}/${F}/batch${Q}`, body, { retries: 0 });
const list = async () => rows((await kf.call("POST", `/form/2/{acc}/${F}/allitems/list${Q}&page_size=200&page_number=1`, {})).body);
const pick = (r) => r && ({ _id: r._id, Account_Name: r.Account_Name, Account_Code: r.Account_Code, Parent_Chain: r.Parent_Chain ?? null, Suspected_Units: r.Suspected_Units ?? null });
const summary = {};

let st = items();
if (!st.p9chain) {
  const r = await batch([{ _is_created: true, Account_Name: "[TEST] P9 chain", Account_Code: "ZZ-CHAIN-1", Suspected_Units: ["North", "East"] }]);
  const id = rows(r.body)[0]?._id ?? r.body?.[0]?._id;
  summary.createChain = { ...out(r), id, echo: pick(rows(r.body)[0]) };
  ev.log("batch create chain row (Multiselect 2 values)", summary.createChain);
  if (id) st = saveItem("p9chain", id);
  await sleep(1500);
}
if (st.p9chain && !st.p9store) {
  const r = await batch([{ _is_created: true, Account_Name: "[TEST] P9 store", Account_Code: "ZZ-STORE-1", Parent_Chain: { _id: st.p9chain }, Suspected_Units: ["South"] }]);
  const id = rows(r.body)[0]?._id;
  summary.createStore = { ...out(r), id, echo: pick(rows(r.body)[0]) };
  ev.log("batch create store row → Parent_Chain = chain row (self-reference)", summary.createStore);
  if (id) st = saveItem("p9store", id);
  await sleep(1500);
}
if (st.p9store) {
  const r = await batch([{ _id: st.p9store, Suspected_Units: ["South", "West"] }]);
  await sleep(1500);
  const g1 = await kf.call("GET", `/form/2/{acc}/${F}/${st.p9store}${Q}`);
  summary.updateMulti = { ...out(r), after: g1.body?.Suspected_Units ?? null, Account_Code: g1.body?.Account_Code };
  ev.log("batch partial update Suspected_Units → [South, West], read back", summary.updateMulti);
  await sleep(1500);
  const bad = await batch([{ _id: st.p9store, Suspected_Units: ["Nowhere"] }]);
  await sleep(1500);
  const g2 = await kf.call("GET", `/form/2/{acc}/${F}/${st.p9store}${Q}`);
  summary.offList = { ...out(bad), after: g2.body?.Suspected_Units ?? null };
  ev.log("batch update Suspected_Units → [Nowhere] (not on the list), read back", summary.offList);
  await sleep(1500);
  const r3 = await batch([{ _id: st.p9store, Suspected_Units: ["South", "West"] }]);
  await sleep(1500);
  const g3 = await kf.call("GET", `/form/2/{acc}/${F}/${st.p9store}${Q}`);
  summary.restore = { ...out(r3), after: g3.body?.Suspected_Units ?? null };
  ev.log("restore Suspected_Units → [South, West], read back", summary.restore);
  await sleep(1500);
}
const all = await list();
summary.readback = all.filter((r) => [st.p9chain, st.p9store].includes(r._id)).map(pick);
ev.log("list read-back", { rows: summary.readback });
const one = st.p9store ? (await kf.call("GET", `/form/2/{acc}/${F}/${st.p9store}${Q}`)) : null;
summary.getStore = one ? { status: one.status, row: pick(one.body) } : null;
ev.log("single GET store row", summary.getStore);
ev.save(summary);
console.log(JSON.stringify(summary, null, 1));
