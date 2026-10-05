// P2, P10, P7 (design-v2 §7) on "ZZ Rebase Perms":
//   Request [Level_1_Approver, Routing_JSON, Stage_Code ReadOnly; Routing_Hash, Control_Flag Hidden]
//   → Approval level 1 [Title, Amount, Header_Note, Remarks Editable; Control_Flag Hidden; rest ReadOnly; Reject Hidden]
//   → Approval level 2 [Remarks Editable; Reject shown] → Post approval [all ReadOnly; Reject Hidden] → Done
// P2  writes of ReadOnly / Hidden fields at Start: on create, then through the Start update route of a draft.
// P10 per-step writes on the assignee route: allowed fields land, refused fields are named, nothing partial lands.
// P7  REST reject where the step hides Reject, and where it shows it ("[RETIRED]" note: status, record kept, out of
//     the caller's in-progress list); withdraw by the initiator; reject by a FIELD assignee (Field Assignee flow).
// All as the API user (admin, member of every role): an ordinary user's SDK session is not available headless.
// Every attempt is one request; a refused write is read back to prove nothing landed. Nothing is deleted.
// usage: node tooling/kf/probe/p2-p10-p7-perms.mjs
import { recorder } from "./lib.mjs";
import { R } from "./rebase-ir.mjs";
import { kf, Q, rows, rid, items, saveItem, ME, out, create, update, submit, reject, read, sleep } from "./rebase-lib.mjs";

const ev = recorder("rebase-p2-p10-p7");
const P = rid(R.perms);
const ctx0 = (s) => (Array.isArray(s.item?._current_context) ? s.item._current_context : []).map((c) => ({ step: c._context_current_step, aiid: c._context_activity_instance_id, assigned: (c._context_assigned_to ?? []).map((a) => a.Name ?? a._id) }))[0];
const pickVals = (it, keys) => Object.fromEntries(keys.map((k) => [k, it?.[k] ?? null]));
const FIELDS = ["Title", "Amount", "Header_Note", "Level_1_Approver", "Routing_JSON", "Routing_Hash", "Stage_Code", "Control_Flag", "Remarks"];
const summary = { P2: {}, P10: {}, P7: {} };
const sample = { Amount: 1234, Header_Note: "[TEST] header note", Level_1_Approver: [{ _id: ME._id }], Routing_JSON: '{"L1":["UsATUIj4RC2p"]}', Routing_Hash: "probe-hash-1", Stage_Code: "ACT.L1", Control_Flag: "Yes", Remarks: "[TEST] remark", Title: "[TEST] P10 title edit" };

async function item(key, title) {
  let { id, aiid } = items()[key] || {};
  if (!id) {
    const cr = await create(P, { Title: title });
    ev.log(`${key} create (control, Title only)`, { ...out(cr.r), id: cr.id });
    if (!cr.id) throw new Error(`${key}: control create failed`);
    ({ id, aiid } = cr); saveItem(key, { id, aiid, flow: P });
  }
  return { id, aiid };
}
/** one field write on the update route, then a read-back of the field */
async function tryWrite(tag, id, aiid, body) {
  const r = await update(P, id, aiid, body);
  await sleep(1000);
  const s = await read(P, id, aiid);
  const rec = { body: Object.keys(body), ...out(r), after: pickVals(s.item, Object.keys(body)) };
  ev.log(tag, rec);
  return rec;
}
async function walkTo(id, s, stepName) {
  for (let hop = 0; hop < 5; hop++) {
    const c = s.status === "Draft" ? { step: "Request", aiid: s.aiid } : ctx0(s);
    if (!c?.aiid || c.step === stepName) return s;
    const r = await submit(P, id, c.aiid);
    ev.log(`  submit ${c.step}`, out(r));
    await sleep(1500);
    s = await read(P, id, c.aiid);
    if (r.status >= 300) return s;
  }
  return s;
}

