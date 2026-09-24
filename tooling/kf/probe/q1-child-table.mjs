// Q1 — Child table (promotion lines) embedded on a Process: can rows be written over REST at create and/or
// via the assignee update route POST /process/2/{acc}/{proc}/{item}/{aiid}? Read the rows back, check the
// row formula (Line Amount = Qty * Unit Price) and the embedded aggregate (Lines Total = SUM(Line Amount)).
// Shapes tried (each only if the previous one did not land):
//   1. create body  { ZZ_Probe_Promo_Lines_A00: [rows] }
//   2. update route { ZZ_Probe_Promo_Lines_A00: [rows] }            (master §3.6: 500'd on another tenant)
//   3. update route rows with _is_created:true                      (the dataform batch row convention)
// Re-runnable (item ids in state/probe-state.json). usage: node tooling/kf/probe/q1-child-table.mjs
import { kf, Q, recorder, flowId, procState, err, sleep, getState, setState, TEST } from "./lib.mjs";
import { NAMES } from "./ir.mjs";

const ev = recorder("q1-child-table");
const P = flowId(NAMES.promo);
const T = flowId(NAMES.lines); // child model id = the table key
const rowsA = [{ SKU: "SKU-A1", Qty: 2, Unit_Price: 10 }, { SKU: "SKU-A2", Qty: 3, Unit_Price: 5 }]; // 20 + 15 = 35
const rowsB = [{ SKU: "SKU-B1", Qty: 4, Unit_Price: 25 }, { SKU: "SKU-B2", Qty: 1, Unit_Price: 7 }]; // 100 + 7 = 107
const summary = {};
const view = (s) => ({ status: s.status, step: s.step, rows: (s.item?.[T] ?? null) && s.item[T].map((r) => ({ _id: r._id, SKU: r.SKU, Qty: r.Qty, Unit_Price: r.Unit_Price, Line_Amount: r.Line_Amount })), Lines_Total: s.item?.Lines_Total });

// ---- 1. rows in the CREATE body ----
let st = getState();
if (!st.q1_create) {
  const c = await kf.call("POST", `/process/2/{acc}/${P}${Q}`, { Promo_Title: `${TEST} Q1 rows at create`, Amount: 1000, [T]: rowsA }, { retries: 0 });
  ev.log("1. create with table rows", c.status < 300 ? { status: c.status, body: c.body } : err(c));
  if (c.status < 300 && c.body?._id) setState({ q1_create: c.body._id, q1_create_aiid: c.body._activity_instance_id });
  else summary.createWithRows = err(c);
}
st = getState();
if (st.q1_create) {
  const s = await procState(P, st.q1_create, st.q1_create_aiid);
  ev.log("1. read-back (create item)", view(s));
  summary.createWithRows = { item: st.q1_create, landedRows: s.item?.[T]?.length ?? 0, Lines_Total: s.item?.Lines_Total };
}

// ---- 2/3. header-only create, then rows via the assignee update route ----
if (!st.q1_update) {
  const c = await kf.call("POST", `/process/2/{acc}/${P}${Q}`, { Promo_Title: `${TEST} Q1 rows via update route`, Amount: 1000 }, { retries: 0 });
  ev.log("2. create header only", c.status < 300 ? { status: c.status, _id: c.body?._id } : err(c));
  if (c.status < 300) setState({ q1_update: c.body._id, q1_update_aiid: c.body._activity_instance_id });
}
st = getState();
let s = await procState(P, st.q1_update, st.q1_update_aiid);
if (!(s.item?.[T]?.length)) {
  const u = await kf.call("POST", `/process/2/{acc}/${P}/${st.q1_update}/${s.aiid}${Q}`, { [T]: rowsB }, { retries: 0 });
  ev.log("2. update route, plain rows", u.status < 300 ? { status: u.status, echoRows: u.body?.[T]?.length, echoTotal: u.body?.Lines_Total } : err(u));
  await sleep(1500);
  s = await procState(P, st.q1_update, s.aiid);
  ev.log("2. read-back", view(s));
  if (!(s.item?.[T]?.length)) {
    const u3 = await kf.call("POST", `/process/2/{acc}/${P}/${st.q1_update}/${s.aiid}${Q}`, { [T]: rowsB.map((r) => ({ ...r, _is_created: true })) }, { retries: 0 });
    ev.log("3. update route, rows with _is_created", u3.status < 300 ? { status: u3.status, echoRows: u3.body?.[T]?.length } : err(u3));
    await sleep(1500);
    s = await procState(P, st.q1_update, s.aiid);
    ev.log("3. read-back", view(s));
  }
}
summary.updateRoute = { item: st.q1_update, landedRows: s.item?.[T]?.length ?? 0, rows: view(s).rows, Lines_Total: s.item?.Lines_Total };

