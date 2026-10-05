#!/usr/bin/env node
// Rebase T2.1 plan runner: proves the PG Trade Activity blueprint (tooling/kf/rebase-t21-ir.mjs → app-spec.json)
// against what is live on Promotion_Management_POC_A00, WITHOUT writing anything. Publishing is T2.5, after the
// retire procedure (design v2 §10.3: running items pick up a republished graph, so legacy items are rejected first).
//
// usage
//   node tooling/kf/apply-rebase-t21.mjs --offline   gates, engine + workflow-ext build, graph checks, replace plan
//                                                    against the base build standing in for live; no network
//   node tooling/kf/apply-rebase-t21.mjs             DEFAULT dry run: the offline plan, then read-only GETs only
//   options  --base-ref <git ref>   the IR that is live (default 1da05b4: T1.1, applied live in 9854b91)
//            --gap <ms>             request spacing for every request of the process (default 2000, never < 1500)
//            --next-ref <git ref>   read the IR from git instead of the working file (T2.1 is applied: since rebase T3.1
//                                   the working file also changes PG Claim / PG Settlement / PG Dispute and grants)
//            --manifest-at <ref>    read apply-state.json from git (T2.5 rewrote the manifest after publishing; the T2.1
//                                   base proof holds against the manifest as committed before it, 713645f)
//   --apply is refused here: there is no write path in T2.1.
//
// Gates (offline; any failure exits 1):
//   • roles unchanged; every flow other than PG Promotion / PG Promotion Line identical in the IR and in its rebuilt
//     blob; lists: the 10 new ones (PG-prefixed) and the append to PG Promotion Origin, nothing else
//   • PG Promotion / Line: every live field kept (id, name, type, section, list, reference, formula), except the
//     FIELD_CHANGES; new fields exactly HEADER_FIELDS / LINE_FIELDS, optional, appended, no formula
//   • grants: only GRANT_CHANGES (level), nothing added or removed
//   • the base IR rebuilds to apply-state.json's hash for both flows (the stand-in equals what was last applied)
//   • the graph: rebase-t21-ir.mjs checkGraph (stage codes = the app's stage map, conditions compiled exactly,
//     cancel switch / deduction jump, assignees never all blank, SLAs, Reject / Withdraw / send-back per step,
//     gotos wired, binary AND/OR, categories re-homed, per-step permission rules, engine validators + hygiene)
//   • the line dataform's entity diff is append-only (plus the relabel and the display name)
//   • the replace plan for the process draft: every live field kept; only workflow entities removed; no dangling ref
// Dry run (read-only GETs, paced): flow shells and drafts of both flows, the same plan on the REAL live drafts,
// role ids, new list ids absent / appended list a prefix, account-wide names free, open legacy items by step (the
// retire procedure's input). Report: runs/promotion-governance/apply-rebase-t21-report.json (no secrets).
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import * as T21 from "./rebase-t21-ir.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { checkStructural, checkHygiene } = await import(join(ROOT, "engine", "validators.mjs"));
const { normalizeIR } = await import(join(ROOT, "engine", "builders.mjs"));
const { validateIR } = await import(join(ROOT, "engine", "ir.mjs"));

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const OFFLINE = args.includes("--offline");
const BASE_REF = flag("--base-ref") || "1da05b4";
// apply-state.json's hash for PG Promotion is the engine build of 8ded71d^: D22 (8ded71d) turned two step permissions
// from Mandatory to Editable live with a permission patch, not through the engine, so the manifest was not rewritten
const MANIFEST_REF = flag("--manifest-ref") || "8ded71d^";
const NEXT_REF = flag("--next-ref"), MANIFEST_AT = flag("--manifest-at");
const GAP_MS = Math.max(1500, Number(flag("--gap") || 2000));
const IR_PATH = resolve(join(ROOT, "runs/promotion-governance/app-spec.json"));
const STATE = resolve(join(ROOT, "runs/promotion-governance/apply-state"));
const REPORT = resolve(join(ROOT, "runs/promotion-governance/apply-rebase-t21-report.json"));
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (x) => JSON.stringify(x);
const eq = (a, b) => J(a) === J(b);
export const blobHash = (b) => createHash("sha1").update(JSON.stringify(b)).digest("hex").slice(0, 16); // = engine/client.mjs
export function remap(blob, genToServer) { // = engine/client.mjs remap (longest gen id first)
  let s = JSON.stringify(blob);
  for (const [gen, srv] of Object.entries(genToServer).sort((a, b) => b[0].length - a[0].length)) if (gen && srv && gen !== srv) s = s.split(gen).join(srv);
  return JSON.parse(s);
}
const { FLOW, LINE, FLOW_ID, LINE_ID, slugId } = T21;
/** Engine warnings that are known false positives here (checked more strictly by checkGraph / the live probes). */
export const KNOWN_WARNINGS = [
  { code: "FIELD_TYPE_UNKNOWN", re: /type 'MultiUser'/, why: "MultiUser is missing from the engine catalog; published and routed live in probes P2/P3" },
  { code: "STEP_CONDITION_FIELD_MISSING", re: /token '(ISBLANK|HAS)'/, why: "the engine's warning regex lacks ISBLANK/HAS; checkGraph proves every condition compiled" },
];

