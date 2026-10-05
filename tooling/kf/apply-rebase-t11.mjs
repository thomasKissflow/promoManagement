#!/usr/bin/env node
// Rebase T1.1 runner: applies the configuration layer (tooling/kf/rebase-t11-ir.mjs → runs/current/app-spec.json)
// to Promotion_Management_POC_A00, ADDITIVELY. It is apply-delta.mjs extended for what T1.1 needs and apply-delta
// refuses: new dataforms, grants for those new flows only, and the P8 "hide the old field" column flag.
//
// usage
//   node tooling/kf/apply-rebase-t11.mjs --offline   offline plan: gates, rebuild, entity diff; no network
//   node tooling/kf/apply-rebase-t11.mjs             online dry run (DEFAULT): offline plan + read-only GETs
//   node tooling/kf/apply-rebase-t11.mjs --apply     write, then read everything back
//   options  --base-ref <git ref> the IR that is live (default 491a9fb, the commit before T1.1)
//            --gap <ms> request spacing, every request of the process (default 2000, never below 1500)
//            --next-ref <git ref> read the IR to apply from git instead of the working file (T1.1 is applied: its IR is
//                       1da05b4; since rebase T2.1 the working file also changes PG Promotion, which this runner refuses)
//
// Gates (offline, before any write; any failure aborts with nothing written):
//   • roles unchanged; every live flow still in the IR with the same flow type/workflow; every live field unchanged
//     (id, name, type, required, section, list, reference, formula); new fields optional, appended, no formula
//   • `native_hidden` only on live fields, exactly the P8 set in rebase-t11-ir.mjs (HIDES)
//   • new flows: exactly rebase-t11-ir.mjs NEW_FORMS, all Forms, "PG " prefixed
//   • every live grant unchanged; new grants only on the new flows
//   • lists: live lists unchanged or append-only; new lists "PG " prefixed
//   • the engine rebuild of the base IR hashes to apply-state.json for every changed flow; no other flow's blob
//     changes; per changed flow the entity diff is append-only except Column.IsHidden on the P8 columns
//   • the new flows' blobs built from the apply subset equal the full-IR build (references resolve to live ids)
// Write order (online): pre-flight names account-wide → lists (create / append, read back) → new flows (engine
// applyIR through apply-ir.mjs: reuse app, page/nav/app-publish guard, role PUT blocked, list items skipped) →
// read back → existing flows (GET draft, backup, 3-way merge + IsHidden, hygiene, PUT, publish, read back) →
// grants (sequential, only the missing ones) → member audit → state + report.
// Idempotent; never deletes; never touches processes, the board, roles, existing grants, pages or nav.
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { NEW_FORMS, HIDES } from "./rebase-t11-ir.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { normalizeIR, buildApp } = await import(join(ROOT, "engine", "builders.mjs"));
const { checkHygiene } = await import(join(ROOT, "engine", "validators.mjs"));
const { flowGrant } = await import(join(ROOT, "engine", "client.mjs"));
const { validateIR } = await import(join(ROOT, "engine", "ir.mjs"));
// the subset holds only dataforms that reference live flows by id: the engine's whole-app heuristics do not apply
const SUBSET_IGNORE = ["NO_WORKFLOW", "REF_TARGET_MISSING", "WORKFLOW_MISSED"];

const EXPECTED_APP = "Promotion_Management_POC_A00";
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const MODE = args.includes("--apply") ? "apply" : "dry-run";
const OFFLINE = args.includes("--offline");
if (OFFLINE && MODE === "apply") { console.error("--offline is for the dry run only"); process.exit(2); }
const BASE_REF = flag("--base-ref") || "491a9fb";
const NEXT_REF = flag("--next-ref");
const IR_PATH = resolve(join(ROOT, "runs/promotion-governance/app-spec.json"));
const STATE = resolve(join(ROOT, "runs/promotion-governance/apply-state"));
const REPORT = resolve(join(ROOT, "runs/promotion-governance/apply-rebase-t11-report.json"));
const RESULT = join(STATE, "rebase-t11.json");
const GAP_MS = Math.max(1500, Number(flag("--gap") || 2000));
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (x) => JSON.stringify(x);
const eq = (a, b) => J(a) === J(b);
const blobHash = (b) => createHash("sha1").update(JSON.stringify(b)).digest("hex").slice(0, 16); // = engine/client.mjs
function remap(blob, genToServer) { // = engine/client.mjs remap (longest gen id first)
  let s = JSON.stringify(blob);
  for (const [gen, srv] of Object.entries(genToServer).sort((a, b) => b[0].length - a[0].length)) if (gen && srv && gen !== srv) s = s.split(gen).join(srv);
  return JSON.parse(s);
}
const slugId = (name) => `${String(name).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/_+/g, "_")}_A00`;

// ── pacing: EVERY request of this process (ours, client.mjs's and the engine's) — ≥ GAP_MS apart; a 429 was not
//    processed, so it is held (60 s, 120 s, … up to 5 min) and re-sent, up to 6 times ─────────────────────────────
const pacing = { requests: 0, held429: 0 };
if (!OFFLINE) {
  const realFetch = globalThis.fetch;
  let nextStart = 0, chain = Promise.resolve();
  globalThis.fetch = async (url, init) => {
    for (let attempt = 0; ; attempt++) {
      const slot = chain.then(async () => { const w = nextStart - Date.now(); if (w > 0) await sleep(w); nextStart = Date.now() + GAP_MS; });
      chain = slot.catch(() => {});
      await slot;
      pacing.requests++;
      const res = await realFetch(url, init);
      if (res.status !== 429 || attempt >= 6) return res;
      pacing.held429++;
      const hold = Math.min(300000, 60000 * (attempt + 1));
      console.error(`   ! 429 from the tenant: holding ${hold / 1000}s, then re-sending (attempt ${attempt + 1}/6)`);
      nextStart = Math.max(nextStart, Date.now() + hold);
    }
  };
}
const { APP, applyInto } = OFFLINE ? { APP: null, applyInto: null } : await import("./apply-ir.mjs");
const kf = OFFLINE ? null : (await import("./client.mjs")).client();
const Q = () => `?_application_id=${APP}`;
const errOf = (r) => ({ status: r?.status, type: r?.body?.type, message: String(r?.body?.en_message || r?.body?.message || (typeof r?.body === "string" ? r.body : "")).slice(0, 200) });
const rows = (b) => (Array.isArray(b) ? b : b?.Data ?? b?.data ?? []);
const itemNames = (b) => rows(b).map((x) => (typeof x === "string" ? x : x?.Name ?? x?.Value ?? x?._id)).filter(Boolean);

