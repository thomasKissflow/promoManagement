// Q11 — Can a process item be REJECTED over REST (seeding open issue 2; PRM-2026-0168 is a funds-step reject)?
// A [TEST] item on "ZZ Probe Promotion" (the probe sandbox, so no [TEST] row lands in a PG flow) is created with
// Amount 80000, submitted at the StartEvent so it sits at the later UserTask "Finance Review GT" (as the API user,
// a member of the step role), then rejected there. A few candidate routes are tried in order and the first 2xx wins;
// a 404/400 did not commit. The item is read back after each attempt. Nothing is deleted: the rejected [TEST] item stays.
// Re-runnable: the item id lives in state/probe-state.json.  usage: node tooling/kf/probe/q11-reject.mjs
import { kf, Q, recorder, flowId, procState, err, sleep, getState, setState, TEST } from "./lib.mjs";
import { NAMES } from "./ir.mjs";

const ev = recorder("q11-reject");
const P = flowId(NAMES.promo);
const pause = () => sleep(3000); // the tenant sits behind Cloudflare: space every call
const snap = (s) => ({ view: s.view, status: s.status, step: s.step, contexts: s.contexts?.map((c) => `${c.step}[${c.node}] ${c.aiid}`) });
const summary = {};

let { q11_item: id, q11_aiid: aiid } = getState();
if (!id) {
  const cr = await kf.call("POST", `/process/2/{acc}/${P}${Q}`, { Promo_Title: `${TEST} Q11 reject probe`, Amount: 80000 }, { retries: 0 });
  ev.log("create", cr.status < 300 ? { status: cr.status, _id: cr.body?._id, aiid: cr.body?._activity_instance_id } : err(cr));
  if (cr.status >= 300) { ev.save({ error: "create" }); process.exit(1); }
  id = cr.body._id; aiid = cr.body._activity_instance_id;
  setState({ q11_item: id, q11_aiid: aiid });
  await pause();
}
let s = await procState(P, id, aiid);
ev.log("current", snap(s));
if (s.status === "Draft") {
  await pause();
  const sub = await kf.call("POST", `/process/2/{acc}/${P}/${id}/${s.aiid}/submit${Q}`, {}, { retries: 0 });
  ev.log("submit StartEvent", sub.status < 300 ? { status: sub.status } : err(sub));
  await pause();
  s = await procState(P, id, s.aiid);
  ev.log("after StartEvent submit", snap(s));
}
summary.before = snap(s);

const candidates = [
  { route: "reject", body: { Comment: `${TEST} rejected by the Q11 REST reject probe` } },
  { route: "reject", body: { comment: `${TEST} rejected by the Q11 REST reject probe` } },
  { route: "reject", body: {} },
];
summary.attempts = [];
if (s.status === "InProgress" && s.contexts?.length) {
  const ctx = s.contexts[0];
  for (const c of candidates) {
    await pause();
    const r = await kf.call("POST", `/process/2/{acc}/${P}/${id}/${ctx.aiid}/${c.route}${Q}`, c.body, { retries: 0 });
    const a = { route: `POST …/{item}/{aiid}/${c.route}`, body: Object.keys(c.body), ...(r.status < 300 ? { status: r.status, response: r.body } : err(r)) };
    await pause();
    const after = await procState(P, id, ctx.aiid);
    a.after = snap(after);
    ev.log(`reject attempt ${summary.attempts.length + 1}`, a);
    summary.attempts.push(a);
    if (r.status < 300) break;
  }
} else summary.note = `not at a UserTask (status ${s.status}); nothing attempted`;
const ok = summary.attempts.find((a) => a.status < 300);
summary.result = ok ? { works: true, route: ok.route, body: ok.body, statusAfter: ok.after?.status, view: ok.after?.view } : { works: false };
summary.item = id;
ev.save(summary);
console.log(JSON.stringify(summary, null, 1));