// ── P2: create with a ReadOnly / Hidden field at Start (one field per attempt) ──
summary.P2.create = {};
for (const k of ["Level_1_Approver", "Routing_JSON", "Routing_Hash", "Stage_Code", "Control_Flag"]) {
  if (items()[`p2create_${k}`]) { summary.P2.create[k] = items()[`p2create_${k}`]; continue; }
  const cr = await create(P, { Title: `[TEST] P2 create with ${k}`, [k]: sample[k] });
  let landed;
  if (cr.id) { await sleep(1000); const s = await read(P, cr.id, cr.aiid); landed = pickVals(s.item, [k]); }
  const rec = { ...out(cr.r), id: cr.id ?? null, landed };
  saveItem(`p2create_${k}`, rec);
  summary.P2.create[k] = rec;
  ev.log(`P2 create with ${k}`, rec);
}

// ── P2: the Start update route of a draft, then P10 along the steps (control item s1) ──
const s1 = await item("p10s1", "[TEST] P2/P10 control item");
let s = await read(P, s1.id, s1.aiid);
if (s.status === "Draft") {
  summary.P2.startUpdate = {};
  for (const k of ["Header_Note", "Level_1_Approver", "Routing_JSON", "Routing_Hash", "Stage_Code", "Control_Flag"]) summary.P2.startUpdate[k] = await tryWrite(`P2 start update ${k}`, s1.id, s.aiid, { [k]: sample[k] });
  summary.P2.startUpdateMixed = await tryWrite("P2 start update Header_Note + Routing_JSON + Routing_Hash", s1.id, s.aiid, { Header_Note: "[TEST] mixed", Routing_JSON: "{}", Routing_Hash: "probe-hash-2" });
}
s = await walkTo(s1.id, s, "Approval level 1");
let c = ctx0(s);
if (c?.step === "Approval level 1") {
  const L = (summary.P10.L1 = {});
  for (const k of ["Header_Note", "Remarks", "Amount", "Title", "Stage_Code", "Control_Flag", "Routing_JSON", "Level_1_Approver"]) L[k] = await tryWrite(`P10 L1 write ${k}`, s1.id, c.aiid, { [k]: sample[k] });
  L.mixed = await tryWrite("P10 L1 write Header_Note + Stage_Code + Control_Flag", s1.id, c.aiid, { Header_Note: "[TEST] mixed L1", Stage_Code: "X", Control_Flag: "No" });
}
s = await walkTo(s1.id, s, "Approval level 2");
c = ctx0(s);
if (c?.step === "Approval level 2") {
  const L = (summary.P10.L2 = {});
  for (const k of ["Remarks", "Header_Note", "Amount", "Stage_Code"]) L[k] = await tryWrite(`P10 L2 write ${k}`, s1.id, c.aiid, { [k]: sample[k] + (typeof sample[k] === "string" ? " (L2)" : 1) });
}
s = await walkTo(s1.id, s, "Post approval");
c = ctx0(s);
if (c?.step === "Post approval") {
  const L = (summary.P10.POST = {});
  for (const k of ["Remarks", "Header_Note"]) L[k] = await tryWrite(`P10 Post approval write ${k}`, s1.id, c.aiid, { [k]: "[TEST] post-approval write" });
  // P7: REST reject where the step HIDES Reject (last action on s1)
  const rj = await reject(P, s1.id, c.aiid, "[TEST] reject attempt where Reject is hidden (Post approval)");
  await sleep(1500);
  const after = await read(P, s1.id, c.aiid);
  summary.P7.rejectHiddenPost = { ...out(rj), after: { status: after.status, view: after.view } };
  ev.log("P7 reject at Post approval (Reject hidden)", summary.P7.rejectHiddenPost);
  if (after.status !== "Rejected") { const r = await submit(P, s1.id, c.aiid); ev.log("  submit Post approval", out(r)); }
}
summary.P10.finalValues = pickVals((await read(P, s1.id, s1.aiid)).item, FIELDS);