// ── IR gates ───────────────────────────────────────────────────────────────────────────────────────────────
const fieldKey = (f) => J({ id: f.id, name: f.name, type: f.type, required: !!f.required, section: f.section ?? null, ref: f.ref ?? null, referredList: f.referredList ?? null, formula: f.formula ?? null, lookup: f.lookup ?? null });
export function irGates(base, next) {
  const problems = [];
  const roleNames = (ir) => (ir.roles || []).map((r) => r.name ?? r);
  if (!eq(roleNames(base), roleNames(next))) problems.push("roles changed");
  const touched = new Set([FLOW, LINE]);
  for (const bf of base.forms) {
    const nf = next.forms.find((f) => f.name === bf.name);
    if (!nf) { problems.push(`${bf.name}: flow removed`); continue; }
    if (!touched.has(bf.name)) { if (!eq(bf, nf)) problems.push(`${bf.name}: changed (T2.1 touches only ${FLOW} and ${LINE})`); continue; }
    if (bf.flowType !== nf.flowType || (bf.id ?? null) !== (nf.id ?? null)) problems.push(`${bf.name}: flow type or id changed`);
    if (nf.displayName !== T21.DISPLAY[bf.name]) problems.push(`${bf.name}: displayName ${nf.displayName}`);
    const allowed = T21.FIELD_CHANGES[bf.name] || {};
    const nById = new Map(nf.fields.map((f) => [f.id, f]));
    for (const f of bf.fields) {
      const n = nById.get(f.id);
      if (!n) { problems.push(`${bf.name}: field ${f.id} removed`); continue; }
      const want = { ...f, ...(allowed[f.id] || {}) };
      if (allowed[f.id]?.required === false) delete want.required;
      if (fieldKey(want) !== fieldKey(n)) problems.push(`${bf.name}: field ${f.id} changed beyond FIELD_CHANGES`);
    }
    const baseIds = new Set(bf.fields.map((f) => f.id));
    const added = nf.fields.filter((f) => !baseIds.has(f.id));
    const expected = (bf.name === FLOW ? T21.HEADER_FIELDS : T21.LINE_FIELDS).map((f) => f.id);
    if (!eq(added.map((f) => f.id), expected)) problems.push(`${bf.name}: new fields are not exactly the T2.1 set`);
    if (added.some((f) => f.required || f.formula || f.type === "SequenceNumber" || f.native_hidden)) problems.push(`${bf.name}: a new field is required, computed, a sequence or hidden`);
    for (const f of added) {
      const sec = f.section ?? null, iNew = nf.fields.indexOf(f);
      const lastLive = Math.max(-1, ...nf.fields.map((x, i) => (baseIds.has(x.id) && (x.section ?? null) === sec ? i : -1)));
      if (iNew < lastLive) problems.push(`${bf.name}: new field ${f.id} is not appended after its section's live fields`);
    }
  }
  for (const nf of next.forms) if (!base.forms.some((b) => b.name === nf.name)) problems.push(`unexpected new flow ${nf.name}`);
  // lists
  const newListNames = new Set(T21.NEW_LISTS.map(([n]) => n));
  for (const nl of next.lists) {
    const bl = base.lists.find((l) => l.name === nl.name);
    if (!bl) { if (!newListNames.has(nl.name) || !/^PG /.test(nl.name)) problems.push(`unexpected new list ${nl.name}`); continue; }
    if (eq(bl.items, nl.items)) continue;
    const add = T21.LIST_APPENDS[nl.name];
    if (!add || !eq(nl.items, [...bl.items, ...add.filter((x) => !bl.items.includes(x))])) problems.push(`list ${nl.name}: not the planned append-only change`);
  }
  for (const bl of base.lists) if (!next.lists.some((l) => l.name === bl.name)) problems.push(`list ${bl.name} removed`);
  for (const n of newListNames) if (!next.lists.some((l) => l.name === n)) problems.push(`list ${n} missing`);
  // grants
  const key = (p) => `${p.role}::${p.model}`;
  const nextPerm = new Map(next.permissions.map((p) => [key(p), p]));
  if (next.permissions.length !== base.permissions.length) problems.push(`grant count ${base.permissions.length} → ${next.permissions.length}`);
  for (const p of base.permissions) {
    const n = nextPerm.get(key(p));
    const g = T21.GRANT_CHANGES.find((x) => x.role === p.role && x.model === p.model);
    if (!n) problems.push(`grant ${key(p)} removed`);
    else if (g ? n.level !== g.level || n.scope !== p.scope : !eq(n, p)) problems.push(`grant ${key(p)} changed beyond GRANT_CHANGES`);
  }
  return problems;
}

