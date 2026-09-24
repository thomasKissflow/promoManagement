// Q7 — Board (Case) re-confirm: shell (Prefix, ItemType) → form graft (APPEND, so the default Summary survives —
// applyIR's PASS 2 REPLACES Model::Field and drops it, which is why CAFM boards had no Summary) → caseflow
// statuses → Kanban caseview → case members → create a card with Summary → move it across statuses → read back.
// Uses the engine's buildBoard for the blobs (same as engine/board-live.mjs applyBoardLive) with a controlled
// member grant (only the probe role). Re-runnable: every step checks what already exists.
// usage: node tooling/kf/probe/q7-board.mjs
import { join } from "node:path";
import { kf, Q, HERE, recorder, brief, err, sleep, rows, getState, setState, TEST } from "./lib.mjs";
import { NAMES, ROLE } from "./ir.mjs";

const { buildBoard } = await import(join(HERE, "..", "..", "..", "engine", "builders.mjs"));
const ev = recorder("q7-board");
const summary = {};
const spec = {
  name: NAMES.board, prefix: "ZPB", itemType: "Card",
  fields: [{ name: "Promo Ref", type: "Text" }, { name: "Exception Amount", type: "Number" }],
  statuses: [{ name: "Open", category: "NotStarted" }, { name: "Investigating", category: "InProgress" }, { name: "Resolved", category: "Closed" }],
};

// 1. shell
let caseId = getState().q7_board;
if (!caseId) {
  const cr = await kf.call("POST", `/flow/2/{acc}/case/${Q}`, { Name: spec.name, Description: "Disposable Phase 3 probe: board shell, statuses, Kanban, members, card moves.", Prefix: spec.prefix, ItemType: spec.itemType }, { retries: 0 });
  ev.log("1. case shell", cr.status < 300 ? { status: cr.status, _id: cr.body?._id } : err(cr));
  if (cr.status >= 300) { ev.save({ error: "shell" }); process.exit(1); }
  caseId = cr.body._id; setState({ q7_board: caseId });
}
const meta = (await kf.call("GET", `/flow/2/{acc}/case/${caseId}${Q}`)).body;
const cfId = meta?._default_workflow_id;
ev.log("case meta", { caseId, Prefix: meta?.Prefix, ItemType: meta?.ItemType, Status: meta?.Status, caseflow: cfId });

// 2. form graft (append) + publish — only if our fields are not there yet
const board = buildBoard({ ...spec, id: caseId, flowType: "Case" }, kf.app, {}, {});
const md = (await kf.call("GET", `/metadata/2/{acc}/case/${caseId}/draft`)).body;
const sm = md[md.Root];
const defaultFields = (sm["Model::Field"] || []).map((f) => `${f}:${md[f]?.Type}`);
if (!(sm["Model::Field"] || []).includes("Promo_Ref")) {
  const myM = board.blob[board.blob.Root];
  for (const [k, v] of Object.entries(board.blob)) { if (k === "Root" || v?.Kind === "Model") continue; md[k] = v; }
  sm["Model::Field"] = [...sm["Model::Field"], ...myM["Model::Field"]];
  sm["Model::Row"] = [...sm["Model::Row"], ...myM["Model::Row"]];
  sm["Model::Appearance"] = myM["Model::Appearance"];
  const put = await kf.call("PUT", `/metadata/2/{acc}/case/${caseId}/draft`, md, { retries: 0 });
  const pub = put.status < 300 ? await kf.call("POST", `/metadata/2/{acc}/case/${caseId}/publish`, {}, { retries: 0 }) : { status: null };
  ev.log("2. form graft", { defaultFieldsBefore: defaultFields, put: put.status < 300 ? put.status : err(put), publish: pub.status < 300 ? pub.status : err(pub) });
}

// 3. caseflow statuses — only if ours are not there yet
const cfd = (await kf.call("GET", `/metadata/2/{acc}/case/${caseId}/caseflow/${cfId}/draft`)).body;
const scf = cfd[cfd.Root];
const liveNames = (scf["CaseFlow::Status"] || []).map((id) => cfd[id]?.Name);
if (!liveNames.includes("Investigating")) {
  const myCfe = board.caseflow.blob[board.caseflow.blob.Root];
  for (const id of [...(scf["CaseFlow::Status"] || []), ...(scf["CaseFlow::State"] || [])]) delete cfd[id];
  for (const id of [...myCfe["CaseFlow::Status"], ...myCfe["CaseFlow::State"]]) cfd[id] = board.caseflow.blob[id];
  scf["CaseFlow::Status"] = myCfe["CaseFlow::Status"]; scf["CaseFlow::State"] = myCfe["CaseFlow::State"];
  const put = await kf.call("PUT", `/metadata/2/{acc}/case/${caseId}/caseflow/${cfId}/draft`, cfd, { retries: 0 });
  const pub = put.status < 300 ? await kf.call("POST", `/metadata/2/{acc}/case/${caseId}/caseflow/${cfId}/publish`, {}, { retries: 0 }) : { status: null };
  ev.log("3. caseflow statuses", { before: liveNames, put: put.status < 300 ? put.status : err(put), publish: pub.status < 300 ? pub.status : err(pub) });
}