// ── P7: reject at L1 (hidden) then at L2 (shown) with a [RETIRED] note ──
const s2 = await item("p7s2", "[TEST] P7 retire probe");
s = await walkTo(s2.id, await read(P, s2.id, s2.aiid), "Approval level 1");
c = ctx0(s);
if (c?.step === "Approval level 1") {
  const rj = await reject(P, s2.id, c.aiid, "[TEST] reject attempt where Reject is hidden (Approval level 1)");
  await sleep(1500);
  s = await read(P, s2.id, c.aiid);
  summary.P7.rejectHiddenL1 = { ...out(rj), after: { status: s.status, view: s.view } };
  ev.log("P7 reject at Approval level 1 (Reject hidden)", summary.P7.rejectHiddenL1);
}
if (s.status === "InProgress") {
  s = await walkTo(s2.id, s, "Approval level 2");
  c = ctx0(s);
  if (c?.step === "Approval level 2") {
    const before = (await kf.call("POST", `/process/2/{acc}/${P}/myitems/inprogress?apply_preference=false&page_number=1&page_size=200&_application_id=${kf.app}`, {}));
    const rj = await reject(P, s2.id, c.aiid, "[RETIRED] retired by the P7 probe: superseded test item");
    await sleep(1500);
    const after = await read(P, s2.id, c.aiid);
    const inprog = rows((await kf.call("POST", `/process/2/{acc}/${P}/myitems/inprogress?apply_preference=false&page_number=1&page_size=200&_application_id=${kf.app}`, {})).body).some((x) => x._id === s2.id);
    const rejected = rows((await kf.call("POST", `/process/2/{acc}/${P}/myitems/rejected?apply_preference=false&page_number=1&page_size=200&_application_id=${kf.app}`, {})).body).find((x) => x._id === s2.id);
    const admin = (await kf.call("GET", `/process/2/{acc}/admin/${P}/${s2.id}${Q}`)).body;
    summary.P7.retireL2 = { ...out(rj), wasInProgressList: rows(before.body).some((x) => x._id === s2.id), status: after.status, view: after.view, stillInProgressList: inprog, inRejectedList: !!rejected, note: after.item?._note ?? rejected?._note ?? null, recordKept: { status: admin?._status, Title: admin?.Title, currentAssigned: admin?._current_assigned_to ?? null } };
    ev.log("P7 reject at Approval level 2 (Reject shown) with [RETIRED]", summary.P7.retireL2);
  }
}

// ── P7: withdraw by the initiator (item at Approval level 1) ──
const s3 = await item("p7s3", "[TEST] P7 withdraw probe");
s = await walkTo(s3.id, await read(P, s3.id, s3.aiid), "Approval level 1");
if (s.status === "InProgress") {
  const w = await kf.call("POST", `/process/2/{acc}/${P}/${s3.id}/withdraw${Q}`, { Note: "[TEST] withdrawn by the initiator (P7 probe)" }, { retries: 0 });
  await sleep(1500);
  const after = await read(P, s3.id, s.aiid);
  summary.P7.withdraw = { route: "POST …/{item}/withdraw {Note}", ...out(w), status: after.status, view: after.view };
  ev.log("P7 withdraw by the initiator", summary.P7.withdraw);
} else summary.P7.withdraw = items().p7s3_withdraw ?? { note: `item at ${s.status}` };

// ── P7: reject by a FIELD assignee (Field Assignee flow, "Field user step" assigned through L1_Approver) ──
const PF = rid(R.route);
let f5 = items().p7s5;
if (!f5) { const cr = await create(PF, { Title: "[TEST] P7 reject by field assignee", L1_Approver: { _id: ME._id }, L2_Approvers: [{ _id: ME._id }] }); ev.log("p7s5 create", { ...out(cr.r), id: cr.id }); f5 = { id: cr.id, aiid: cr.aiid, flow: PF }; saveItem("p7s5", f5); }
let sf = await read(PF, f5.id, f5.aiid);
if (sf.status === "Draft") { const r = await kf.call("POST", `/process/2/{acc}/${PF}/${f5.id}/${sf.aiid}/submit${Q}`, {}, { retries: 0 }); ev.log("p7s5 submit Request", out(r)); await sleep(1500); sf = await read(PF, f5.id, sf.aiid); }
const cf = ctx0(sf);
if (cf?.step === "Field user step") {
  const rj = await kf.call("POST", `/process/2/{acc}/${PF}/${f5.id}/${cf.aiid}/reject${Q}`, { Note: "[RETIRED] rejected by the field assignee (P7 probe)" }, { retries: 0 });
  await sleep(1500);
  const after = await read(PF, f5.id, cf.aiid);
  summary.P7.rejectByFieldAssignee = { step: cf.step, assignedVia: cf.assigned, ...out(rj), status: after.status, view: after.view };
  ev.log("P7 reject by field assignee", summary.P7.rejectByFieldAssignee);
}
ev.save(summary);
console.log(JSON.stringify(summary, null, 1).slice(0, 8000));