// ── IR → artifacts, exactly as apply-v1/apply-delta build them ─────────────────────────────────────────────
function flowIrOf(ir) {
  const x = structuredClone(ir);
  x.automations = []; x.pages = []; delete x.integration_notes; x.permissions = [];
  return normalizeIR({ ...x, app: { ...(x.app || {}), id: EXPECTED_APP } });
}
const artifactsOf = (ir) => buildApp(flowIrOf(ir), { pageMode: "none" }).artifacts;
const fieldKey = (f) => J({ id: f.id, name: f.name, type: f.type, required: !!f.required, section: f.section ?? null, ref: f.ref ?? null, referredList: f.referredList ?? null, formula: f.formula ?? null, lookup: f.lookup ?? null });

function irGates(base, next) {
  const problems = [];
  const roleNames = (ir) => (ir.roles || []).map((r) => r.name ?? r);
  if (!eq(roleNames(base), roleNames(next))) problems.push("roles changed");
  const newNames = new Set(NEW_FORMS.map((f) => f.name));
  const fieldAdds = [], hides = [];
  for (const bf of base.forms) {
    const nf = next.forms.find((f) => f.name === bf.name);
    if (!nf) { problems.push(`${bf.name}: flow removed`); continue; }
    for (const k of ["flowType", "workflow", "statuses", "transitions", "id"]) if (!eq(bf[k], nf[k])) problems.push(`${bf.name}: ${k} changed`);
    const nById = new Map(nf.fields.map((f) => [f.id, f]));
    for (const f of bf.fields) { const n = nById.get(f.id); if (!n) problems.push(`${bf.name}: field ${f.id} removed`); else if (fieldKey(f) !== fieldKey(n)) problems.push(`${bf.name}: field ${f.id} changed`); }
    const baseIds = new Set(bf.fields.map((f) => f.id));
    const added = nf.fields.filter((f) => !baseIds.has(f.id));
    if (added.some((f) => f.required)) problems.push(`${bf.name}: a new field is required`);
    if (added.some((f) => f.formula || f.type === "SequenceNumber")) problems.push(`${bf.name}: a new field is a formula or SequenceNumber`);
    if (added.some((f) => f.native_hidden)) problems.push(`${bf.name}: a NEW field is marked native_hidden`);
    for (const f of added) {
      const sec = f.section ?? null, iNew = nf.fields.indexOf(f);
      const lastLive = Math.max(...nf.fields.map((x, i) => (baseIds.has(x.id) && (x.section ?? null) === sec ? i : -1)));
      if (iNew < lastLive) problems.push(`${bf.name}: new field ${f.id} is not appended after its section's live fields`);
    }
    const hidden = nf.fields.filter((f) => f.native_hidden && baseIds.has(f.id) && !bf.fields.find((b) => b.id === f.id).native_hidden).map((f) => f.id);
    const want = Object.keys(HIDES[bf.name] || {}).filter((id) => !bf.fields.find((b) => b.id === id)?.native_hidden);
    if (!eq([...hidden].sort(), [...want].sort())) problems.push(`${bf.name}: native_hidden ${J(hidden)} is not the P8 set ${J(want)}`);
    if (hidden.length) hides.push({ flow: bf.name, fields: hidden });
    if (added.length) fieldAdds.push({ flow: bf.name, fields: added.map((f) => `${f.id}:${f.type}${f.referredList ? ` <${f.referredList}>` : ""}${f.ref ? ` -> ${f.ref}` : ""}`) });
  }
  const created = next.forms.filter((f) => !base.forms.some((b) => b.name === f.name));
  for (const f of created) {
    if (!newNames.has(f.name)) problems.push(`unexpected new flow ${f.name}`);
    if ((f.flowType || "Form") !== "Form") problems.push(`${f.name}: new flow is not a Form`);
    if (!/^PG /.test(f.name)) problems.push(`${f.name}: no "PG " prefix`);
  }
  for (const n of newNames) if (!created.some((f) => f.name === n) && !base.forms.some((b) => b.name === n)) problems.push(`${n}: missing from the IR`);
  const key = (p) => `${p.role}::${p.model}`;
  const nextPerm = new Map(next.permissions.map((p) => [key(p), p]));
  for (const p of base.permissions) if (!eq(nextPerm.get(key(p)), p)) problems.push(`grant ${key(p)} changed or removed`);
  const basePermKeys = new Set(base.permissions.map(key));
  const newGrants = next.permissions.filter((p) => !basePermKeys.has(key(p)));
  for (const p of newGrants) if (!created.some((f) => f.name === p.model)) problems.push(`new grant ${key(p)} is not on a new flow`);
  const listOps = [];
  for (const nl of next.lists) {
    const bl = base.lists.find((l) => l.name === nl.name);
    if (!bl) { if (!/^PG /.test(nl.name)) problems.push(`list ${nl.name}: no "PG " prefix`); listOps.push({ list: nl.name, op: "create", items: nl.items }); continue; }
    if (eq(bl.items, nl.items)) continue;
    if (!eq(nl.items.slice(0, bl.items.length), bl.items)) problems.push(`list ${nl.name}: items are not an append-only extension`);
    else listOps.push({ list: nl.name, op: "append", add: nl.items.slice(bl.items.length), items: nl.items });
  }
  for (const bl of base.lists) if (!next.lists.some((l) => l.name === bl.name)) problems.push(`list ${bl.name} removed`);
  return { problems, fieldAdds, hides, created: created.map((f) => f.name), newGrants, listOps };
}

