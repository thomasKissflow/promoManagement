// P3 follow-up — a step whose Field assignee is blank is NOT skipped: the submit into it is refused with
// 400 050501 "There is no assignee for the next step" (p3-field-assignee.mjs). Can a condition on the user field
// itself skip it? The "Blank field step" gets the condition `NOT(ISBLANK(L3_Approver))` (workflow-ext setCondition),
// then: d) L3 set, L3_Required "No" → the conditional step skips, the blank-field step runs; e) L3 blank → both skip;
// and the in-flight p3a (stuck before the blank step) is re-submitted to see whether a running item follows the
// newly published version. Re-runnable (state-rebase/items.json).  usage: node tooling/kf/probe/p3b-blank-condition.mjs [--no-patch]
import { join } from "node:path";
import { recorder } from "./lib.mjs";
import { R } from "./rebase-ir.mjs";
import { patchProcess } from "../workflow-ext.mjs";
import { STATE_DIR, rid, items, saveItem, ME, out, create, submit, read, sleep } from "./rebase-lib.mjs";

const ev = recorder("rebase-p3b-blank-condition");
const P = rid(R.route);
const COND = process.env.P3_COND || "NOT(ISBLANK(L3_Approver))";
if (!process.argv.includes("--no-patch")) ev.log("patch Blank field step condition", await patchProcess(P, { conditions: { "Blank field step": COND } }, { publish: true, backupDir: join(STATE_DIR, "backups") }));
const ctxs = (s) => (Array.isArray(s.item?._current_context) ? s.item._current_context : []).map((c) => ({ step: c._context_current_step, aiid: c._context_activity_instance_id, assigned: (c._context_assigned_to ?? []).map((a) => `${a.Name ?? a._id}(${a.Kind ?? "?"})`) }));
const suffix = process.env.P3_SUFFIX || "";
const cases = [
  { key: `p3d${suffix}`, body: { Title: `[TEST] P3 d${suffix}: L3 set, L3_Required No (${COND})`, L1_Approver: { _id: ME._id }, L2_Approvers: [{ _id: ME._id }], L3_Approver: { _id: ME._id }, L3_Required: "No" } },
  { key: `p3e${suffix}`, body: { Title: `[TEST] P3 e${suffix}: L3 blank, L3_Required No (${COND})`, L1_Approver: { _id: ME._id }, L2_Approvers: [{ _id: ME._id }], L3_Required: "No" } },
  { key: "p3a" },
];
const summary = { condition: COND };
for (const c of cases) {
  let { id, aiid } = items()[c.key] || {};
  if (!id && c.body) {
    const cr = await create(P, c.body);
    ev.log(`${c.key} create`, { ...out(cr.r), id: cr.id });
    if (!cr.id) continue;
    ({ id, aiid } = cr); saveItem(c.key, { id, aiid, flow: P });
  }
  let s = await read(P, id, aiid);
  const path = [];
  for (let hop = 0; hop < 9 && !["Completed", "Rejected"].includes(s.status); hop++) {
    const open = s.status === "Draft" ? [{ step: "Request (StartEvent)", aiid: s.aiid }] : ctxs(s);
    if (!open[0]?.aiid) break;
    const sub = await submit(P, id, open[0].aiid);
    await sleep(1500);
    s = await read(P, id, open[0].aiid);
    const h = { submitted: open[0].step, submit: out(sub), now: { status: s.status, open: ctxs(s) } };
    path.push(h); ev.log(`${c.key} submit ${open[0].step}`, h);
    if (sub.status >= 300) break;
  }
  summary[c.key] = { id, path, final: { status: s.status, open: ctxs(s) } };
}
ev.save(summary);
console.log(JSON.stringify(summary, null, 1).slice(0, 5000));
