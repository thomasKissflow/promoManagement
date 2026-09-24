// Q3 — SequenceNumber on a Dataform and on a Process: does item create succeed, and is a number generated?
// Dataform: batch create (_is_created rows) AND the draft → submit path. Process: create → read → submit → read.
// Re-runnable: reuses its own [TEST] items. usage: node tooling/kf/probe/q3-sequence.mjs
import { kf, Q, recorder, flowId, formRows, procState, brief, err, sleep, getState, setState, TEST } from "./lib.mjs";
import { NAMES } from "./ir.mjs";

const ev = recorder("q3-sequence");
const F = flowId(NAMES.seqForm), P = flowId(NAMES.seqProc);
const summary = {};

// ---- Dataform: batch create ----
const labelBatch = `${TEST} Q3 seq form (batch)`;
let list = await formRows(F);
let rowB = list.rows.find((r) => r.Seq_Label === labelBatch);
if (!rowB) {
  const w = await kf.call("POST", `/form/2/{acc}/${F}/batch${Q}`, [{ Seq_Label: labelBatch, _is_created: true }], { retries: 0 });
  ev.log("form batch create", { ...brief(w), echo: Array.isArray(w.body) ? w.body.map((x) => ({ _id: x._id, Form_No: x.Form_No })) : undefined });
  await sleep(1500);
  list = await formRows(F);
  rowB = list.rows.find((r) => r.Seq_Label === labelBatch);
}
ev.log("form batch read-back", { listStatus: list.status, found: !!rowB, _id: rowB?._id, Form_No: rowB?.Form_No, created_by: rowB?._created_by });
summary.formBatch = rowB?.Form_No ?? null;
if (rowB?._created_by?._id) setState({ apiUser: rowB._created_by });

// ---- Dataform: draft → submit ----
const labelDraft = `${TEST} Q3 seq form (draft+submit)`;
let rowD = list.rows.find((r) => r.Seq_Label === labelDraft);
if (!rowD) {
  const c = await kf.call("POST", `/form/2/{acc}/${F}${Q}`, { Seq_Label: labelDraft }, { retries: 0 });
  ev.log("form draft create", { ...brief(c), _id: c.body?._id, is_draft: c.body?._is_draft, Form_No: c.body?.Form_No });
  if (c.status < 300 && c.body?._id) {
    const s = await kf.call("POST", `/form/2/{acc}/${F}/${c.body._id}/submit${Q}`, {}, { retries: 0 });
    ev.log("form draft submit", { ...brief(s), _id: s.body?._id, Form_No: s.body?.Form_No });
  }
  await sleep(1500);
  list = await formRows(F);
  rowD = list.rows.find((r) => r.Seq_Label === labelDraft);
}
ev.log("form draft read-back", { found: !!rowD, _id: rowD?._id, Form_No: rowD?.Form_No });
summary.formDraftSubmit = rowD?.Form_No ?? null;

// ---- Process: create → read → submit → read ----
const st = getState();
let pid = st.q3ProcessItem, aiid = st.q3ProcessAiid;
if (!pid) {
  const c = await kf.call("POST", `/process/2/{acc}/${P}${Q}`, { Seq_Title: `${TEST} Q3 seq process` }, { retries: 0 });
  ev.log("process create", { ...brief(c), body: c.status < 300 ? c.body : undefined });
  if (c.status < 300 && c.body?._id) { pid = c.body._id; aiid = c.body._activity_instance_id; setState({ q3ProcessItem: pid, q3ProcessAiid: aiid }); }
}
if (pid) {
  let s = await procState(P, pid, aiid);
  ev.log("process after create", { view: s.view, status: s.status, step: s.step, Request_No: s.item?.Request_No, created_by: s.item?._created_by });
  if (s.item?._created_by?._id && !getState().apiUser) setState({ apiUser: s.item._created_by });
  summary.processAtCreate = s.item?.Request_No ?? null;
  if (s.status === "Draft" || s.step === "Raise") {
    const sub = await kf.call("POST", `/process/2/{acc}/${P}/${pid}/${s.aiid}/submit${Q}`, {}, { retries: 0 });
    ev.log("process submit (StartEvent)", brief(sub).status < 300 ? { status: sub.status, body: sub.body } : err(sub));
    await sleep(2000);
    s = await procState(P, pid, s.aiid);
  }
  ev.log("process read-back", { view: s.view, status: s.status, step: s.step, contexts: s.contexts, Request_No: s.item?.Request_No });
  summary.processAfterSubmit = s.item?.Request_No ?? null;
  summary.processStep = s.step;
}
ev.save(summary);
console.log(JSON.stringify(summary));
