// Q5 — Runtime aggregate: "Line Records Total" on ZZ Probe Promotion = SUM(Line Amount) of the ZZ Probe Promo Line
// rows whose Promotion reference is THIS item (cross-flow per-item shape, master §4.4; added in stage C).
//   a) parents whose lines existed BEFORE the field was added: Q6 LOW (expect 190), Q6 EDGE (expect 500), HIGH (no lines)
//   b) a fresh Draft parent: read → add 2 lines (70) → read → add 1 line (30) → read → edit a line → read
//   c) does a scalar save on the parent (update route) change what the read returns?
// The embedded child-table aggregate (Lines Total) can't be exercised over REST: rows can't be written (Q1).
// Re-runnable. usage: node tooling/kf/probe/q5-aggregate.mjs
import { kf, Q, recorder, flowId, procState, formRows, err, sleep, getState, setState, TEST } from "./lib.mjs";
import { NAMES } from "./ir.mjs";

const ev = recorder("q5-aggregate");
const P = flowId(NAMES.promo), F = flowId(NAMES.lineForm);
const st = getState();
const summary = { existing: {}, fresh: [] };
const agg = async (id, aiid) => { const s = await procState(P, id, aiid); return { status: s.status, step: s.step, Line_Records_Total: s.item?.Line_Records_Total ?? null, Lines_Total: s.item?.Lines_Total ?? null, aiid: s.aiid }; };

for (const [k, want] of [["low", 190], ["edge", 500], ["high", 0]]) {
  const r = await agg(st[`q6_${k}`], st[`q6_${k}_aiid`]);
  ev.log(`a) existing parent ${k} (expect ${want})`, r);
  summary.existing[k] = { want, got: r.Line_Records_Total, status: r.status };
}

// b) fresh Draft parent
let pid = st.q5_parent, paiid = st.q5_parent_aiid;
if (!pid) {
  const c = await kf.call("POST", `/process/2/{acc}/${P}${Q}`, { Promo_Title: `${TEST} Q5 aggregate parent`, Amount: 1000 }, { retries: 0 });
  ev.log("b) create fresh parent", c.status < 300 ? { status: c.status, _id: c.body?._id } : err(c));
  pid = c.body._id; paiid = c.body._activity_instance_id; setState({ q5_parent: pid, q5_parent_aiid: paiid });
}
const addLines = async (lines) => {
  const have = (await formRows(F)).rows.map((r) => r.Line_Label);
  const todo = lines.filter((l) => !have.includes(l.Line_Label));
  if (!todo.length) return "exists";
  const w = await kf.call("POST", `/form/2/{acc}/${F}/batch${Q}`, todo.map((l) => ({ ...l, Promotion: { _id: pid }, _is_created: true })), { retries: 0 });
  return w.status < 300 ? w.status : err(w);
};
let r = await agg(pid, paiid);
ev.log("b0) fresh parent, no lines (expect 0/null)", r);
summary.fresh.push({ step: "no lines", want: 0, got: r.Line_Records_Total });

ev.log("b1) add 2 lines (30 + 40)", { write: await addLines([{ Line_Label: `${TEST} Q5 L1`, SKU: "Q5-1", Qty: 3, Unit_Price: 10, Line_Amount: 30 }, { Line_Label: `${TEST} Q5 L2`, SKU: "Q5-2", Qty: 4, Unit_Price: 10, Line_Amount: 40 }]) });
await sleep(2500);
r = await agg(pid, paiid);
ev.log("b1) read (expect 70)", r);
summary.fresh.push({ step: "after 2 lines", want: 70, got: r.Line_Records_Total });

ev.log("b2) add 1 line (30)", { write: await addLines([{ Line_Label: `${TEST} Q5 L3`, SKU: "Q5-3", Qty: 1, Unit_Price: 30, Line_Amount: 30 }]) });
await sleep(2500);
r = await agg(pid, paiid);
ev.log("b2) read (expect 100)", r);
summary.fresh.push({ step: "after 3 lines", want: 100, got: r.Line_Records_Total });

// edit a line amount (L1 30 → 35) via batch update
const l1 = (await formRows(F)).rows.find((x) => x.Line_Label === `${TEST} Q5 L1`);
if (l1 && l1.Line_Amount !== 35) {
  const u = await kf.call("POST", `/form/2/{acc}/${F}/batch${Q}`, [{ _id: l1._id, Line_Amount: 35 }], { retries: 0 });
  ev.log("b3) edit L1 amount 30 → 35", u.status < 300 ? { status: u.status } : err(u));
  await sleep(2500);
}
r = await agg(pid, paiid);
ev.log("b3) read (expect 105)", r);
summary.fresh.push({ step: "after edit", want: 105, got: r.Line_Records_Total });

// c) scalar save on the parent, then read again
if (r.status === "Draft") {
  const u = await kf.call("POST", `/process/2/{acc}/${P}/${pid}/${r.aiid}${Q}`, { Amount: 1001 }, { retries: 0 });
  await sleep(2000);
  const r2 = await agg(pid, paiid);
  ev.log("c) after a scalar save on the parent", { save: u.status < 300 ? u.status : err(u), ...r2 });
  summary.afterParentSave = r2.Line_Records_Total;
}
// d) alternatives when the assignee read shows nothing: (1) the admin read route, (2) a StartEvent submit
//    (does the aggregate compute on a workflow hop?)
const adm = await kf.call("GET", `/process/2/{acc}/admin/${P}/${pid}${Q}`);
ev.log("d1) admin read of the fresh parent", { status: adm.status, Line_Records_Total: adm.body?.Line_Records_Total ?? null, hasKey: adm.body && "Line_Records_Total" in adm.body, ...(adm.status >= 300 ? err(adm) : {}) });
summary.adminRead = adm.body?.Line_Records_Total ?? null;
let r3 = await agg(pid, paiid);
if (r3.status === "Draft") {
  const sub = await kf.call("POST", `/process/2/{acc}/${P}/${pid}/${r3.aiid}/submit${Q}`, {}, { retries: 0 });
  await sleep(2500);
  r3 = await agg(pid, paiid);
  ev.log("d2) after StartEvent submit", { submit: sub.status < 300 ? sub.status : err(sub), ...r3 });
}
summary.afterSubmit = { status: r3.status, step: r3.step, got: r3.Line_Records_Total };
const adm2 = await kf.call("GET", `/process/2/{acc}/admin/${P}/${pid}${Q}`);
summary.adminReadAfterSubmit = adm2.body?.Line_Records_Total ?? null;
ev.log("d3) admin read after submit", { status: adm2.status, Line_Records_Total: adm2.body?.Line_Records_Total ?? null, keys: adm2.body ? Object.keys(adm2.body).filter((k) => !k.startsWith("_")) : [] });
ev.save(summary);
console.log(JSON.stringify(summary, null, 1));