// 4. Kanban caseview (create once)
const views = await kf.call("GET", `/flow/2/{acc}/case/${caseId}/caseview/${Q}`);
const vlist = views.body?.Views ?? rows(views.body);
if (!vlist.some((v) => v.ViewType === "Kanban" && !/_all$|assigned/i.test(v._id))) {
  const cv = await kf.call("POST", `/flow/2/{acc}/case/${caseId}/caseview/${Q}`, { Name: "ZZ Probe Kanban", ViewType: "Kanban" }, { retries: 0 });
  ev.log("4. Kanban caseview", cv.status < 300 ? { status: cv.status, _id: cv.body?._id } : err(cv));
}
const v2b = (await kf.call("GET", `/flow/2/{acc}/case/${caseId}/caseview/${Q}`)).body;
const views2 = v2b?.Views ?? rows(v2b);
ev.log("4. caseviews read-back", { views: views2.map((v) => `${v._id}:${v.ViewType}:${v.Name}`) });

// 5. case members: the probe role (Member, Permission [] — Delete is rejected on cases)
const roleId = rows((await kf.call("GET", `/app_role/2/{acc}/list${Q}&page_size=200&page_number=1`)).body).find((r) => r.Name === ROLE)?._id;
let g;
for (let i = 0; i < 5; i++) { g = await kf.call("POST", `/flow/2/{acc}/case/${caseId}/member/batch${Q}`, [{ _id: roleId, Name: ROLE, _application_id: kf.app, Role: "Member", Permission: [], Kind: "AppRole" }], { retries: 0 }); if (g.status !== 423) break; await sleep(1500); }
const mem = rows((await kf.call("GET", `/flow/2/{acc}/case/${caseId}/member${Q}&page_size=200&page_number=1`)).body);
ev.log("5. case members", { grant: g.status < 300 ? g.status : err(g), readBack: mem.map((m) => `${m.Name}:${m.Role}:${JSON.stringify(m.Permission ?? [])}`) });
summary.members = mem.map((m) => `${m.Name}:${m.Role}`);

// 6. statuses (ids) + a card with Summary. NB: …/field/_lifecycle_status/values returns the FLOW lifecycle
// (["Live","Archived"]), not board statuses — the status ids live in the caseflow draft (CAFM memory)
const sv = await kf.call("GET", `/case/2/{acc}/${caseId}/field/_lifecycle_status/values${Q}`);
const cfNow = (await kf.call("GET", `/metadata/2/{acc}/case/${caseId}/caseflow/${cfId}/draft`)).body;
const statuses = (cfNow[cfNow.Root]["CaseFlow::Status"] || []).map((id) => ({ id, name: cfNow[id]?.Name, category: cfNow[id]?.Category }));
ev.log("6. statuses", { lifecycleValuesEndpoint: sv.body, fromCaseflowDraft: statuses });
const list = async () => rows((await kf.call("GET", `/case/2/{acc}/${caseId}/list${Q}&page_size=200&page_number=1`)).body);
let card = (await list()).find((x) => x.Summary === `${TEST} Q7 card`);
if (!card) {
  const c = await kf.call("POST", `/case/2/{acc}/${caseId}${Q}`, { Summary: `${TEST} Q7 card`, Promo_Ref: "PROMO-PROBE-1", Exception_Amount: 1250 }, { retries: 0 });
  ev.log("6. create card", c.status < 300 ? { status: c.status, _id: c.body?._id, status_name: c.body?._status_name } : err(c));
  await sleep(1500);
  card = (await list()).find((x) => x.Summary === `${TEST} Q7 card`);
}
ev.log("6. card read-back (list)", { _id: card?._id, Summary: card?.Summary, Promo_Ref: card?.Promo_Ref, Exception_Amount: card?.Exception_Amount, status: card?._status_name, status_id: card?._status_id });
summary.card = { id: card?._id, summary: card?.Summary, promoRef: card?.Promo_Ref, status: card?._status_name };

// 7. move Open → Investigating → Resolved (POST …/{item}/{CURRENT statusId}/move {_status_id}), read back each hop
const byName = Object.fromEntries(statuses.map((s) => [s.name, s.id]));
const path = [];
for (const to of ["Investigating", "Resolved"]) {
  const cur = (await list()).find((x) => x._id === card._id);
  if (cur?._status_name === to) { path.push(`${to} (already)`); continue; }
  const tr = await kf.call("GET", `/case/2/{acc}/${caseId}/view/${caseId}_all/${card._id}/transition${Q}`);
  const mv = await kf.call("POST", `/case/2/{acc}/${caseId}/${card._id}/${cur._status_id}/move${Q}`, { _status_id: byName[to] }, { retries: 0 });
  await sleep(1200);
  const one = (await kf.call("GET", `/case/2/{acc}/${caseId}/${card._id}${Q}`)).body;
  const hop = { to, move: mv.status < 300 ? mv.status : err(mv), transitionEndpoint: tr.status < 300 ? rows(tr.body).map((t) => `${t._from?._status_name ?? "?"}→${t._to?._status_name ?? "…"}`) : err(tr), readBack: one?._status_name ?? one?._status?.Name ?? one?._lifecycle_status };
  ev.log(`7. move → ${to}`, hop);
  path.push(hop);
}
summary.moves = path;
const final = (await kf.call("GET", `/case/2/{acc}/${caseId}/${card._id}${Q}`)).body;
summary.final = { status: final?._status_name, Summary: final?.Summary, Promo_Ref: final?.Promo_Ref };
ev.log("final item read", summary.final);
ev.save(summary);
console.log(JSON.stringify(summary, null, 1));