// ── replace plan for the process draft (non-additive: the old graph goes, every field stays) ─────────────
const WORKFLOW_KINDS = new Set(["Activity", "ProcessDef", "Resource", "SLA", "SendBackActivity"]);
function workflowIds(blob) {
  const ids = new Set();
  const isWfExpr = (e) => e.Kind === "Expression" && (e.Activity || e.SLA);
  for (const e of Object.values(blob)) {
    if (!e || typeof e !== "object" || !e.Id) continue;
    if (WORKFLOW_KINDS.has(e.Kind) || (e.Kind === "Permission" && e.Activity) || isWfExpr(e)) ids.add(e.Id);
    if (e.Kind === "Column" && e.Type === "Button") ids.add(e.Id);
  }
  // the node trees under workflow expressions
  const walk = (id) => { const n = blob[id]; if (!n || ids.has(id) && n.Kind === "Node") return; if (n.Kind === "Node") ids.add(id); for (const k of n["Node::Node"] || []) walk(k); };
  for (const id of [...ids]) if (blob[id]?.Kind === "Expression") for (const n of blob[id]["Expression::Node"] || []) walk(n);
  return ids;
}
export function planReplace(live, next, { allowedFieldChanges = {} } = {}) {
  const problems = [], removed = {}, added = {}, changedFields = [], foreign = [], removedActivities = [], replacedActivities = [];
  const liveWf = workflowIds(live);
  const merged = structuredClone(next);
  for (const [id, e] of Object.entries(live)) {
    if (id === "Root") continue;
    if (id in next) continue;
    if (liveWf.has(id)) { removed[e.Kind] = (removed[e.Kind] || 0) + 1; if (e.Kind === "Activity") removedActivities.push(e.Name); continue; }
    if (e?.Kind === "Field") { problems.push(`live field ${id} is not in the new blob`); continue; }
    merged[id] = structuredClone(e); foreign.push(e?.Kind ? `${e.Kind} ${id}` : `(meta) ${id}`); // server-side data we did not author: keep it
  }
  for (const [id, e] of Object.entries(next)) if (id !== "Root" && !(id in live)) added[e.Kind] = (added[e.Kind] || 0) + 1;
  for (const [id, e] of Object.entries(live)) if (e?.Kind === "Activity" && id in next) replacedActivities.push(`${e.Name} → ${next[id].Name}`);
  // shared non-workflow entities: keep live array refs that still resolve (server-added links), never workflow ones
  for (const [id, l] of Object.entries(live)) {
    if (id === "Root" || !(id in next) || liveWf.has(id) || !l || typeof l !== "object") continue;
    const m = merged[id];
    for (const [k, v] of Object.entries(l)) if (k.startsWith("_") && !(k in m)) m[k] = structuredClone(v); // server-managed (e.g. _application_id)
    for (const [k, v] of Object.entries(l)) if (Array.isArray(v) && k.includes("::")) {
      const keep = v.filter((x) => typeof x === "string" && x in merged && !liveWf.has(x) && !(m[k] || []).includes(x));
      if (keep.length) m[k] = [...(m[k] || []), ...keep];
    }
    if (l.Kind === "Field") {
      const n = next[id], diffs = Object.keys({ ...l, ...n }).filter((k) => !k.includes("::") && !k.startsWith("_") && !eq(l[k], n[k]));
      if (diffs.length) {
        const ok = diffs.every((k) => k in (allowedFieldChanges[id] || {}) && eq(n[k], allowedFieldChanges[id][k]));
        changedFields.push(`${id}: ${diffs.map((k) => `${k} ${J(l[k])} → ${J(n[k])}`).join(", ")}`);
        if (!ok) problems.push(`live field ${id} changes ${diffs.join(", ")}`);
      }
    }
  }
  for (const i of [...checkStructural(merged, "merged"), ...checkHygiene(merged, "merged")].filter((i) => i.level === "error")) problems.push(`${i.code}: ${i.msg}`);
  return { merged, problems, removed, added, changedFields, foreign, removedActivities, replacedActivities, bytes: JSON.stringify(merged).length, liveBytes: JSON.stringify(live).length };
}