// P8: hide a live field's form column (the shape the platform stores: Column.IsHidden, research/14 P8)
function applyHides(blob, fieldIds) {
  const cols = [];
  for (const id of fieldIds) {
    const f = blob[id];
    if (!f || f.Kind !== "Field" || !f.Column || !blob[f.Column]) throw new Error(`hide ${id}: no field column in the blob`);
    blob[f.Column] = { ...blob[f.Column], IsHidden: true };
    cols.push(f.Column);
  }
  return cols;
}

// entity diff: new entities, arrays that only gain ids, and the allowed scalar sets (Column.IsHidden)
function entityDiff(oldB, newB, allowScalar = new Set()) {
  const added = [], changed = [], refused = [];
  for (const id of Object.keys(newB)) {
    if (id === "Root") continue;
    if (!(id in oldB)) { added.push(id); continue; }
    if (eq(oldB[id], newB[id])) continue;
    const o = oldB[id], n = newB[id], keys = [], sets = [];
    for (const k of new Set([...Object.keys(o), ...Object.keys(n)])) {
      if (eq(o[k], n[k])) continue;
      if (Array.isArray(n[k]) && (o[k] === undefined || Array.isArray(o[k]))) {
        const oa = o[k] || [], rem = oa.filter((x) => !n[k].includes(x));
        if (rem.length) refused.push(`${id}.${k} loses ${J(rem)}`);
        else keys.push({ key: k, add: n[k].filter((x) => !oa.includes(x)) });
      } else if (allowScalar.has(`${id}.${k}`)) sets.push({ key: k, value: n[k] });
      else refused.push(`${id}.${k}: ${J(o[k])} → ${J(n[k])}`);
    }
    changed.push({ id, kind: n.Kind, keys, sets });
  }
  for (const id of Object.keys(oldB)) if (id !== "Root" && !(id in newB)) refused.push(`${id} removed`);
  return { added, changed, refused };
}

// 3-way merge onto the LIVE draft: add new entities, append new ids to live arrays, apply the allowed scalar sets
// array union by VALUE: LookupField entries are objects, so includes() never matched them and a re-run duplicated them
const union = (live = [], add = []) => { const seen = new Set(live.map((x) => J(x))); return [...live, ...add.filter((x) => !seen.has(J(x)))]; };
function merge3(diff, newB, live) {
  const out = structuredClone(live), conflicts = [];
  for (const id of diff.added) {
    if (!(id in out)) { out[id] = structuredClone(newB[id]); continue; }
    const l = out[id];
    for (const [k, v] of Object.entries(newB[id])) {
      if (Array.isArray(v)) l[k] = union(l[k], v);
      else if (!eq(l[k], v)) conflicts.push(`${id}.${k}: live ${J(l[k])} vs new ${J(v)}`);
    }
  }
  for (const c of diff.changed) {
    const l = out[c.id];
    if (!l) { conflicts.push(`${c.id}: missing on the live draft`); continue; }
    for (const { key, add } of c.keys) l[key] = union(l[key], add);
    for (const { key, value } of c.sets) l[key] = value;
  }
  const dangling = [];
  for (const c of diff.changed) for (const { key, add } of c.keys) for (const x of add) if (typeof x === "string" && !(x in out)) dangling.push(`${c.id}.${key} → ${x}`);
  for (const id of diff.added) for (const [k, v] of Object.entries(newB[id])) if (/::/.test(k) && Array.isArray(v)) for (const x of v) if (typeof x === "string" && !(x in out)) dangling.push(`${id}.${k} → ${x}`);
  return { merged: out, conflicts, dangling };
}

// the apply subset for the new flows: only them, references to live flows given as their server ids
function subsetIR(next, genToServer) {
  const created = new Set(NEW_FORMS.map((f) => f.name));
  const forms = next.forms.filter((f) => created.has(f.name)).map((f) => ({
    ...structuredClone(f),
    fields: f.fields.map((x) => (x.type === "Reference" && x.ref && !created.has(x.ref) ? { ...structuredClone(x), ref: genToServer[slugId(x.ref)] || slugId(x.ref) } : structuredClone(x))),
  }));
  const used = new Set(forms.flatMap((f) => f.fields.map((x) => x.referredList).filter(Boolean)));
  return { app: next.app, roles: [], lists: next.lists.filter((l) => used.has(l.name)), forms, permissions: [], pages: [], automations: [] };
}

const idMapFile = join(STATE, "id-map.json"), manifestFile = join(STATE, "apply-state.json");
const readIdMap = () => JSON.parse(readFileSync(idMapFile, "utf8"));
const writeIdMap = (m) => writeFileSync(idMapFile, JSON.stringify(m, null, 1) + "\n");
const readManifest = () => JSON.parse(readFileSync(manifestFile, "utf8"));
const writeManifest = (m) => writeFileSync(manifestFile, JSON.stringify(m, null, 1) + "\n");