// ---- control: is the update route broken, or only table payloads? scalar-only update on the same item ----
if (!(s.item?.[T]?.length) && s.status === "Draft") {
  const want = 1234;
  const u = await kf.call("POST", `/process/2/{acc}/${P}/${st.q1_update}/${s.aiid}${Q}`, { Amount: want }, { retries: 0 });
  await sleep(1200);
  const sc = await procState(P, st.q1_update, s.aiid);
  ev.log("control: update route, scalar only (Amount)", { ...(u.status < 300 ? { status: u.status } : err(u)), readBackAmount: sc.item?.Amount, landed: sc.item?.Amount === want });
  summary.scalarControl = { status: u.status, landed: sc.item?.Amount === want };
}

// ---- row edit + append on the same route (existing rows carry _id) ----
if (s.item?.[T]?.length === 2 && s.status === "Draft") {
  const edited = s.item[T].map((r) => ({ _id: r._id, SKU: r.SKU, Qty: r.SKU === "SKU-B2" ? 2 : r.Qty, Unit_Price: r.Unit_Price }));
  const u = await kf.call("POST", `/process/2/{acc}/${P}/${st.q1_update}/${s.aiid}${Q}`, { [T]: [...edited, { SKU: "SKU-B3", Qty: 1, Unit_Price: 3 }] }, { retries: 0 });
  ev.log("4. edit SKU-B2 qty 1→2 + append SKU-B3", u.status < 300 ? { status: u.status } : err(u));
  await sleep(1500);
  s = await procState(P, st.q1_update, s.aiid);
  ev.log("4. read-back (want 3 rows, total 100+14+3=117)", view(s));
  summary.editAppend = { rows: s.item?.[T]?.length, Lines_Total: s.item?.Lines_Total };
}

// ---- submit the update-route item at StartEvent: do the rows survive the hop? ----
if (s.status === "Draft" && s.item?.[T]?.length) {
  const sub = await kf.call("POST", `/process/2/{acc}/${P}/${st.q1_update}/${s.aiid}/submit${Q}`, {}, { retries: 0 });
  ev.log("5. submit (StartEvent)", sub.status < 300 ? { status: sub.status } : err(sub));
  await sleep(2000);
  s = await procState(P, st.q1_update, s.aiid);
  ev.log("5. read-back after submit", view(s));
}
summary.afterSubmit = { status: s.status, step: s.step, rows: s.item?.[T]?.length, Lines_Total: s.item?.Lines_Total };

// ---- update route at a LATER step (table is ReadOnly there by default) ----
if (s.status === "InProgress" && s.contexts?.[0]?.aiid) {
  const u = await kf.call("POST", `/process/2/{acc}/${P}/${st.q1_update}/${s.contexts[0].aiid}${Q}`, { [T]: [...s.item[T].map((r) => ({ _id: r._id })), { SKU: "SKU-LATE", Qty: 1, Unit_Price: 1 }] }, { retries: 0 });
  ev.log(`6. update route at later step ${s.step} (table ReadOnly by default)`, u.status < 300 ? { status: u.status } : err(u));
  const s6 = await procState(P, st.q1_update, s.aiid);
  summary.laterStep = { step: s.step, status: u.status, rows: s6.item?.[T]?.length };
}
ev.save(summary);
console.log(JSON.stringify(summary, null, 1));