// entity diff for a dataform: new entities and arrays that only gain ids; listed scalar changes allowed. Server-managed
// data on a live draft (top-level PublishedAt / PublishedBy / _meta_version, "_"-prefixed entity props) is not ours to
// diff: an apply starts from the live draft and keeps it (merge3 in apply-rebase-t11.mjs).
const META = new Set(["PublishedAt", "PublishedBy"]);
const isEntity = (x, id) => !META.has(id) && !String(id).startsWith("_") && x && typeof x === "object" && !Array.isArray(x) && x.Kind;
export function entityDiff(oldB, newB, allowScalar = new Set()) {
  const added = [], changed = [], refused = [];
  for (const id of Object.keys(newB)) {
    if (id === "Root" || !isEntity(newB[id], id)) continue;
    if (!(id in oldB)) { added.push(id); continue; }
    if (eq(oldB[id], newB[id])) continue;
    const o = oldB[id], n = newB[id], keys = [];
    for (const k of new Set([...Object.keys(o), ...Object.keys(n)])) {
      if (eq(o[k], n[k]) || k.startsWith("_")) continue;
      if (Array.isArray(n[k]) && (o[k] === undefined || Array.isArray(o[k]))) {
        const rem = (o[k] || []).filter((x) => !n[k].some((y) => eq(x, y)));
        if (rem.length) refused.push(`${id}.${k} loses ${J(rem).slice(0, 80)}`); else keys.push(k);
      } else if (allowScalar.has(`${id}.${k}`)) keys.push(`${k}=${J(n[k])}`);
      else refused.push(`${id}.${k}: ${J(o[k])} → ${J(n[k])}`);
    }
    changed.push({ id, kind: n.Kind, keys });
  }
  for (const id of Object.keys(oldB)) if (id !== "Root" && isEntity(oldB[id], id) && !(id in newB)) refused.push(`${id} removed`);
  return { added, changed: changed.filter((c) => c.keys.length), refused };
}