async function exploreAll() {
  const out = [];
  for (let p = 1; p <= 20; p++) {
    const r = await kf.call("GET", `/flow/2/{acc}/explore?page_size=200&page_number=${p}`);
    if (r.status !== 200 || !Array.isArray(r.body)) throw new Error(`explore page ${p} failed: ${J(errOf(r))}`);
    out.push(...r.body);
    if (r.body.length < 200) break;
  }
  return out;
}

async function draftFields(family, id) {
  const d = (await kf.call("GET", `/metadata/2/{acc}/${family}/${id}/draft`)).body || {};
  const fields = Object.values(d).filter((e) => e && e.Kind === "Field").map((e) => ({
    id: e.Id, type: e.Type, name: e.Name, required: !!e.Required,
    list: e.ReferredList || null,
    ref: e["Field::QueryDefinition"]?.length ? d[e["Field::QueryDefinition"][0]]?.LHSModel ?? null : null,
    hidden: !!d[e.Column]?.IsHidden,
  }));
  return { draft: d, fields, inModel: d[d.Root]?.["Model::Field"] || [] };
}

// grants (= apply-v1 grantOne): member batch, then View on every report and Viewer on every form view
const reportCache = new Map(), formviewCache = new Map();
async function reportsOf(family, flow) {
  if (!reportCache.has(flow)) { const r = await kf.call("GET", `/flow/2/{acc}/${family}/${flow}/report${Q()}&page_size=200&page_number=1`); reportCache.set(flow, r.status === 200 ? rows(r.body) : []); }
  return reportCache.get(flow);
}
async function formviewsOf(flow) {
  if (!formviewCache.has(flow)) { const r = await kf.call("GET", `/flow/2/{acc}/form/${flow}/formview/${Q()}`); formviewCache.set(flow, r.status === 200 ? rows(r.body) : []); }
  return formviewCache.get(flow);
}
async function grantOne(t) {
  const member = (Role, Permission) => [{ _id: t.roleId, Name: t.role, _application_id: APP, Role, Permission, Kind: "AppRole" }];
  const res = { role: t.role, model: t.model };
  res.member = (await kf.call("POST", `/flow/2/{acc}/${t.family}/${t.flow}/member/batch${Q()}`, member(t.Role, t.Permission), { retries: 0 })).status;
  res.reports = [];
  for (const rep of await reportsOf(t.family, t.flow)) res.reports.push({ id: rep._id, status: (await kf.call("POST", `/flow/2/{acc}/${t.family}/${t.flow}/report/${rep._id}/member/batch${Q()}`, member("Member", ["View"]), { retries: 0 })).status });
  res.formviews = [];
  if (t.family === "form") for (const fv of await formviewsOf(t.flow)) res.formviews.push({ id: fv._id, status: (await kf.call("POST", `/flow/2/{acc}/form/${t.flow}/formview/${fv._id}/member/batch${Q()}`, member("Viewer", []), { retries: 0 })).status });
  res.ok = res.member < 300 && res.reports.every((r) => r.status < 300) && res.formviews.every((r) => r.status < 300);
  return res;
}
async function auditMembers(targets) {
  const byFlow = new Map();
  for (const t of targets) byFlow.set(t.flow, [...(byFlow.get(t.flow) || []), t]);
  const missing = [], wrong = [], unexpected = [];
  for (const [flow, want] of byFlow) {
    const m = await kf.call("GET", `/flow/2/{acc}/form/${flow}/member${Q()}&page_size=200&page_number=1`);
    if (m.status !== 200) { missing.push(...want.map((t) => ({ role: t.role, model: t.model, problem: `members GET ${m.status}` }))); continue; }
    const have = new Map(rows(m.body).filter((x) => x.Kind === "AppRole").map((x) => [x._id, x]));
    for (const t of want) {
      const h = have.get(t.roleId);
      if (!h) missing.push(t);
      else if (h.Role !== t.Role || !eq([...(h.Permission || [])].sort(), [...t.Permission].sort())) wrong.push({ role: t.role, model: t.model, have: `${h.Role} ${J(h.Permission)}`, want: `${t.Role} ${J(t.Permission)}` });
    }
    const ours = new Set(targets.map((t) => t.roleId));
    for (const [rid, h] of have) if (ours.has(rid) && !want.some((t) => t.roleId === rid)) unexpected.push({ flow, role: h.Name, have: `${h.Role} ${J(h.Permission)}` });
  }
  return { missing, wrong, unexpected };
}

