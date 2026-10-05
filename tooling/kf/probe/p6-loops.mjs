// P6 — parallel branches from a multi-select decision, a goto loop back to an earlier step, and native send-back
// (design-v2 §7). Flow "ZZ Rebase Loops":
//   Request → Execution → Finance review [Finance_Decision (Multiselect), Rework_Code editable]
//   → Finance branches { Proof rework [when HAS(Finance_Decision,"Insufficient proof")] |
//                        Master data fix [when HAS(Finance_Decision,"Master data correction")] }
//   → GotoTask "Back to finance review" [when Rework_Code = 1] → Posting approval → Done
// a) decision {Insufficient proof, Master data correction}, Rework_Code 1 → both arms, then the goto lands back at
//    Finance review; there decision {Send to posting}, Rework_Code 0 → Posting approval; then a native send-back
//    Posting approval → Finance review (GET …/sendback/path, POST …/sendback {Note,_id}); then on to Completed.
// b) decision {Insufficient proof}, Rework_Code 0 → only the proof arm, no loop, → Posting approval → Completed.
// usage: node tooling/kf/probe/p6-loops.mjs [--fix]   (--fix re-homes HAS to Category "StringList" first)
import { join } from "node:path";
import { recorder } from "./lib.mjs";
import { R } from "./rebase-ir.mjs";
import { patchProcess } from "../workflow-ext.mjs";
import { kf, Q, STATE_DIR, rid, items, saveItem, out, create, update, submit, read, sleep } from "./rebase-lib.mjs";

const fix = process.argv.includes("--fix");
const ev = recorder(fix ? "rebase-p6-loops" : "rebase-p6-run1-engine-has");
const P = rid(R.loops);
if (fix) ev.log("patch: re-home HAS / logical nodes", await patchProcess(P, {}, { publish: true, backupDir: join(STATE_DIR, "backups") }));
const ctxs = (s) => (Array.isArray(s.item?._current_context) ? s.item._current_context : []).map((c) => ({ step: c._context_current_step, aiid: c._context_activity_instance_id }));
const suffix = fix ? "" : "_run1";
const summary = {};

async function step(id, s, label, { write, expect } = {}) {
  const open = s.status === "Draft" ? [{ step: "Request", aiid: s.aiid }] : ctxs(s);
  const c = open[0];
  if (!c?.aiid) return { s, rec: { label, error: `nothing open (status ${s.status})` } };
  const rec = { label, at: open.map((x) => x.step) };
  if (write) { const u = await update(P, id, c.aiid, write); rec.write = { body: write, ...out(u) }; await sleep(1000); }
  const r = await submit(P, id, c.aiid);
  rec.submit = { step: c.step, ...out(r) };
  await sleep(1500);
  s = await read(P, id, c.aiid);
  rec.now = { status: s.status, open: ctxs(s).map((x) => x.step), Finance_Decision: s.item?.Finance_Decision, Rework_Code: s.item?.Rework_Code };
  if (expect) rec.expected = expect;
  ev.log(label, rec);
  return { s, rec, ok: r.status < 300 };
}
async function run(key, plan) {
  let { id, aiid } = items()[key] || {};
  if (!id) { const cr = await create(P, { Title: `[TEST] P6 ${key}` }); ev.log(`${key} create`, { ...out(cr.r), id: cr.id }); if (!cr.id) return; ({ id, aiid } = cr); saveItem(key, { id, aiid, flow: P }); }
  let s = await read(P, id, aiid);
  const path = [];
  for (const p of plan) {
    if (["Completed", "Rejected"].includes(s.status)) break;
    if (p.sendBackTo) {
      const c = ctxs(s)[0];
      const pathR = await kf.call("GET", `/process/2/{acc}/${P}/${id}/${c.aiid}/sendback/path${Q}`);
      const back = (pathR.body?.SendBackPath ?? []).filter((x) => x.Name === p.sendBackTo).at(-1);
      const rec = { label: p.label, at: c.step, sendBackPath: (pathR.body?.SendBackPath ?? []).map((x) => x.Name), pathStatus: pathR.status };
      if (back) { const r = await kf.call("POST", `/process/2/{acc}/${P}/${id}/${c.aiid}/sendback${Q}`, { Note: "[TEST] sent back by the P6 probe", _id: back._id }, { retries: 0 }); rec.sendback = out(r); await sleep(1500); s = await read(P, id, c.aiid); }
      rec.now = { status: s.status, open: ctxs(s).map((x) => x.step) };
      ev.log(p.label, rec); path.push(rec);
      continue;
    }
    const r = await step(id, s, p.label, p);
    s = r.s; path.push(r.rec);
    if (!r.ok) break;
  }
  summary[key] = { id, path, final: { status: s.status, open: ctxs(s).map((x) => x.step) } };
}

await run(`p6a${suffix}`, [
  { label: "submit Request" },
  { label: "submit Execution" },
  { label: "Finance review: proof + master data, Rework_Code 1", write: { Finance_Decision: ["Insufficient proof", "Master data correction"], Rework_Code: 1 }, expect: "Proof rework + Master data fix" },
  { label: "submit first arm", expect: "the other arm stays open" },
  { label: "submit second arm (join → goto)", expect: "Finance review again (goto)" },
  { label: "Finance review: send to posting, Rework_Code 0", write: { Finance_Decision: ["Send to posting"], Rework_Code: 0 }, expect: "Posting approval (arms and goto skipped)" },
  { label: "native send-back Posting approval → Finance review", sendBackTo: "Finance review" },
  { label: "submit Finance review after the send-back", expect: "Posting approval" },
  { label: "submit Posting approval", expect: "Completed" },
]);
if (fix) await run("p6b", [
  { label: "submit Request" },
  { label: "submit Execution" },
  { label: "Finance review: proof only, Rework_Code 0", write: { Finance_Decision: ["Insufficient proof"], Rework_Code: 0 }, expect: "Proof rework only" },
  { label: "submit Proof rework", expect: "Posting approval (no goto)" },
  { label: "submit Posting approval", expect: "Completed" },
]);
ev.save(summary);
console.log(JSON.stringify(summary, null, 1).slice(0, 6000));