// ── the offline plan (also the first half of the dry run) ──────────────────────────────────────────────────
export function offlinePlan({ base, next, idMap, manifest, manifestIr = null }) {
  const out = { problems: [] };
  out.irGates = irGates(base, next);
  out.problems.push(...out.irGates.map((p) => `IR: ${p}`));
  // engine validation of the whole IR (known false positives listed, not hidden)
  const v = validateIR(normalizeIR({ ...structuredClone(next), automations: [], pages: [], app: { ...next.app, id: T21.APP_ID } }));
  const errs = v.issues.filter((i) => i.level === "error");
  const warns = v.issues.filter((i) => i.level !== "error");
  const known = warns.filter((w) => KNOWN_WARNINGS.some((k) => k.code === w.code && k.re.test(w.msg)));
  out.validate = { errors: errs.map((i) => `${i.code}: ${i.msg}`), warnings: warns.length, knownFalsePositives: known.length, otherWarnings: warns.filter((w) => !known.includes(w)).map((i) => `${i.code}: ${i.msg}`) };
  out.problems.push(...out.validate.errors.map((e) => `validateIR ${e}`), ...out.validate.otherWarnings.filter((w) => /PG Promotion/.test(w)).map((w) => `validateIR warning ${w}`));
  // rebuild base vs next
  const genToServer = { ...idMap.genToServer };
  for (const [n] of T21.NEW_LISTS) if (!genToServer[slugId(n)]) genToServer[slugId(n)] = slugId(n);
  const aOld = T21.buildAll(base, { ext: false }).artifacts;
  const built = T21.buildAll(next);
  const unexpected = [];
  for (const o of aOld.filter((a) => ["form", "process", "case"].includes(a.type) && a.blob)) {
    if (o.id === FLOW_ID || o.id === LINE_ID) continue;
    const n = built.artifacts.find((x) => x.id === o.id);
    if (!n || blobHash(remap(o.blob, idMap.genToServer)) !== blobHash(remap(n.blob, genToServer))) unexpected.push(o.id);
  }
  out.otherFlowsUnchanged = unexpected.length === 0;
  if (unexpected.length) out.problems.push(`flows T2.1 does not touch change their blob: ${unexpected.join(", ")}`);
  const baseOf = (id) => remap(aOld.find((a) => a.id === id).blob, idMap.genToServer);
  const nextOf = (id) => remap(built.artifacts.find((a) => a.id === id).blob, genToServer);
  // base proof: the base build hashes to apply-state.json, or the manifest-ref build does and the base differs from it
  // only by step-permission levels (D22's live patch)
  const aMan = manifestIr ? T21.buildAll(manifestIr, { ext: false }).artifacts : null;
  out.baseProof = Object.fromEntries([FLOW_ID, LINE_ID].map((id) => {
    const h = blobHash(baseOf(id));
    if (manifest[id] === h) return [id, { manifest: manifest[id], baseRebuild: h, equal: true }];
    const m = aMan ? remap(aMan.find((a) => a.id === id).blob, idMap.genToServer) : null;
    const mh = m ? blobHash(m) : null;
    const d = m ? entityDiff(m, baseOf(id)) : null;
    const permOnly = !!d && !d.added.length && d.refused.every((r) => /^Permission_[^.]+\.Permission: "Mandatory" → "Editable"$/.test(r));
    return [id, { manifest: manifest[id], baseRebuild: h, manifestRef: MANIFEST_REF, manifestRefRebuild: mh, equal: mh === manifest[id] && permOnly, delta: d ? d.refused : null }];
  }));
  for (const [id, b] of Object.entries(out.baseProof)) if (!b.equal) out.problems.push(`${id}: neither the base IR (${BASE_REF}) nor ${MANIFEST_REF} + permission-level changes rebuilds to apply-state.json (${b.manifest})`);
  // the graph
  const form = next.forms.find((f) => f.name === FLOW);
  out.graph = T21.checkGraph(built.ta.blob, form);
  out.problems.push(...out.graph.map((p) => `graph: ${p}`));
  const kinds = {};
  for (const e of Object.values(built.ta.blob)) if (e?.Kind) kinds[e.Kind] = (kinds[e.Kind] || 0) + 1;
  const flat = T21.flatSteps(form.workflow.steps);
  out.graphSummary = { steps: flat.length, userTasks: flat.length - 2, gotos: form.workflow.gotos.length, parallel: 1, fields: kinds.Field, entities: kinds, bytes: JSON.stringify(built.ta.blob).length, ext: { functionsRehomed: built.extLog.functionsRehomed, comparisonsRehomed: built.extLog.comparisonsRehomed, permissionBackrefs: built.extLog.permissionBackrefs } };
  // line dataform: append-only + relabel + display name
  const lineNew = nextOf(LINE_ID), lineOld = baseOf(LINE_ID);
  const allowLine = new Set([`${LINE_ID}.Name`, ...Object.keys(T21.FIELD_CHANGES[LINE]).map((f) => `${f}.Name`)]);
  const ld = entityDiff(lineOld, lineNew, allowLine);
  out.line = { added: ld.added.length, addedFields: ld.added.filter((id) => lineNew[id].Kind === "Field"), changed: ld.changed.map((c) => `${c.kind} ${c.id}: ${c.keys.join(", ")}`), refused: ld.refused };
  out.problems.push(...ld.refused.map((r) => `line: not append-only ${r}`));
  // process draft: replace plan against the base build (stand-in for live)
  const allowed = { Support_Envelope: { Required: undefined } };
  const plan = planReplace(baseOf(FLOW_ID), nextOf(FLOW_ID), { allowedFieldChanges: allowed });
  out.processPlan = { removed: plan.removed, added: plan.added, changedFields: plan.changedFields, foreign: plan.foreign.length, bytes: plan.bytes, baseBytes: plan.liveBytes, problems: plan.problems };
  out.problems.push(...plan.problems.map((p) => `process plan: ${p}`));
  return { ...out, genToServer, nextOf, allowed, built };
}

