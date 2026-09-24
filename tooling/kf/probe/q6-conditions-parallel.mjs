// Q6 — Step conditions + a Parallel block on "ZZ Probe Promotion". Workflow (ir.mjs):
//   Submit → Finance Review GT [Amount > 50000] → Finance Review EQ [Over_Threshold = 1, a ">=" built from ABS/=]
//          → Parallel Review { Trade Review | Category Review } → Final Approval → Closed
// Three items discriminate the operators with only a StartEvent submit:
//   HIGH 80000 → GT if ">" works (EQ if ">" evaluates null/false) · EDGE 50000 → EQ · LOW 1000 → both skipped → parallel
// HIGH is then driven through every later step as the API user (a member of the step role) to prove the join.
// Re-runnable: item ids live in state/probe-state.json; each run continues from the item's current step.
import { kf, Q, recorder, flowId, procState, brief, err, sleep, getState, setState, TEST } from "./lib.mjs";
import { NAMES } from "./ir.mjs";

const ev = recorder("q6-conditions-parallel");
const P = flowId(NAMES.promo);
const cases = [
  { key: "high", Amount: 80000, expectAfterStart: "Finance Review GT", drive: true },
  { key: "edge", Amount: 50000, expectAfterStart: "Finance Review EQ" },
  { key: "low", Amount: 1000, expectAfterStart: "Parallel (Trade Review + Category Review)" },
];
const snap = (s) => ({ status: s.status, step: s.step, contexts: s.contexts?.map((c) => `${c.step}[${c.node}]→${c.assigned.join("/")}`), Over_Threshold: s.item?.Over_Threshold });
const summary = {};

async function submit(id, aiid, label) {
  const r = await kf.call("POST", `/process/2/{acc}/${P}/${id}/${aiid}/submit${Q}`, {}, { retries: 0 });
  ev.log(`submit ${label}`, r.status < 300 ? { status: r.status, body: r.body } : err(r));
  await sleep(2000);
  return r.status < 300;
}

for (const c of cases) {
  const st = getState();
  let id = st[`q6_${c.key}`], aiid = st[`q6_${c.key}_aiid`];
  if (!id) {
    const cr = await kf.call("POST", `/process/2/{acc}/${P}${Q}`, { Promo_Title: `${TEST} Q6 ${c.key} ${c.Amount}`, Amount: c.Amount }, { retries: 0 });
    ev.log(`create ${c.key}`, cr.status < 300 ? { status: cr.status, _id: cr.body?._id, aiid: cr.body?._activity_instance_id } : err(cr));
    if (cr.status >= 300) continue;
    id = cr.body._id; aiid = cr.body._activity_instance_id;
    setState({ [`q6_${c.key}`]: id, [`q6_${c.key}_aiid`]: aiid });
  }
  let s = await procState(P, id, aiid);
  ev.log(`${c.key} current`, snap(s));
  if (s.status === "Draft") {
    await submit(id, s.aiid, `${c.key} @ Submit (StartEvent)`);
    s = await procState(P, id, s.aiid);
    ev.log(`${c.key} after StartEvent submit (expected: ${c.expectAfterStart})`, snap(s));
  }
  summary[c.key] = { id, amount: c.Amount, overThreshold: s.item?.Over_Threshold, expected: c.expectAfterStart, landed: s.contexts?.map((x) => x.step), status: s.status };

  // drive HIGH through every step: GT → EQ → parallel (both arms) → Final Approval → Closed
  if (c.drive && s.status !== "Draft") {
    const path = [];
    for (let hop = 0; hop < 8 && s.status !== "Completed" && s.contexts?.length; hop++) {
      const ctx = s.contexts[0];
      if (!ctx?.aiid) break;
      const ok = await submit(id, ctx.aiid, `${c.key} @ ${ctx.step}`);
      s = await procState(P, id, s.aiid);
      path.push({ submitted: ctx.step, ok, now: s.contexts?.map((x) => x.step), status: s.status });
      ev.log(`${c.key} after submitting ${ctx.step}`, snap(s));
      if (!ok) break;
    }
    summary[c.key].drive = path;
    summary[c.key].final = { status: s.status, step: s.step };
  }
}
ev.save(summary);
console.log(JSON.stringify(summary, null, 1));
