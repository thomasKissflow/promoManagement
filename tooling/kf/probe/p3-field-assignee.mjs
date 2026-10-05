// P3 — field-based assignees (design-v2 §7). Flow "ZZ Rebase Field Assignee" (rebase-ir.mjs + workflow-ext.mjs):
//   Request → Field user step [L1_Approver] → Field multi step [L2_Approvers] → Field plus role step
//   [ZZ Rebase Empty Role + L1_Approver] → Initiator step [_created_by] → Conditional field step [L3_Approver,
//   when L3_Required = "Yes"] → Blank field step [L3_Approver] → Done
// "ZZ Rebase Empty Role" has no members, so a task assigned to the API user on these steps came from a field.
// Items: a) L1, L2 set, L3 blank, L3_Required "No"; b) all set, L3_Required "Yes"; c) nothing set (blank first step).
// Each item is walked by submitting its open step until it completes or a submit is refused. Re-runnable: item ids
// are kept in state-rebase/items.json and a walk resumes from the item's current step.
// Weakness: one user only (the API user, admin, member of every role). Two people in one MultiUser field (do both
// see it, does one completion close the other) needs the second user: pending with P1/P5.
import { recorder } from "./lib.mjs";
import { R } from "./rebase-ir.mjs";
import { rid, items, saveItem, ME, out, create, submit, read, sleep } from "./rebase-lib.mjs";

const ev = recorder("rebase-p3-field-assignee");
const P = rid(R.route);
const who = (u) => ({ _id: u._id });
const cases = [
  { key: "p3a", body: { Title: "[TEST] P3 a: L1+L2 set, L3 blank, L3_Required No", L1_Approver: who(ME), L2_Approvers: [who(ME)], L3_Required: "No" } },
  { key: "p3b", body: { Title: "[TEST] P3 b: all set, L3_Required Yes", L1_Approver: who(ME), L2_Approvers: [who(ME)], L3_Approver: who(ME), L3_Required: "Yes" } },
  { key: "p3c", body: { Title: "[TEST] P3 c: no approver fields set" } },
];
const ctxs = (s) => (Array.isArray(s.item?._current_context) ? s.item._current_context : []).map((c) => ({ step: c._context_current_step ?? c._context_activity_id, aiid: c._context_activity_instance_id, assigned: (c._context_assigned_to ?? []).map((a) => `${a.Name ?? a._id}${a.Kind ? `(${a.Kind})` : ""}`) }));
const summary = {};

for (const c of cases) {
  let { id, aiid } = items()[c.key] || {};
  if (!id) {
    const cr = await create(P, c.body);
    ev.log(`${c.key} create`, { ...out(cr.r), id: cr.id, sent: Object.keys(c.body) });
    if (!cr.id) { summary[c.key] = { create: out(cr.r) }; continue; }
    ({ id, aiid } = cr); saveItem(c.key, { id, aiid, flow: P });
  }
  let s = await read(P, id, aiid);
  const echo = { L1_Approver: s.item?.L1_Approver, L2_Approvers: s.item?.L2_Approvers, L3_Approver: s.item?.L3_Approver, L3_Required: s.item?.L3_Required };
  ev.log(`${c.key} stored values`, echo);
  const path = [];
  for (let hop = 0; hop < 9 && s.status !== "Completed" && s.status !== "Rejected"; hop++) {
    const open = s.status === "Draft" ? [{ step: "Request (StartEvent)", aiid: s.aiid }] : ctxs(s);
    if (!open.length || !open[0].aiid) { path.push({ note: "no open step", status: s.status }); break; }
    const sub = await submit(P, id, open[0].aiid);
    await sleep(1500);
    const after = await read(P, id, open[0].aiid);
    const hopRec = { submitted: open[0].step, submit: out(sub), now: { status: after.status, open: ctxs(after) } };
    path.push(hopRec);
    ev.log(`${c.key} submit ${open[0].step}`, hopRec);
    s = after;
    if (sub.status >= 300) break;
  }
  summary[c.key] = { id, stored: echo, path, final: { status: s.status, open: ctxs(s) } };
}
ev.save(summary);
console.log(JSON.stringify(summary, null, 1).slice(0, 6000));