// ── read-only dry run ──────────────────────────────────────────────────────────────────────────────────────
async function dryRun(plan, report) {
  // pacing for every request of this process: ≥ GAP_MS apart; a 429 is held (60 s, 120 s, … ≤ 5 min) and re-sent
  const pacing = { requests: 0, held429: 0 };
  report.pacing = pacing;
  const realFetch = globalThis.fetch;
  let nextStart = 0, chain = Promise.resolve();
  globalThis.fetch = async (url, init) => {
    if (String(init?.method || "GET").toUpperCase() !== "GET") throw new Error(`T2.1 dry run refuses ${init?.method} ${String(url).replace(/\/\/[^/]+/, "//<host>")}`);
    for (let attempt = 0; ; attempt++) {
      const slot = chain.then(async () => { const w = nextStart - Date.now(); if (w > 0) await sleep(w); nextStart = Date.now() + GAP_MS; });
      chain = slot.catch(() => {});
      await slot;
      pacing.requests++;
      const res = await realFetch(url, init);
      if (res.status !== 429 || attempt >= 6) return res;
      pacing.held429++;
      const hold = Math.min(300000, 60000 * (attempt + 1));
      console.error(`   ! 429: holding ${hold / 1000}s, then re-sending (attempt ${attempt + 1}/6)`);
      nextStart = Math.max(nextStart, Date.now() + hold);
    }
  };
  const kf = (await import("./client.mjs")).client();
  const APP = kf.app;
  if (APP !== T21.APP_ID) throw new Error(`.env KF_APP_ID is ${APP}; this runner only targets ${T21.APP_ID}`);
  const Q = `?_application_id=${APP}`;
  const rows = (b) => (Array.isArray(b) ? b : b?.Data ?? b?.data ?? []);
  const get = (path) => kf.call("GET", path, undefined, { retries: 2 });
  const live = {};
  report.live = {};
  // 1. flow shells + drafts
  for (const [id, fam] of [[FLOW_ID, "process"], [LINE_ID, "form"]]) {
    const sh = await get(`/flow/2/{acc}/${fam}/${id}${Q}`);
    if (sh.status !== 200 || sh.body?._application_id !== APP) throw new Error(`${id}: shell GET ${sh.status} / app ${sh.body?._application_id}`);
    const d = await get(`/metadata/2/{acc}/${fam}/${id}/draft`);
    if (d.status !== 200 || !d.body?.Root) throw new Error(`${id}: draft GET ${d.status}`);
    live[id] = { name: sh.body?.Name, status: sh.body?.Status, draft: d.body };
    report.live[id] = { name: sh.body?.Name, status: sh.body?.Status, draftEntities: Object.keys(d.body).length };
    say(`${id}: "${sh.body?.Name}" ${sh.body?.Status}; draft ${Object.keys(d.body).length} entities`);
  }
  // 2. drift: live fields vs the base IR, then the plans on the REAL drafts
  const fieldsOf = (d) => Object.values(d).filter((e) => e?.Kind === "Field").map((e) => e.Id);
  const baseIds = (name) => plan.base.forms.find((f) => f.name === name).fields.map((f) => f.id);
  report.drift = Object.fromEntries([[FLOW_ID, FLOW], [LINE_ID, LINE]].map(([id, name]) => {
    const l = new Set(fieldsOf(live[id].draft)), b = baseIds(name);
    return [id, { liveFields: l.size, baseFields: b.length, missingLive: b.filter((x) => !l.has(x)), extraLive: [...l].filter((x) => !b.includes(x)) }];
  }));
  for (const [id, d] of Object.entries(report.drift)) {
    say(`${id}: ${d.liveFields} live fields vs ${d.baseFields} in the base IR; missing ${d.missingLive.length}, extra ${d.extraLive.length}`);
    if (d.missingLive.length) report.problems.push(`${id}: base IR fields missing live: ${d.missingLive.join(", ")}`);
  }
  const p = planReplace(live[FLOW_ID].draft, plan.nextOf(FLOW_ID), { allowedFieldChanges: plan.allowed });
  report.liveProcessPlan = { removed: p.removed, removedActivities: p.removedActivities, replacedActivities: p.replacedActivities, added: p.added, changedFields: p.changedFields, foreign: p.foreign, bytes: p.bytes, liveBytes: p.liveBytes, problems: p.problems };
  report.problems.push(...p.problems.map((x) => `live process plan: ${x}`));
  say(`process replace plan (live): remove ${J(p.removed)}; add ${J(p.added)}; foreign kept ${p.foreign.length}; changed fields ${p.changedFields.length}; merged ${(p.bytes / 1e6).toFixed(2)} MB (live ${(p.liveBytes / 1e6).toFixed(2)} MB); ${p.problems.length} problem(s)`);
  const lineNew = plan.nextOf(LINE_ID);
  const ld = entityDiff(live[LINE_ID].draft, lineNew, new Set([`${LINE_ID}.Name`, "Plan_Change.Name"]));
  report.liveLinePlan = { added: ld.added.length, changed: ld.changed.map((c) => `${c.kind} ${c.id}: ${c.keys.join(", ")}`), refused: ld.refused };
  say(`line diff (live): +${ld.added.length} entities; ${ld.changed.length} changed; ${ld.refused.length} refused`);
  if (ld.refused.length) report.problems.push(...ld.refused.slice(0, 20).map((r) => `live line: not append-only ${r}`));
  // 3. roles used by the graph resolve to live roles
  const rl = await get(`/app_role/2/{acc}/list${Q}&page_size=200&page_number=1`);
  const roleIds = new Set(rows(rl.body).map((r) => r._id));
  const used = [...new Set(Object.values(plan.nextOf(FLOW_ID)).filter((e) => e?.Kind === "Resource" && e.ValueType === "AppRole").map((e) => `${e.DisplayValue}=${e.Value}`))];
  report.roles = { used, missing: used.filter((u) => !roleIds.has(u.split("=")[1])) };
  say(`roles: ${used.length} used by the graph; missing live ${report.roles.missing.length}`);
  if (report.roles.missing.length) report.problems.push(`roles not live: ${report.roles.missing.join(", ")}`);
  // 4. lists: new ones absent (would be created) or already ours; the appended list is a prefix of the new items
  report.lists = [];
  for (const [n, items] of T21.NEW_LISTS) {
    const id = plan.genToServer[slugId(n)] || slugId(n);
    const r = await get(`/flow/2/{acc}/list/${id}${Q}`);
    const state = r.status === 200 ? (r.body?._application_id === APP ? "exists (ours)" : `owned by ${r.body?._application_id}`) : `absent (GET ${r.status}): would create with ${items.length} items`;
    report.lists.push({ list: n, id, state });
    if (r.status === 200 && r.body?._application_id !== APP) report.problems.push(`list id ${id} owned elsewhere`);
  }
  for (const [n, add] of Object.entries(T21.LIST_APPENDS)) {
    const id = plan.genToServer[slugId(n)] || slugId(n);
    const r = await get(`/flow/2/{acc}/list/${id}/items${Q}`);
    const liveItems = rows(r.body).map((x) => (typeof x === "string" ? x : x?.Name ?? x?.Value)).filter(Boolean);
    const want = plan.next.lists.find((l) => l.name === n).items;
    const prefix = eq(want.slice(0, liveItems.length), liveItems);
    report.lists.push({ list: n, id, live: liveItems, append: add, state: prefix ? `live is a prefix: would write ${want.length} items` : "LIVE ITEMS ARE NOT A PREFIX" });
    if (!prefix) report.problems.push(`list ${n}: live items are not a prefix of the new set`);
  }
  say(`lists: ${report.lists.map((l) => `${l.list}: ${l.state}`).join("; ").slice(0, 400)}`);
  // 5. account-wide names (display names, new list names)
  const ex = [];
  for (let pg = 1; pg <= 20; pg++) {
    const r = await get(`/flow/2/{acc}/explore?page_size=200&page_number=${pg}`);
    if (r.status !== 200 || !Array.isArray(r.body)) throw new Error(`explore page ${pg}: ${r.status}`);
    ex.push(...r.body);
    if (r.body.length < 200) break;
  }
  const names = [T21.DISPLAY[FLOW], T21.DISPLAY[LINE], ...T21.NEW_LISTS.map(([n]) => n)];
  report.names = names.map((n) => {
    const hits = ex.filter((f) => f.Name === n);
    const foreign = hits.filter((f) => f._application_id !== APP);
    return { name: n, state: foreign.length ? `USED by ${foreign.length} flow(s) in another app` : hits.length ? `used in this app by ${hits.map((h) => h._id).join(", ")}` : "free" };
  });
  for (const n of report.names) if (n.state.startsWith("USED")) report.problems.push(`name "${n.name}" ${n.state}`);
  say(`names: ${report.names.filter((n) => n.state === "free").length}/${names.length} free; ${report.names.filter((n) => n.state !== "free").map((n) => `${n.name}: ${n.state}`).join("; ")}`);
  // 6. open legacy items by current step (input to the retire procedure; nothing is touched)
  const open = [];
  for (let pg = 1; pg <= 10; pg++) {
    const r = await get(`/process/2/{acc}/${FLOW_ID}/myitems/inprogress?apply_preference=false&page_number=${pg}&page_size=200&_application_id=${APP}`);
    if (r.status !== 200) { report.openItems = { error: `GET ${r.status}` }; break; }
    const rs = rows(r.body);
    open.push(...rs);
    if (rs.length < 200) break;
  }
  if (!report.openItems) {
    const byStep = {};
    for (const it of open) {
      const steps = (it._current_context || []).map((c) => c._context_current_step ?? c._activity_name).filter(Boolean);
      const k = steps.length ? steps.join(" + ") : String(it._current_step ?? it._status ?? "?");
      byStep[k] = (byStep[k] || 0) + 1;
    }
    report.openItems = { inProgress: open.length, byStep, test: open.filter((i) => /^\[TEST\]/.test(String(i.Promotion_Title ?? ""))).length, ids: open.map((i) => i._id) };
    say(`open legacy items (in progress, as the API user): ${open.length} ${J(byStep)}`);
  }
}

