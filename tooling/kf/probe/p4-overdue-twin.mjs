// P4 — overdue twin (design-v2 §7). Flow "ZZ Rebase Overdue Twin":
//   Request → Approval level 1 [Field L1_Approver; step SLA = SLA_Days * 60 * 24 minutes] →
//   Approval level 1 overdue [Field L1_Approver + Field L1_Escalation; when SLA_Breached_L1 = "Yes"] →
//   Approval level 2 [ZZ Probe Role] → Done
// (a) SLA from a value: the open context's ExpectedAt must sit SLA_Days after _context_assigned_at (c: 0.002, d: 1);
// (b) native breach: item c has SLA_Days 0.002 (≈ 3 min); `--breach` re-reads it after the deadline and lists every
//     SLA / deadline / breach key the item and its activity instance carry;
// (c) an assignee submit with SLA_Breached_L1 = "Yes" routes into the twin; with "No" it skips the twin;
// (d) a native integration on SlaBreached is NOT created here (no connections or integrations from scripts).
// usage: node tooling/kf/probe/p4-overdue-twin.mjs [--breach]
import { recorder } from "./lib.mjs";
import { R } from "./rebase-ir.mjs";
import { kf, Q, rid, items, saveItem, ME, out, create, update, submit, read, sleep } from "./rebase-lib.mjs";

const breachOnly = process.argv.includes("--breach");
const ev = recorder(breachOnly ? "rebase-p4-breach" : "rebase-p4-overdue-twin");
const P = rid(R.twin);
const ctxs = (s) => (Array.isArray(s.item?._current_context) ? s.item._current_context : []).map((c) => ({ step: c._context_current_step, aiid: c._context_activity_instance_id, assigned: (c._context_assigned_to ?? []).map((a) => `${a.Name ?? a._id}(${a.Kind ?? "?"})`) }));
/** every key that smells of SLA / deadline / breach / due, from the item and from the raw activity-instance read */
async function slaKeys(id, aiid) {
  const pick = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => /sla|deadline|breach|due|overdue|escalat|expected|assigned_at/i.test(k)));
  const full = (await kf.call("GET", `/process/2/{acc}/${P}/${id}/${aiid}${Q}&_response_type=full`)).body;
  const ctx = (Array.isArray(full?._current_context) ? full._current_context : []).map((c) => pick(c));
  const admin = (await kf.call("GET", `/process/2/{acc}/admin/${P}/${id}${Q}`)).body;
  return { item: pick(full), contexts: ctx, admin: pick(admin), started: full?._current_context?.[0]?._context_started_at ?? full?._modified_at };
}
const summary = {};

if (breachOnly) {
  const c = items().p4c;
  if (!c) { console.error("run without --breach first"); process.exit(2); }
  const s = await read(P, c.id, c.aiid);
  const open = ctxs(s)[0];
  summary.p4c = { id: c.id, now: new Date().toISOString(), status: s.status, open: ctxs(s), sla: open ? await slaKeys(c.id, open.aiid) : null, SLA_Breached_L1: s.item?.SLA_Breached_L1 };
  ev.log("p4c after the deadline", summary.p4c);
  ev.save(summary);
  console.log(JSON.stringify(summary, null, 1));
  process.exit(0);
}

const cases = [
  { key: "p4a", days: 1, flagAtL1: "No", expect: "Approval level 2 (twin skipped)" },
  { key: "p4b", days: 2, flagAtL1: "Yes", expect: "Approval level 1 overdue, then Approval level 2" },
  { key: "p4c", days: 0.002, flagAtL1: null, expect: "stays at Approval level 1 for the --breach read" },
  { key: "p4d", days: 1, flagAtL1: null, expect: "stays at Approval level 1: ExpectedAt one day after assignment" },
];
for (const c of cases) {
  let { id, aiid } = items()[c.key] || {};
  if (!id) {
    const cr = await create(P, { Title: `[TEST] P4 ${c.key}: SLA_Days ${c.days}`, SLA_Days: c.days, L1_Approver: { _id: ME._id }, L1_Escalation: { _id: ME._id }, SLA_Breached_L1: "No" });
    ev.log(`${c.key} create`, { ...out(cr.r), id: cr.id });
    if (!cr.id) continue;
    ({ id, aiid } = cr); saveItem(c.key, { id, aiid, flow: P });
  }
  let s = await read(P, id, aiid);
  if (s.status === "Draft") {
    const sub = await submit(P, id, s.aiid);
    ev.log(`${c.key} submit Request`, out(sub));
    await sleep(1500);
    s = await read(P, id, s.aiid);
  }
  const rec = { id, days: c.days, expect: c.expect, atL1: ctxs(s) };
  const l1 = ctxs(s).find((x) => x.step === "Approval level 1");
  if (l1) rec.sla = await slaKeys(id, l1.aiid);
  ev.log(`${c.key} at ${ctxs(s).map((x) => x.step).join(" + ")}`, rec);
  if (l1 && c.flagAtL1) {
    if (c.flagAtL1 === "Yes") { const u = await update(P, id, l1.aiid, { SLA_Breached_L1: "Yes" }); rec.flagWrite = out(u); ev.log(`${c.key} assignee writes SLA_Breached_L1 = Yes`, out(u)); }
    const path = [];
    for (let hop = 0; hop < 4 && !["Completed", "Rejected"].includes(s.status); hop++) {
      const open = ctxs(s)[0];
      if (!open?.aiid) break;
      const sub = await submit(P, id, open.aiid);
      await sleep(1500);
      s = await read(P, id, open.aiid);
      const h = { submitted: open.step, submit: out(sub), now: { status: s.status, open: ctxs(s) } };
      path.push(h); ev.log(`${c.key} submit ${open.step}`, h);
      if (sub.status >= 300) break;
    }
    rec.path = path;
  }
  summary[c.key] = rec;
}
ev.save(summary);
console.log(JSON.stringify(summary, null, 1).slice(0, 6000));
