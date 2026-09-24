// Q2 — Promotion lines as a SEPARATE dataform ("ZZ Probe Promo Line") with a Reference {_id} to the parent
// process item. Batch create (POST /form/2/{acc}/{form}/batch, rows _is_created:true), list read-back
// (POST …/allitems/list), check the reference resolves (nested lookup Promo Title). Then a batch UPDATE of one
// row (row with _id, no _is_created) to see whether the same batch route edits.
// Parents: the Q6 LOW item (3 lines, 50+40+100 = 190) and the Q6 EDGE item (1 line, 500) — Q5 sums these.
// Re-runnable: skips rows whose Line_Label already exists. usage: node tooling/kf/probe/q2-line-dataform.mjs
import { kf, Q, recorder, flowId, formRows, brief, err, sleep, getState, setState, TEST } from "./lib.mjs";
import { NAMES } from "./ir.mjs";

const ev = recorder("q2-line-dataform");
const F = flowId(NAMES.lineForm);
const st = getState();
if (!st.q6_low || !st.q6_edge) { console.error("run q6-conditions-parallel.mjs first (parents)"); process.exit(1); }
const want = [
  { Line_Label: `${TEST} Q2 low L1`, Promotion: { _id: st.q6_low }, SKU: "SKU-100", Qty: 5, Unit_Price: 10, Line_Amount: 50 },
  { Line_Label: `${TEST} Q2 low L2`, Promotion: { _id: st.q6_low }, SKU: "SKU-200", Qty: 2, Unit_Price: 20, Line_Amount: 40 },
  { Line_Label: `${TEST} Q2 low L3`, Promotion: { _id: st.q6_low }, SKU: "SKU-300", Qty: 1, Unit_Price: 100, Line_Amount: 100 },
  { Line_Label: `${TEST} Q2 edge L1`, Promotion: { _id: st.q6_edge }, SKU: "SKU-400", Qty: 10, Unit_Price: 50, Line_Amount: 500 },
];
const summary = {};
let list = await formRows(F);
const missing = want.filter((w) => !list.rows.some((r) => r.Line_Label === w.Line_Label));
if (missing.length) {
  const w = await kf.call("POST", `/form/2/{acc}/${F}/batch${Q}`, missing.map((r) => ({ ...r, _is_created: true })), { retries: 0 });
  ev.log(`batch create ${missing.length} rows`, w.status < 300 ? { status: w.status, echo: Array.isArray(w.body) ? w.body.map((x) => ({ _id: x._id, Line_Label: x.Line_Label, Promotion: x.Promotion })) : w.body } : err(w));
  await sleep(2000);
  list = await formRows(F);
}
const mine = list.rows.filter((r) => want.some((w) => w.Line_Label === r.Line_Label));
ev.log("list read-back", { listStatus: list.status, totalRows: list.rows.length, matched: mine.length, rows: mine.map((r) => ({ _id: r._id, Line_Label: r.Line_Label, Promotion: r.Promotion, Line_Amount: r.Line_Amount })) });
summary.create = { sent: want.length, readBack: mine.length, referenceShape: mine[0]?.Promotion ?? null, allParentIdsMatch: mine.every((r) => want.find((w) => w.Line_Label === r.Line_Label)?.Promotion._id === r.Promotion?._id) };
setState({ q2_lines: mine.map((r) => r._id) });

// per-parent read: does the view-scoped list accept a server-side search (q=)?
const qs = await kf.call("POST", `/form/2/{acc}/${F}/allitems/list${Q}&page_size=200&page_number=1&q=${encodeURIComponent("Q2 low")}`, {});
ev.log("list with q= search", { ...brief(qs), rows: (qs.body?.Data ?? []).map((r) => r.Line_Label) });

// batch UPDATE: same route, row carries _id and no _is_created (edit L2 qty 2 → 3, amount 40 → 60, then restore)
const l2 = mine.find((r) => r.Line_Label === `${TEST} Q2 low L2`);
if (l2) {
  const u = await kf.call("POST", `/form/2/{acc}/${F}/batch${Q}`, [{ _id: l2._id, Qty: 3, Line_Amount: 60 }], { retries: 0 });
  await sleep(1500);
  const after = (await formRows(F)).rows.find((r) => r._id === l2._id);
  ev.log("batch update (row with _id)", { ...(u.status < 300 ? { status: u.status } : err(u)), readBack: { Qty: after?.Qty, Line_Amount: after?.Line_Amount, Line_Label: after?.Line_Label, Promotion: after?.Promotion?._id } });
  summary.batchUpdate = { status: u.status, landed: after?.Line_Amount === 60, keptOtherFields: after?.Line_Label === l2.Line_Label && after?.Promotion?._id === st.q6_low };
  // restore via the single-item update route (POST /form/2/{acc}/{form}/{itemId})
  const r = await kf.call("POST", `/form/2/{acc}/${F}/${l2._id}${Q}`, { Qty: 2, Line_Amount: 40 }, { retries: 0 });
  await sleep(1500);
  const back = (await formRows(F)).rows.find((x) => x._id === l2._id);
  ev.log("single-item update route (restore)", { ...(r.status < 300 ? { status: r.status } : err(r)), readBack: { Qty: back?.Qty, Line_Amount: back?.Line_Amount } });
  summary.singleUpdate = { status: r.status, landed: back?.Line_Amount === 40 };
}
ev.save(summary);
console.log(JSON.stringify(summary, null, 1));