async function main() {
  if (args.includes("--apply")) { console.error("T2.1 has no write path: publishing the PG Trade Activity graph is T2.5, after the retire procedure (design v2 §10.3)."); return 2; }
  const report = { mode: OFFLINE ? "offline" : "dry-run (read-only GETs)", startedAt: new Date().toISOString(), app: T21.APP_ID, baseRef: BASE_REF, gap: GAP_MS, ok: false, problems: [] };
  try {
    const next = NEXT_REF ? JSON.parse(execFileSync("git", ["show", `${NEXT_REF}:runs/promotion-governance/app-spec.json`], { cwd: ROOT, maxBuffer: 64 << 20 }).toString()) : JSON.parse(readFileSync(IR_PATH, "utf8"));
    const base = JSON.parse(execFileSync("git", ["show", `${BASE_REF}:runs/promotion-governance/app-spec.json`], { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
    const pending = T21.patchSpec(structuredClone(next));
    if (pending.length) throw new Error(`app-spec.json is not fully patched (${pending.length} change(s) pending): run node tooling/kf/rebase-t21-ir.mjs --write`);
    const idMap = JSON.parse(readFileSync(join(STATE, "id-map.json"), "utf8"));
    const manifest = MANIFEST_AT ? JSON.parse(execFileSync("git", ["show", `${MANIFEST_AT}:runs/promotion-governance/apply-state/apply-state.json`], { cwd: ROOT }).toString()) : JSON.parse(readFileSync(join(STATE, "apply-state.json"), "utf8"));
    const manifestIr = JSON.parse(execFileSync("git", ["show", `${MANIFEST_REF}:runs/promotion-governance/app-spec.json`], { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
    const plan = offlinePlan({ base, next, idMap, manifest, manifestIr });
    plan.base = base; plan.next = next;
    report.problems.push(...plan.problems);
    for (const k of ["irGates", "validate", "otherFlowsUnchanged", "baseProof", "graph", "graphSummary", "line", "processPlan"]) report[k] = plan[k];
    say(`IR gates: ${plan.irGates.length} problem(s); validateIR ${plan.validate.errors.length} error(s), ${plan.validate.warnings} warning(s) (${plan.validate.knownFalsePositives} known false positives)`);
    say(`other flows unchanged: ${plan.otherFlowsUnchanged ? "yes" : "NO"}; base = apply-state: ${Object.entries(plan.baseProof).map(([id, b]) => `${id} ${b.equal ? (b.manifestRef ? `yes (${MANIFEST_REF} + ${b.delta.length} step-permission level change(s), D22)` : "yes") : "NO"}`).join(", ")}`);
    say(`graph: ${plan.graphSummary.steps} steps (${plan.graphSummary.userTasks} user tasks), ${plan.graphSummary.gotos} gotos, 1 parallel, ${plan.graphSummary.fields} fields, ${(plan.graphSummary.bytes / 1e6).toFixed(2)} MB; checks: ${plan.graph.length} problem(s)`);
    say(`line: +${plan.line.added} entities (${plan.line.addedFields.length} fields); refused ${plan.line.refused.length}`);
    say(`process replace plan (base stand-in): remove ${J(plan.processPlan.removed)}; add ${J(plan.processPlan.added)}; changed fields ${plan.processPlan.changedFields.join("; ")}; ${plan.processPlan.problems.length} problem(s)`);
    if (report.problems.length) throw new Error(`${report.problems.length} problem(s): ${report.problems.slice(0, 5).join(" | ")}`);
    if (OFFLINE) { report.ok = true; say("offline plan OK — no network used"); return 0; }
    await dryRun(plan, report);
    if (report.problems.length) throw new Error(`${report.problems.length} problem(s): ${report.problems.slice(0, 5).join(" | ")}`);
    report.ok = true;
    say(`dry run OK — ${report.pacing.requests} GET request(s), ${report.pacing.held429} held 429(s); nothing written`);
  } catch (e) {
    report.error = String(e.message || e);
    console.error(`FAILED: ${report.error}`);
  } finally {
    report.finishedAt = new Date().toISOString();
    if (!OFFLINE) writeFileSync(REPORT, JSON.stringify(report, null, 1) + "\n");
  }
  return report.ok ? 0 : 1;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(await main().catch((e) => { console.error(`FAILED: ${e.stack || e}`); return 1; }));