async function main() {
  const next = NEXT_REF ? JSON.parse(execFileSync("git", ["show", `${NEXT_REF}:runs/promotion-governance/app-spec.json`], { cwd: ROOT, maxBuffer: 64 << 20 }).toString()) : JSON.parse(readFileSync(IR_PATH, "utf8"));
  const base = JSON.parse(execFileSync("git", ["show", `${BASE_REF}:runs/promotion-governance/app-spec.json`], { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
  const report = { mode: MODE + (OFFLINE ? " (offline)" : ""), startedAt: new Date().toISOString(), app: EXPECTED_APP, baseRef: BASE_REF, gap: GAP_MS, ok: false, steps: {} };
  const save = () => { report.finishedAt = new Date().toISOString(); report.pacing = pacing; if (MODE === "apply") writeFileSync(REPORT, JSON.stringify(report, null, 1) + "\n"); };
  try {
    if (!OFFLINE && APP !== EXPECTED_APP) throw new Error(`.env KF_APP_ID is ${APP}; this runner only targets ${EXPECTED_APP}`);
    // 1. IR gates
    const g = irGates(base, next);
    report.steps.irGates = { problems: g.problems, fieldAdds: g.fieldAdds, hides: g.hides, created: g.created, newGrants: g.newGrants.length, listOps: g.listOps.map((o) => ({ list: o.list, op: o.op, n: o.op === "create" ? o.items.length : o.add.length })) };
    say(`IR gates: ${g.problems.length} problem(s); ${g.created.length} new flow(s); ${g.fieldAdds.reduce((a, x) => a + x.fields.length, 0)} new field(s) on ${g.fieldAdds.length} flow(s); ${g.hides.reduce((a, x) => a + x.fields.length, 0)} P8 hide(s); ${g.newGrants.length} new grant(s); lists ${g.listOps.filter((o) => o.op === "create").length} new, ${g.listOps.filter((o) => o.op === "append").length} extended`);
    if (g.problems.length) throw new Error(`IR gates failed: ${g.problems.join("; ")}`);

    // 2. rebuild: base vs new; changed live flows must be exactly the field-add / hide flows, their base = manifest
    const idMap = readIdMap(), manifest = readManifest();
    const genToServer = { ...idMap.genToServer };
    for (const op of g.listOps) { op.gen = slugId(op.list); if (!genToServer[op.gen]) genToServer[op.gen] = op.gen; }
    for (const n of g.created) { const gen = slugId(n); if (!genToServer[gen]) genToServer[gen] = gen; }
    const aOld = artifactsOf(base), aNew = artifactsOf(next);
    const touched = new Set([...g.fieldAdds.map((x) => x.flow), ...g.hides.map((x) => x.flow)].map(slugId));
    const hideIds = Object.fromEntries(g.hides.map((h) => [slugId(h.flow), h.fields]));
    const changedFlows = [], baseMismatch = [], unexpected = [];
    for (const o of aOld.filter((a) => ["form", "process", "case"].includes(a.type) && a.blob)) {
      const a = aNew.find((x) => x.id === o.id);
      const oldB = remap(o.blob, idMap.genToServer), newB = remap(a.blob, genToServer);
      const cols = hideIds[o.id] ? applyHides(newB, hideIds[o.id]) : [];
      const hOld = blobHash(oldB), hNew = blobHash(newB);
      if (hOld === hNew) continue;
      if (!touched.has(o.id)) { unexpected.push(o.id); continue; }
      if (manifest[o.id] !== hOld && manifest[o.id] !== hNew) baseMismatch.push(`${o.id}: manifest ${manifest[o.id]} vs base rebuild ${hOld}`);
      changedFlows.push({ gen: o.id, server: idMap.genToServer[o.id] || o.id, family: o.type, oldB, newB, hNew, hideCols: cols, raw: a.blob });
    }
    report.steps.rebuild = { changed: changedFlows.map((c) => c.server), baseMismatch, unexpected, alreadyApplied: changedFlows.filter((c) => manifest[c.gen] === c.hNew).map((c) => c.server) };
    say(`rebuild: ${changedFlows.length} live flow(s) change (${changedFlows.map((c) => c.server).join(", ")}); ${report.steps.rebuild.alreadyApplied.length} already applied`);
    if (unexpected.length) throw new Error(`flows change that T1.1 does not touch: ${unexpected.join(", ")}`);
    if (baseMismatch.length) throw new Error(`the base IR (${BASE_REF}) does not rebuild to what is live: ${baseMismatch.join("; ")}`);
    const missingTouched = [...touched].filter((id) => !changedFlows.some((c) => c.gen === id));
    if (missingTouched.length) throw new Error(`flows with new fields do not change their blob: ${missingTouched.join(", ")}`);

    // 3. entity diff per changed flow (IsHidden allowed on the P8 columns only)
    for (const c of changedFlows) c.diff = entityDiff(c.oldB, c.newB, new Set(c.hideCols.map((col) => `${col}.IsHidden`)));
    report.steps.entityDiff = changedFlows.map((c) => ({ flow: c.server, added: c.diff.added.length, addedByKind: c.diff.added.reduce((m, id) => ((m[c.newB[id].Kind] = (m[c.newB[id].Kind] || 0) + 1), m), {}), changed: c.diff.changed.map((x) => `${x.kind} ${x.id}: ${[...x.keys.map((k) => `${k.key}+${k.add.length}`), ...x.sets.map((s) => `${s.key}=${J(s.value)}`)].join(", ")}`), refused: c.diff.refused }));
    for (const d of report.steps.entityDiff) say(`  ${d.flow.padEnd(24)} +${d.added} ${J(d.addedByKind)}; ${d.changed.join(" | ")}${d.refused.length ? "; REFUSED " + d.refused.join("; ") : ""}`);
    const refused = changedFlows.filter((c) => c.diff.refused.length);
    if (refused.length) throw new Error(`not append-only: ${refused.map((c) => `${c.server}: ${c.diff.refused.slice(0, 3).join("; ")}`).join(" | ")}`);

    // 4. the apply subset for the new flows must build to the same blobs as the full IR
    const sub = subsetIR(next, genToServer);
    const aSub = buildApp(normalizeIR({ ...structuredClone(sub), app: { ...(sub.app || {}), id: EXPECTED_APP } }), { pageMode: "none" }).artifacts;
    const subMismatch = [];
    for (const n of g.created) {
      const gen = slugId(n);
      const full = aNew.find((a) => a.id === gen), part = aSub.find((a) => a.id === gen);
      if (!full || !part) { subMismatch.push(`${gen}: not built`); continue; }
      if (blobHash(remap(full.blob, genToServer)) !== blobHash(remap(part.blob, genToServer))) subMismatch.push(gen);
      const hy = checkHygiene(remap(full.blob, genToServer)).filter((i) => i.level === "error");
      if (hy.length) subMismatch.push(`${gen}: hygiene ${J(hy.slice(0, 2))}`);
    }
    const subV = validateIR(normalizeIR({ ...structuredClone(sub), app: { ...(sub.app || {}), id: EXPECTED_APP } })).issues.filter((i) => i.level === "error" && !SUBSET_IGNORE.includes(i.code));
    for (const i of subV) subMismatch.push(`validateIR ${i.code}: ${i.msg}`);
    report.steps.subset = { flows: sub.forms.length, lists: sub.lists.length, mismatch: subMismatch };
    say(`subset: ${sub.forms.length} new flow(s) over ${sub.lists.length} list(s); blobs equal to the full build: ${subMismatch.length ? "NO " + subMismatch.join(", ") : "yes"}`);
    if (subMismatch.length) throw new Error(`subset build differs: ${subMismatch.join(", ")}`);
    if (OFFLINE) { report.ok = true; say("offline plan OK — no network used"); return 0; }

    // 5. pre-flight: every new flow / list name is free account-wide or already ours under the expected id
    const ex = await exploreAll();
    const pre = { flows: [], lists: [] };
    for (const n of g.created) {
      const gen = slugId(n), id = genToServer[gen];
      const hits = ex.filter((f) => f.Name === n);
      const foreign = hits.filter((f) => f._application_id !== APP || f._id !== id);
      if (foreign.length) throw new Error(`flow name "${n}" is used by ${foreign.map((f) => `${f._id}@${f._application_id}`).join(", ")}`);
      pre.flows.push({ name: n, id, state: hits.length ? "exists (ours)" : "free" });
    }
    for (const op of g.listOps.filter((o) => o.op === "create")) {
      const id = genToServer[op.gen];
      const foreign = ex.filter((f) => f.Name === op.list && (f._application_id !== APP || f._id !== id));
      if (foreign.length) throw new Error(`list name "${op.list}" is used by ${foreign.map((f) => `${f._id}@${f._application_id}`).join(", ")}`);
    }
    report.steps.preflight = pre;
    say(`pre-flight: ${pre.flows.filter((f) => f.state === "free").length} new flow name(s) free, ${pre.flows.filter((f) => f.state !== "free").length} already ours; ${g.listOps.filter((o) => o.op === "create").length} new list name(s) free or ours`);

    // 6. lists (= apply-delta): create the shell (id recorded), write the full item set, read back
    report.steps.lists = [];
    for (const op of g.listOps) {
      let listId = genToServer[op.gen];
      const row = { list: op.list, op: op.op, id: listId };
      report.steps.lists.push(row);
      const probe = await kf.call("GET", `/flow/2/{acc}/list/${listId}${Q()}`);
      const mine = probe.status === 200 && probe.body?._application_id === APP;
      if (probe.status === 200 && !mine) throw new Error(`list id ${listId} is owned by ${probe.body?._application_id}`);
      if (!mine && op.op !== "create") throw new Error(`list ${op.list} (${listId}) is not live in ${APP} (GET ${probe.status})`);
      if (!mine) {
        if (MODE !== "apply") { row.action = `would create, then write ${op.items.length} items`; continue; }
        const cr = await kf.call("POST", `/flow/2/{acc}/list/${Q()}`, { Name: op.list, Description: "" }, { retries: 0 });
        let id = cr.body?._id;
        if (!id) { const chk = await kf.call("GET", `/flow/2/{acc}/list/${listId}${Q()}`); if (chk.status === 200 && chk.body?._application_id === APP) id = listId; }
        if (!id) throw new Error(`list ${op.list} create failed: ${J(errOf(cr))}`);
        row.created = cr.status; row.id = listId = id;
        genToServer[op.gen] = id;
        const m = readIdMap(); m.genToServer[op.gen] = id; writeIdMap(m);
        if (id !== op.gen) say(`! list ${op.list}: server id ${id} (expected ${op.gen})`);
      }
      const live = itemNames((await kf.call("GET", `/flow/2/{acc}/list/${listId}/items${Q()}`)).body);
      row.liveBefore = live.length;
      const outside = live.filter((x) => !op.items.includes(x));
      if (outside.length) throw new Error(`list ${op.list}: live items outside the new set (${outside.join(", ")}); refusing a REPLACE`);
      if (eq([...live].sort(), [...op.items].sort())) row.action = "already";
      else if (MODE === "apply") {
        const put = await kf.call("POST", `/flow/2/{acc}/list/${listId}/items`, { ListItems: op.items }, { retries: 0 });
        const back = itemNames((await kf.call("GET", `/flow/2/{acc}/list/${listId}/items${Q()}`)).body);
        row.action = "written"; row.post = put.status; row.readBack = back.length;
        if (!eq([...back].sort(), [...op.items].sort())) throw new Error(`list ${op.list}: items did not read back (${back.length}/${op.items.length})`);
      } else row.action = `would write ${op.items.length} items (live ${live.length})`;
      row.ok = true;
      say(`list ${op.list} (${listId}): ${row.action}`);
    }
    // a server-chosen list id must reach every blob built from genToServer
    for (const c of changedFlows) { c.newB = remap(c.raw, genToServer); c.hideCols = hideIds[c.gen] ? applyHides(c.newB, hideIds[c.gen]) : []; c.diff = entityDiff(c.oldB, c.newB, new Set(c.hideCols.map((col) => `${col}.IsHidden`))); c.hNew = blobHash(c.newB); }

    // 7. new flows through the engine (apply-ir.mjs guard), then read back
    const newRows = [];
    report.steps.newFlows = newRows;
    if (MODE === "apply") {
      const bk = join(STATE, "backups"); mkdirSync(bk, { recursive: true });
      const stamp = Date.now();
      copyFileSync(idMapFile, join(bk, `t11-id-map-${stamp}.json`)); copyFileSync(manifestFile, join(bk, `t11-apply-state-${stamp}.json`));
      const before = { ids: readIdMap(), manifest: readManifest() };
      const listIds = new Set(Object.values(readIdMap().genToServer));
      const res = await applyInto(subsetIR(next, genToServer), { stateDir: STATE, allowRolePut: false, skipListItems: listIds, ignore: SUBSET_IGNORE });
      // keep every prior id / hash (the engine rewrites both files); then re-pretty-print them
      const ids = readIdMap(), man = readManifest();
      ids.genToServer = { ...before.ids.genToServer, ...ids.genToServer }; ids.app = before.ids.app;
      writeIdMap(ids); writeManifest({ ...before.manifest, ...man });
      Object.assign(genToServer, ids.genToServer);
      report.steps.engine = res.report ? { created: res.report.created, published: res.report.published, skipped: res.report.skipped, errors: res.report.errors, blocked: res.report.blocked, warnings: res.report.validationWarnings } : { validation: res.validation };
      say(`engine: created ${res.report?.created?.length ?? 0}, published ${res.report?.published?.length ?? 0}, skipped ${res.report?.skipped?.length ?? 0}, errors ${res.report?.errors?.length ?? "n/a"}, blocked ${res.report?.blocked?.length ?? 0}`);
      if (!res.ok) throw new Error(`engine apply failed: ${J(res.report?.errors || res.validation?.errors).slice(0, 400)}`);
    }
    for (const n of g.created) {
      const gen = slugId(n), id = genToServer[gen] || gen;
      const row = { name: n, id };
      newRows.push(row);
      const fl = await kf.call("GET", `/flow/2/{acc}/form/${id}${Q()}`);
      row.get = fl.status;
      if (fl.status !== 200) { if (MODE === "apply") throw new Error(`${n} (${id}): not readable after apply (${fl.status})`); row.action = "would create"; continue; }
      if (fl.body?._application_id !== APP || fl.body?.Name !== n) throw new Error(`${id}: owned by ${fl.body?._application_id} named ${fl.body?.Name}`);
      row.status = fl.body?.Status;
      const df = await draftFields("form", id);
      const want = next.forms.find((f) => f.name === n).fields;
      const problems = [];
      for (const w of want) {
        const h = df.fields.find((x) => x.id === w.id);
        if (!h) { problems.push(`${w.id} missing`); continue; }
        if (h.type !== w.type) problems.push(`${w.id} type ${h.type}`);
        if (w.referredList && h.list !== (genToServer[slugId(w.referredList)] || slugId(w.referredList))) problems.push(`${w.id} list ${h.list}`);
        if (w.ref && h.ref !== (genToServer[slugId(w.ref)] || slugId(w.ref))) problems.push(`${w.id} ref ${h.ref}`);
      }
      const rf = await kf.call("GET", `/form/2/{acc}/${id}/fields${Q()}`);
      const resolved = new Set(rows(rf.body).map((f) => f?.Id ?? f?._id ?? f?.id).filter(Boolean));
      row.fields = df.fields.length; row.resolvedFields = rf.status === 200 ? want.filter((w) => resolved.has(w.id)).length : `GET fields ${rf.status}`;
      row.problems = problems; row.ok = !problems.length;
      row.fieldList = df.fields;
      say(`flow ${id}: ${row.status}, ${row.fields} fields in draft, ${row.resolvedFields}/${want.length} resolved${problems.length ? ", PROBLEMS " + problems.join("; ") : ""}`);
      if (problems.length && MODE === "apply") throw new Error(`${id}: read-back ${problems.join("; ")}`);
    }

    // 8. existing flows: GET draft → backup → merge (+ IsHidden) → hygiene → PUT → publish → read back
    report.steps.flows = [];
    for (const c of changedFlows) {
      const row = { flow: c.server };
      report.steps.flows.push(row);
      const draftPath = `/metadata/2/{acc}/form/${c.server}/draft`;
      const d = await kf.call("GET", draftPath);
      if (d.status !== 200 || !d.body?.Root) throw new Error(`${c.server}: draft unreadable ${J(errOf(d))}`);
      const live = d.body;
      if (MODE === "apply") { const bk = join(STATE, "backups"); mkdirSync(bk, { recursive: true }); writeFileSync(join(bk, `t11-backup-${c.server}-${Date.now()}.json`), J(live)); }
      const { merged, conflicts, dangling } = merge3(c.diff, c.newB, live);
      row.conflicts = conflicts; row.dangling = dangling;
      if (conflicts.length || dangling.length) throw new Error(`${c.server}: merge conflicts ${J(conflicts.slice(0, 3))} dangling ${J(dangling.slice(0, 3))}`);
      const hyg = checkHygiene(merged).filter((i) => i.level === "error");
      row.hygiene = hyg.map((i) => i.code || i.msg);
      if (hyg.length) throw new Error(`${c.server}: hygiene ${J(row.hygiene.slice(0, 3))}`);
      const newFieldIds = c.diff.added.filter((id) => c.newB[id]?.Kind === "Field");
      row.newFields = newFieldIds; row.hidden = hideIds[c.gen] || [];
      const already = eq(merged, live);
      row.draft = already ? "already merged" : MODE === "apply" ? "put" : `would PUT (+${c.diff.added.length} entities${row.hidden.length ? `, hide ${row.hidden.join(", ")}` : ""})`;
      if (MODE !== "apply") { say(`flow ${c.server}: ${row.draft}; new fields ${newFieldIds.join(", ")}`); continue; }
      if (!already) {
        const put = await kf.call("PUT", draftPath, merged, { retries: 0 });
        row.put = put.status;
        if (put.status >= 300) throw new Error(`${c.server}: draft PUT ${J(errOf(put))}`);
      }
      const pub = await kf.call("POST", `/metadata/2/{acc}/form/${c.server}/publish`, {}, { retries: 0 });
      row.publish = pub.status;
      if (pub.status >= 300) throw new Error(`${c.server}: publish ${J(errOf(pub))}`);
      const df = await draftFields("form", c.server);
      const missing = c.diff.added.filter((id) => !(id in df.draft));
      const notHidden = row.hidden.filter((id) => !df.fields.find((f) => f.id === id)?.hidden);
      row.readBack = { entitiesMissing: missing.length, fieldsInModel: newFieldIds.filter((f) => df.inModel.includes(f)).length, of: newFieldIds.length, hidden: row.hidden.length - notHidden.length };
      const rf = await kf.call("GET", `/form/2/{acc}/${c.server}/fields${Q()}`);
      const resolved = new Set(rows(rf.body).map((f) => f?.Id ?? f?._id ?? f?.id).filter(Boolean));
      row.readBack.resolvedFields = rf.status === 200 ? newFieldIds.filter((f) => resolved.has(f)).length : `GET fields ${rf.status}`;
      row.fieldList = df.fields;
      if (missing.length || row.readBack.fieldsInModel !== newFieldIds.length || notHidden.length) throw new Error(`${c.server}: read-back missing ${missing.length} entities / ${newFieldIds.length - row.readBack.fieldsInModel} fields / not hidden ${notHidden.join(",")}`);
      const m = readManifest(); m[c.gen] = c.hNew; writeManifest(m);
      row.ok = true;
      say(`flow ${c.server}: draft ${row.put ?? "unchanged"}, publish ${pub.status}, new fields ${row.readBack.fieldsInModel}/${newFieldIds.length} in model, ${row.readBack.resolvedFields} resolved, hidden ${row.readBack.hidden}/${row.hidden.length}`);
    }

    // 9. grants on the new flows: read members, grant only the missing ones (sequential), audit again
    const rl = await kf.call("GET", `/app_role/2/{acc}/list${Q()}&page_size=200&page_number=1`);
    const roleIds = Object.fromEntries(rows(rl.body).map((r) => [r.Name, r._id]));
    const targets = g.newGrants.map((p) => {
      const gr = flowGrant("Form", { editable: (p.level || "Editable") !== "ReadOnly", admin: false });
      return { role: p.role, model: p.model, level: p.level, roleId: roleIds[p.role], flow: genToServer[slugId(p.model)] || slugId(p.model), family: gr.family, Role: gr.role, Permission: gr.permission };
    });
    const noRole = targets.filter((t) => !t.roleId).map((t) => t.role);
    if (noRole.length) throw new Error(`roles not found: ${[...new Set(noRole)].join(", ")}`);
    const live = new Set(newRows.filter((r) => r.get === 200).map((r) => r.id));
    const liveTargets = targets.filter((t) => live.has(t.flow));
    let audit = liveTargets.length ? await auditMembers(liveTargets) : { missing: targets, wrong: [], unexpected: [] };
    report.steps.grants = { planned: targets.length, missingBefore: audit.missing.length, wrongBefore: audit.wrong.length };
    say(`grants: ${targets.length} planned; ${audit.missing.length} missing, ${audit.wrong.length} wrong before`);
    if (MODE === "apply") {
      const todo = targets.filter((t) => audit.missing.some((m) => m.role === t.role && m.model === t.model) || audit.wrong.some((w) => w.role === t.role && w.model === t.model));
      const results = [];
      for (const [i, t] of todo.entries()) {
        const r = await grantOne(t); results.push(r);
        if (!r.ok || (i + 1) % 20 === 0) say(`grant ${i + 1}/${todo.length} ${t.role} -> ${t.model}: member ${r.member}${r.ok ? "" : " FAILED " + J(r)}`);
      }
      report.steps.grants.written = results.length; report.steps.grants.failed = results.filter((r) => !r.ok);
      audit = await auditMembers(targets);
      report.steps.grants.after = { missing: audit.missing.map((t) => `${t.role} -> ${t.model}`), wrong: audit.wrong, unexpected: audit.unexpected };
      say(`grant audit: ${targets.length - audit.missing.length - audit.wrong.length}/${targets.length} as planned; ${audit.unexpected.length} unexpected`);
      if (audit.missing.length || audit.wrong.length) throw new Error(`grant audit: ${audit.missing.length} missing, ${audit.wrong.length} wrong`);
    }

    // 10. result state (ids for the app mapping)
    if (MODE === "apply") {
      const lists = Object.fromEntries(next.lists.filter((l) => g.listOps.some((o) => o.list === l.name)).map((l) => [l.name, genToServer[slugId(l.name)] || slugId(l.name)]));
      const result = {
        at: new Date().toISOString(), app: APP, ir: "runs/promotion-governance/app-spec.json",
        newFlows: Object.fromEntries(newRows.map((r) => [r.name, { id: r.id, status: r.status, fields: r.fieldList }])),
        changedFlows: Object.fromEntries(report.steps.flows.map((r) => [r.flow, { newFields: r.newFields, hidden: r.hidden, fields: r.fieldList }])),
        lists,
      };
      writeFileSync(RESULT, JSON.stringify(result, null, 1) + "\n");
    }
    report.ok = true;
    say(`${MODE === "apply" ? "applied" : "dry run"} OK — ${pacing.requests} request(s), ${pacing.held429} held 429(s)`);
  } catch (e) {
    report.error = String(e.message || e);
    console.error(`FAILED: ${report.error}`);
  } finally { save(); }
  return report.ok ? 0 : 1;
}
export { irGates, applyHides, entityDiff, merge3, subsetIR, artifactsOf, remap, blobHash, slugId };
if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(await main().catch((e) => { console.error(`FAILED: ${e.stack || e}`); return 1; }));
