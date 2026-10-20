#!/usr/bin/env node
// Rebase T4.1/T5.1 live runner for the Phase 4 and 5 IR (tooling/kf/rebase-t45-ir.mjs → app-spec.json) on
// Promotion_Management_POC_A00: 11 new lists, 7 new flows (processes PG Change Request, PG Trade Agreement, PG Rebate
// Settlement; dataforms PG Agreement Element, PG Agreement Term, PG Agreement Annexure, PG Rebate Accrual) created
// through the engine, the dates-only revise gate on 7 PG Trade Activity conditions (D127), and new grant rows. No other
// live flow, field, list item or grant is touched (additive only). Modelled on apply-rebase-t35.mjs.
//
// usage
//   node tooling/kf/apply-rebase-t45.mjs --offline   offline plan only, no network (with --report: → apply-rebase-t45-offline-report.json)
//   node tooling/kf/apply-rebase-t45.mjs             DRY RUN (default): the offline plan, then read-only GETs only
//                                                    (every non-GET is refused in-process); report → apply-rebase-t45-report.json
//   node tooling/kf/apply-rebase-t45.mjs --apply     write (the controller, at the gate), then read everything back
//   options  --gap <ms> request spacing for every request of the process (default 2000, never < 1500)
//
// Order and gates (any failure stops; nothing is ever deleted; every write is read back):
//   0. offline plan, 0 problems: the IR patch is complete; IR gates (every live flow, list and grant unchanged; new flows
//      exactly the T4.1/T5.1 set; new lists exactly NEW_LISTS; new grant rows exactly GRANT_ADDS, never Delete); engine
//      validation; every live flow rebuilds to the same blob; the three process graphs pass their checks; the Phase 4
//      permission audit (D126); per new flow the subset build (what the engine creates, references to live flows by
//      server id, ext and text repair applied as in the engine's own draft PUT) equals the full build
//   1. roles: the 8 IR roles are live (the engine reuses them by name; a missing one stops the run: never created)
//   2. lists: the 11 new lists created and written, each read back
//   3. the 7 new flows through the engine (apply-ir.mjs guard: no role PUT, no page / nav / app publish; list items the
//      runner wrote are not re-posted). The engine's draft PUT runs `extFor`: the text the gen-id remap corrupts
//      (bare-word role ids, e.g. "Returned by principal") is restored and the workflow-ext graph applied, so the first
//      publish carries the whole graph
//   4. per process: read back; ext + repair re-applied only if the live draft lacks them (backup, PUT); fixStepPerms;
//      explicit publish; PublishedAt after the run start; graph checks on the live draft; step-permission read-back
//      (back-refs = permissions, no unfixed function, no Boolean comparison, no Mandatory)
//   5. per dataform: read back (every field; text repaired if corrupted: backup, PUT, publish, re-read clean)
//   5b. PG Trade Activity, the dates-only revise gate (D127): on the LIVE draft, setCondition on the 7 gated steps only
//      (every other condition must already equal the IR: drift stops the run), function categories re-homed, backup,
//      PUT, fixStepPerms, explicit publish, PublishedAt after the run start, every condition read back equal to the IR
//   6. grants: new rows through the member batch, then audited
//   7. dry run only: every new flow and list name free account-wide (applyIR PASS 1 adopts a same-named flow)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import * as T21 from "./rebase-t21-ir.mjs";
import * as T31 from "./rebase-t31-ir.mjs";
import * as T45 from "./rebase-t45-ir.mjs";
import { blobHash, remap, KNOWN_WARNINGS } from "./apply-rebase-t21.mjs";
import { repairText } from "./apply-rebase-t35.mjs";
import { applyExt, setCondition, fixFunctionCategories, linkPermissions } from "./workflow-ext.mjs";
import { fixComparisonCategory } from "./patch-comparisons.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { flowGrant } = await import(join(ROOT, "engine", "client.mjs"));
const { normalizeIR, buildApp } = await import(join(ROOT, "engine", "builders.mjs"));
const { validateIR } = await import(join(ROOT, "engine", "ir.mjs"));
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const APPLY = args.includes("--apply"), OFFLINE = args.includes("--offline");
if (APPLY && OFFLINE) { console.error("--offline is a plan only; it cannot be combined with --apply"); process.exit(2); }
const GAP_MS = Math.max(1500, Number(flag("--gap") || 2000));
const IR_PATH = resolve(join(ROOT, "runs/promotion-governance/app-spec.json"));
const STATE = resolve(join(ROOT, "runs/promotion-governance/apply-state"));
const REPORT = resolve(join(ROOT, `runs/promotion-governance/${OFFLINE ? "apply-rebase-t45-offline-report.json" : "apply-rebase-t45-report.json"}`));
export const BASE_REF = T45.BASE_REF;
const { slugId, PROCESSES, NEW_FLOW_NAMES } = T45;
const SUBSET_IGNORE = ["NO_WORKFLOW", "REF_TARGET_MISSING", "WORKFLOW_MISSED"];
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (x) => JSON.stringify(x);
const eq = (a, b) => J(a) === J(b);
const rows = (b) => (Array.isArray(b) ? b : b?.Data ?? b?.data ?? []);
const errOf = (r) => ({ status: r?.status, body: typeof r?.body === "string" ? r.body.slice(0, 300) : J(r?.body).slice(0, 300) });
const itemNames = (b) => rows(b).map((x) => (typeof x === "string" ? x : x?.Name ?? x?.Value)).filter(Boolean);
const git = (ref, path) => execFileSync("git", ["show", `${ref}:${path}`], { cwd: ROOT, maxBuffer: 64 << 20 }).toString();
const readJson = (f) => JSON.parse(readFileSync(f, "utf8"));
const writeJson = (f, v) => writeFileSync(f, JSON.stringify(v, null, 1) + "\n");
const familyOf = (form) => (form.flowType === "Process" ? "process" : "form");
/** Server ids of role gen ids made from bare words ("principal", "approver", "executive"): the engine's text remap
 *  swaps those words inside names and descriptions (T3.5 fix-1). */
export const wordIdsOf = (genToServer) => Object.entries(genToServer).filter(([k, v]) => k && v && k !== v && /^[a-z][a-z_ ]*$/i.test(k) && !/_A\d\d$/.test(k)).map(([, v]) => v);

// ── IR gates ─────────────────────────────────────────────────────────────────────────────────────────────────
/** PG Trade Activity may change only in the 7 gated step conditions, each exactly the T2.1 condition AND the gate. */
export function taGateGate(bf, nf) {
  const problems = [];
  const strip = (f) => { const x = structuredClone(f); for (const s of x.workflow.steps) if (T45.REVISE_GATE_STEPS.includes(s.stage_code)) delete s.condition; return x; };
  if (!eq(strip(bf), strip(nf))) problems.push(`${bf.name}: changed beyond the revise-gate conditions`);
  for (const code of T45.REVISE_GATE_STEPS) {
    const b = bf.workflow.steps.find((s) => s.stage_code === code), n = nf.workflow.steps.find((s) => s.stage_code === code);
    if (n?.condition !== T45.gatedCondition(code) || !n.condition.startsWith(`AND(${b.condition}, `)) problems.push(`${code}: condition is not the live condition AND the revise gate`);
  }
  return problems;
}
export function irGates(base, next) {
  const problems = [];
  const roleNames = (ir) => (ir.roles || []).map((r) => r.name ?? r);
  if (!eq(roleNames(base), roleNames(next))) problems.push("roles changed");
  for (const bf of base.forms) {
    const nf = next.forms.find((f) => f.name === bf.name);
    if (!nf) problems.push(`${bf.name}: flow removed`);
    else if (bf.name === T21.FLOW) problems.push(...taGateGate(bf, nf));
    else if (!eq(bf, nf)) problems.push(`${bf.name}: changed (T4.1/T5.1 change no live flow)`);
  }
  const created = next.forms.filter((f) => !base.forms.some((b) => b.name === f.name));
  if (!eq(created.map((f) => f.name), NEW_FLOW_NAMES)) problems.push(`new flows ${J(created.map((f) => f.name))}, expected ${J(NEW_FLOW_NAMES)}`);
  const want = T45.newForms();
  for (const f of created) {
    const w = want.find((x) => x.name === f.name);
    if (!w || !eq(f, w)) problems.push(`${f.name}: not the planned definition`);
    if (!/^PG /.test(f.name)) problems.push(`${f.name}: not "PG " prefixed`);
    const req = f.fields.filter((x) => x.required).map((x) => x.id);
    if (req.length !== 1 || req[0] !== f.fields[0].id || f.fields[0].type !== "Text") problems.push(`${f.name}: only the title (first, Text) may be required (${req.join(", ")})`);
    if (f.fields.some((x) => x.formula || x.type === "SequenceNumber" || x.native_hidden)) problems.push(`${f.name}: a computed, sequence or hidden field`);
    if (f.description.length > 250) problems.push(`${f.name}: description over 250 characters (Kissflow answers 413)`);
  }
  // lists: live lists unchanged, new lists exactly NEW_LISTS
  for (const bl of base.lists) { const nl = next.lists.find((l) => l.name === bl.name); if (!nl) problems.push(`list ${bl.name} removed`); else if (!eq(bl.items, nl.items)) problems.push(`list ${bl.name} changed`); }
  const newLists = next.lists.filter((l) => !base.lists.some((b) => b.name === l.name));
  if (!eq(newLists.map((l) => [l.name, l.items]), T45.NEW_LISTS)) problems.push(`new lists are not exactly NEW_LISTS (${newLists.map((l) => l.name).join(", ")})`);
  for (const [, items] of T45.NEW_LISTS) for (const i of items) if (/[%&]/.test(i)) problems.push(`list item "${i}" uses % or & (D130)`);
  // grants: base rows unchanged, new rows exactly GRANT_ADDS, never Delete, never above Editable
  const key = (p) => `${p.role}::${p.model}`;
  const nextPerm = new Map(next.permissions.map((p) => [key(p), p]));
  if (next.permissions.length !== base.permissions.length + T45.GRANT_ADDS.length) problems.push(`grant count ${base.permissions.length} → ${next.permissions.length} (expected +${T45.GRANT_ADDS.length})`);
  for (const p of base.permissions) { const n = nextPerm.get(key(p)); if (!n) problems.push(`grant ${key(p)} removed`); else if (!eq(n, p)) problems.push(`grant ${key(p)} changed`); }
  for (const g of T45.GRANT_ADDS) { const n = nextPerm.get(key(g)); if (!n || n.level !== g.level || n.scope !== g.scope) problems.push(`grant ${key(g)} not as planned`); }
  for (const p of next.permissions) {
    if (/Delete/i.test(J(p.level)) || (p.actions || []).some((a) => /Delete/i.test(a))) problems.push(`grant ${key(p)} carries Delete`);
    if (!["Editable", "ReadOnly"].includes(p.level)) problems.push(`grant ${key(p)} level ${p.level}`);
  }
  return problems;
}

// ── the subset the engine creates (references to live flows by server id; roles reused by name) ──────────────
export function subsetIR(next, genToServer) {
  const created = new Set(NEW_FLOW_NAMES);
  const forms = next.forms.filter((f) => created.has(f.name)).map((f) => ({
    ...structuredClone(f),
    fields: f.fields.map((x) => (x.type === "Reference" && x.ref && !created.has(x.ref) ? { ...structuredClone(x), ref: genToServer[slugId(x.ref)] || slugId(x.ref) } : structuredClone(x))),
  }));
  const used = new Set(forms.flatMap((f) => f.fields.map((x) => x.referredList).filter(Boolean)));
  const actors = new Set(forms.flatMap((f) => (f.workflow?.steps || []).map((s) => s.actor).filter(Boolean)));
  return { app: next.app, roles: (next.roles || []).filter((r) => actors.has(r.name ?? r)), lists: next.lists.filter((l) => used.has(l.name)), forms, permissions: [], pages: [], automations: [] };
}
const subsetBuild = (sub) => buildApp(normalizeIR({ ...structuredClone(sub), app: { ...(sub.app || {}), id: T45.APP_ID } }), { pageMode: "none" }).artifacts;

/** The engine draft-PUT hook (apply-ir.mjs draftTransform): picks the new flow by the model's Name, restores the text
 *  the gen-id remap corrupted from the raw build (keyed by the server ids the draft carries) and returns the
 *  workflow-ext spec for a process (null for a dataform or any other flow). */
export function makeExtFor({ next, rawOf, genToServer }) {
  const forms = new Map(next.forms.filter((f) => NEW_FLOW_NAMES.includes(f.name)).map((f) => [f.name, f]));
  // a reference to a LIVE flow: the subset does not carry that flow, so the engine types its QueryDefinition "Form";
  // a wrong type breaks the reference at runtime (engine R15). The real type by server id:
  const typeByServer = Object.fromEntries(next.forms.map((f) => [genToServer[slugId(f.name)] || slugId(f.name), /^process$/i.test(f.flowType) ? "Process" : /^(board|case)$/i.test(f.flowType) ? "Case" : "Form"]));
  const repaired = {};
  const fn = (blob) => {
    const f = forms.get(blob?.[blob.Root]?.Name);
    if (!f) return null;
    const gen = slugId(f.name);
    const rawByServer = Object.fromEntries(Object.entries(rawOf(gen)).map(([k, v]) => [k === gen ? blob.Root : genToServer[k] || k, v]));
    const fixed = repairText(blob, rawByServer, wordIdsOf(genToServer));
    for (const [id, e] of Object.entries(blob)) {
      if (e?.Kind !== "QueryDefinition" || e.FlowType === "User") continue;
      const want = typeByServer[e.LHSModel];
      if (want && e.FlowType !== want) { e.FlowType = want; fixed.push(`${id}.FlowType`); }
    }
    repaired[f.name] = [...new Set([...(repaired[f.name] || []), ...fixed])];
    return PROCESSES.includes(f.name) ? T45.extOf(f) : null;
  };
  fn.repaired = repaired;
  return fn;
}

/** The revise gate on a (live) PG Trade Activity draft: setCondition on each gated step whose condition differs from
 *  the IR; every other step's condition must already equal the IR (drift otherwise). Pure on a clone. */
export function planTaGate(live, taForm) {
  const blob = structuredClone(live), changed = [], drift = [];
  const acts = Object.values(blob).filter((a) => a?.Kind === "Activity");
  const condOf = (a) => blob[(a?.["Activity::Expression"] || [])[0]]?.ExpressionStr;
  for (const s of T21.flatSteps(taForm.workflow.steps).slice(1, -1)) {
    const a = acts.find((x) => x.Name === s.name);
    if (!a) { drift.push(`${s.stage_code}: step "${s.name}" not in the draft`); continue; }
    if (condOf(a) === s.condition) continue;
    if (!T45.REVISE_GATE_STEPS.includes(s.stage_code)) { drift.push(`${s.stage_code}: live condition ${condOf(a)} ≠ IR`); continue; }
    if (condOf(a) !== T21.flatSteps(T21.tradeActivitySteps()).find((x) => x.stage_code === s.stage_code).condition) { drift.push(`${s.stage_code}: live condition is neither the T2.1 one nor the gated one`); continue; }
    setCondition(blob, s.name, s.condition);
    changed.push(s.stage_code);
  }
  fixFunctionCategories(blob); fixComparisonCategory(blob); linkPermissions(blob);
  // nothing else moves: entities outside the gated steps' expressions and nodes are byte-equal
  const gatedActs = new Set(acts.filter((a) => changed.includes(T21.flatSteps(taForm.workflow.steps).find((s) => s.name === a.Name)?.stage_code)).map((a) => a.Id));
  const exprOf = (b) => new Set(Object.values(b).filter((e) => e?.Kind === "Expression" && gatedActs.has(e.Activity)).map((e) => e.Id));
  const nodesUnder = (b, ids) => { const out = new Set(); const walk = (id) => { if (!b[id] || out.has(id)) return; out.add(id); for (const k of b[id]["Node::Node"] || []) walk(k); }; for (const x of ids) for (const nid of b[x]?.["Expression::Node"] || []) walk(nid); return out; };
  const skip = new Set([...exprOf(live), ...exprOf(blob), ...nodesUnder(live, exprOf(live)), ...nodesUnder(blob, exprOf(blob)), ...gatedActs]);
  const otherUnchanged = Object.keys({ ...live, ...blob }).every((k) => skip.has(k) || J(live[k]) === J(blob[k]));
  return { blob, changed, drift, otherUnchanged };
}

// ── the offline plan (also the first half of the dry run and of --apply) ─────────────────────────────────────
export function offlinePlan({ base, next, idMap }) {
  const out = { problems: [] };
  const pending = T45.patchSpec(structuredClone(next));
  if (pending.length) out.problems.push(`app-spec.json is not fully patched (${pending.length} change(s) pending): run node tooling/kf/rebase-t45-ir.mjs --write`);
  out.irGates = irGates(base, next);
  out.problems.push(...out.irGates.map((p) => `IR: ${p}`));
  const v = validateIR(normalizeIR({ ...structuredClone(next), automations: [], pages: [], app: { ...next.app, id: T45.APP_ID } }));
  const errs = v.issues.filter((i) => i.level === "error"), warns = v.issues.filter((i) => i.level !== "error");
  const known = warns.filter((w) => KNOWN_WARNINGS.some((k) => k.code === w.code && k.re.test(w.msg)));
  out.validate = { errors: errs.map((i) => `${i.code}: ${i.msg}`), warnings: warns.length, knownFalsePositives: known.length, otherWarnings: warns.filter((w) => !known.includes(w)).map((i) => `${i.code}: ${i.msg}`) };
  const newRe = new RegExp(`(${NEW_FLOW_NAMES.join("|")})\\b`);
  out.problems.push(...out.validate.errors.map((e) => `validateIR ${e}`), ...out.validate.otherWarnings.filter((w) => newRe.test(w)).map((w) => `validateIR warning ${w}`));
  // builds: base and next through the same path; new list and flow ids map to themselves until the apply knows them
  const genToServer = { ...idMap.genToServer };
  for (const [n] of T45.NEW_LISTS) if (!genToServer[slugId(n)]) genToServer[slugId(n)] = slugId(n);
  for (const n of NEW_FLOW_NAMES) if (!genToServer[slugId(n)]) genToServer[slugId(n)] = slugId(n);
  // both through the T3.1 path (engine + display names + the trade-activity and deduction workflow-ext passes)
  const aOld = T31.buildAll(base).artifacts;
  const built = T45.buildAll(next);
  const unexpected = [];
  for (const o of aOld.filter((a) => ["form", "process", "case"].includes(a.type) && a.blob && a.id !== T21.FLOW_ID)) {
    const n = built.artifacts.find((x) => x.id === o.id);
    if (!n || blobHash(remap(o.blob, idMap.genToServer)) !== blobHash(remap(n.blob, genToServer))) unexpected.push(o.id);
  }
  out.liveFlowsUnchanged = unexpected.length === 0;
  if (unexpected.length) out.problems.push(`live flows change their blob: ${unexpected.join(", ")}`);
  const rawOf = (id) => built.artifacts.find((a) => a.id === id).blob;
  // graphs and the Phase 4 audit
  out.graphs = {};
  for (const n of PROCESSES) {
    const form = next.forms.find((f) => f.name === n);
    const p = T45.checkProcessGraph(built.procs[n].blob, form);
    const kinds = {};
    for (const e of Object.values(built.procs[n].blob)) if (e?.Kind) kinds[e.Kind] = (kinds[e.Kind] || 0) + 1;
    out.graphs[n] = { steps: form.workflow.steps.length, tasks: form.workflow.steps.length - 2, gotos: (form.workflow.gotos || []).length, fields: kinds.Field, bytes: J(built.procs[n].blob).length, ext: { functionsRehomed: built.extLogs[n].functionsRehomed, comparisonsRehomed: built.extLogs[n].comparisonsRehomed, permissionBackrefs: built.extLogs[n].permissionBackrefs }, problems: p };
    out.problems.push(...p.map((x) => `${n} graph: ${x}`));
  }
  out.phase4Audit = T45.auditPhase4(next, built);
  // PG Trade Activity: the revise gate applied the way the apply will (setCondition on the live stand-in = the base build)
  const taForm = next.forms.find((f) => f.name === T21.FLOW);
  const taRaw = aOld.find((a) => a.id === T21.FLOW_ID).blob;
  const taLive = remap(taRaw, idMap.genToServer);
  repairText(taLive, taRaw, wordIdsOf(idMap.genToServer)); // live carries the step names T2.5 restored after the remap
  const tp = planTaGate(taLive, taForm);
  out.taGate = { changed: tp.changed, drift: tp.drift, graph: T21.checkGraph(tp.blob, taForm), nextGraph: T21.checkGraph(built.ta.blob, taForm), otherTaEntitiesUnchanged: tp.otherUnchanged };
  out.problems.push(...tp.drift.map((x) => `PG Trade Activity drift: ${x}`), ...out.taGate.graph.map((x) => `PG Trade Activity (patched) graph: ${x}`), ...out.taGate.nextGraph.map((x) => `PG Trade Activity (IR) graph: ${x}`));
  if (tp.changed.length !== T45.REVISE_GATE_STEPS.length) out.problems.push(`PG Trade Activity: ${tp.changed.length} condition(s) to patch, expected ${T45.REVISE_GATE_STEPS.length}`);
  if (!tp.otherUnchanged) out.problems.push("PG Trade Activity: the gate patch touches more than the gated steps' conditions");
  out.problems.push(...out.phase4Audit.map((x) => `Phase 4 audit: ${x}`));
  // per new flow: the subset build through the engine's own draft-PUT path (remap, then extFor) equals the full build
  // (ext on the raw build, remap, repair); what the remap corrupts is listed (extFor repairs it inside the PUT)
  const wordIds = wordIdsOf(genToServer);
  const sub = subsetIR(next, genToServer);
  const subArts = subsetBuild(sub);
  const extFor = makeExtFor({ next, rawOf, genToServer });
  out.newFlows = {};
  for (const n of NEW_FLOW_NAMES) {
    const id = slugId(n);
    const full = remap(rawOf(id), genToServer);
    const fullRepaired = repairText(full, rawOf(id), wordIds);
    const sa = subArts.find((a) => a.id === id);
    const subBlob = sa ? remap(sa.blob, genToServer) : null;
    const spec = subBlob ? extFor(subBlob) : null;
    const corrupted = extFor.repaired[n] || [];
    if (spec) applyExt(subBlob, spec);
    out.newFlows[id] = { name: n, type: familyOf(next.forms.find((f) => f.name === n)), fields: next.forms.find((f) => f.name === n).fields.length, subsetEqualsFull: !!subBlob && blobHash(subBlob) === blobHash(full), remapCorrupts: corrupted, repairedInFull: fullRepaired };
    if (!out.newFlows[id].subsetEqualsFull) out.problems.push(`${id}: the subset build (engine path) differs from the full build`);
  }
  out.subset = { forms: sub.forms.length, roles: sub.roles.map((r) => r.name ?? r), lists: sub.lists.map((l) => l.name) };
  const unknownRoles = out.subset.roles.filter((r) => !(base.roles || []).some((x) => (x.name ?? x) === r));
  if (unknownRoles.length) out.problems.push(`subset roles not live: ${unknownRoles.join(", ")}`);
  // grants planned
  out.grants = T45.GRANT_ADDS.map((g) => {
    const form = next.forms.find((f) => f.name === g.model);
    const gr = flowGrant(form.flowType, { editable: g.level !== "ReadOnly", admin: false });
    return { role: g.role, model: g.model, flow: slugId(g.model), level: g.level, family: gr.family, memberRole: gr.role, permission: gr.permission };
  });
  return { ...out, genToServer, rawOf, built };
}

// ── network: pacing for EVERY request of this process; the dry run refuses any non-GET ───────────────────────
const pacing = { requests: 0, writes: 0, held429: 0 };
function installPacing() {
  const realFetch = globalThis.fetch;
  let nextStart = 0, chain = Promise.resolve();
  globalThis.fetch = async (url, init) => {
    const method = String(init?.method || "GET").toUpperCase();
    if (!APPLY && method !== "GET") throw new Error(`dry run refuses ${method} ${String(url).replace(/\/\/[^/]+/, "//<host>")}`);
    for (let attempt = 0; ; attempt++) {
      const slot = chain.then(async () => { const w = nextStart - Date.now(); if (w > 0) await sleep(w); nextStart = Date.now() + GAP_MS; });
      chain = slot.catch(() => {});
      await slot;
      pacing.requests++;
      if (method !== "GET") pacing.writes++;
      const res = await realFetch(url, init);
      if (res.status !== 429 || attempt >= 6) return res;
      pacing.held429++;
      const hold = Math.min(300000, 60000 * (attempt + 1));
      console.error(`   ! 429: holding ${hold / 1000}s, then re-sending (attempt ${attempt + 1}/6)`);
      nextStart = Math.max(nextStart, Date.now() + hold);
    }
  };
}

async function online(plan, next, report) {
  installPacing();
  const kf = (await import("./client.mjs")).client();
  const APP = kf.app;
  if (APP !== T45.APP_ID) throw new Error(`.env KF_APP_ID is ${APP}; this runner only targets ${T45.APP_ID}`);
  const Q = `?_application_id=${APP}`;
  const get = (path) => kf.call("GET", path, undefined, { retries: 2 });
  const idMapFile = join(STATE, "id-map.json"), manifestFile = join(STATE, "apply-state.json");
  const bk = join(STATE, "backups");
  const backup = (name, blob) => { mkdirSync(bk, { recursive: true }); writeFileSync(join(bk, `t45-backup-${name}-${Date.now()}.json`), J(blob)); };
  const genToServer = plan.genToServer;
  report.steps = {};

  // 1. roles: every IR role live (the engine reuses roles by name; a missing one would be created: refused here)
  const rl = await get(`/app_role/2/{acc}/list${Q}&page_size=200&page_number=1`);
  if (rl.status !== 200) throw new Error(`role list GET ${rl.status}`);
  const roleIds = Object.fromEntries(rows(rl.body).map((r) => [r.Name, r._id]));
  const missingRoles = (next.roles || []).map((r) => r.name ?? r).filter((n) => !roleIds[n]);
  report.steps.roles = { live: Object.keys(roleIds).length, missing: missingRoles };
  if (missingRoles.length) throw new Error(`roles not live: ${missingRoles.join(", ")} (never created by this runner)`);
  say(`roles: all ${(next.roles || []).length} IR roles live`);

  // 2. lists
  report.steps.lists = [];
  const writtenLists = new Set();
  for (const [listName, items] of T45.NEW_LISTS) {
    const gen = slugId(listName);
    let listId = genToServer[gen] || gen;
    const row = { list: listName, id: listId };
    report.steps.lists.push(row);
    const probe = await get(`/flow/2/{acc}/list/${listId}${Q}`);
    const mine = probe.status === 200 && probe.body?._application_id === APP;
    if (probe.status === 200 && !mine) throw new Error(`list id ${listId} is owned by ${probe.body?._application_id}`);
    if (!mine) {
      if (!APPLY) { row.action = `would create, then write ${items.length} items`; say(`list ${listName}: ${row.action}`); continue; }
      const cr = await kf.call("POST", `/flow/2/{acc}/list/${Q}`, { Name: listName, Description: "" }, { retries: 0 });
      let id = cr.body?._id;
      if (!id) { const chk = await get(`/flow/2/{acc}/list/${listId}${Q}`); if (chk.status === 200 && chk.body?._application_id === APP) id = listId; }
      if (!id) throw new Error(`list ${listName} create failed: ${J(errOf(cr))}`);
      row.created = cr.status; row.id = listId = id;
      genToServer[gen] = id;
      const m = readJson(idMapFile); m.genToServer[gen] = id; writeJson(idMapFile, m);
    }
    const live = itemNames((await get(`/flow/2/{acc}/list/${listId}/items${Q}`)).body);
    const outside = live.filter((x) => !items.includes(x));
    if (outside.length) throw new Error(`list ${listName}: live items outside the new set (${outside.join(", ")}); refusing a replace`);
    if (eq([...live].sort(), [...items].sort())) row.action = "already";
    else if (APPLY) {
      const put = await kf.call("POST", `/flow/2/{acc}/list/${listId}/items`, { ListItems: items }, { retries: 0 });
      const back = itemNames((await get(`/flow/2/{acc}/list/${listId}/items${Q}`)).body);
      row.action = "written"; row.post = put.status; row.readBack = back.length;
      if (!eq([...back].sort(), [...items].sort())) throw new Error(`list ${listName}: items did not read back (${back.length}/${items.length})`);
    } else row.action = `would write ${items.length} items (live ${live.length})`;
    writtenLists.add(listId);
    say(`list ${listName} (${listId}): ${row.action}`);
  }

  // 3. the new flows through the engine
  report.steps.newFlows = { before: {} };
  const state = {};
  for (const n of NEW_FLOW_NAMES) {
    const form = next.forms.find((f) => f.name === n), fam = familyOf(form), gen = slugId(n);
    const r = await get(`/flow/2/{acc}/${fam}/${genToServer[gen] || gen}${Q}`);
    const exists = r.status === 200 && r.body?._application_id === APP;
    if (r.status === 200 && !exists) throw new Error(`${gen}: owned by ${r.body?._application_id}`);
    state[n] = exists;
    report.steps.newFlows.before[gen] = exists ? `exists (${r.body?.Status})` : `absent (GET ${r.status})`;
  }
  const missing = NEW_FLOW_NAMES.filter((n) => !state[n]);
  say(`new flows: ${NEW_FLOW_NAMES.length - missing.length} live, ${missing.length} to create${missing.length ? ` (${missing.join(", ")})` : ""}`);
  if (missing.length && !APPLY) report.steps.newFlows.action = `would create ${missing.length} through the engine (apply-ir.mjs guard, extFor in the draft PUT)`;
  if (missing.length && APPLY) {
    const { applyInto } = await import("./apply-ir.mjs");
    const stamp = Date.now();
    mkdirSync(bk, { recursive: true });
    copyFileSync(idMapFile, join(bk, `t45-id-map-${stamp}.json`)); copyFileSync(manifestFile, join(bk, `t45-apply-state-${stamp}.json`));
    const before = { ids: readJson(idMapFile), manifest: readJson(manifestFile) };
    const extFor = makeExtFor({ next, rawOf: plan.rawOf, genToServer });
    const res = await applyInto(subsetIR(next, genToServer), { stateDir: STATE, allowRolePut: false, skipListItems: new Set([...writtenLists, ...Object.values(before.ids.genToServer)]), ignore: SUBSET_IGNORE, ext: extFor });
    const ids = readJson(idMapFile), man = readJson(manifestFile);
    ids.genToServer = { ...before.ids.genToServer, ...ids.genToServer }; ids.app = before.ids.app;
    writeJson(idMapFile, ids); writeJson(manifestFile, { ...before.manifest, ...man });
    Object.assign(genToServer, ids.genToServer);
    report.steps.newFlows.engine = res.report ? { created: res.report.created, published: res.report.published, errors: res.report.errors, blocked: res.report.blocked, patched: res.report.comparisonsPatched, repairedInPut: extFor.repaired, roles: res.report.roles } : { validation: res.validation };
    if (!res.ok) throw new Error(`engine apply failed: ${J(res.report?.errors || res.validation?.errors).slice(0, 400)}`);
    say(`engine: created ${res.report?.created?.length ?? 0}, published ${res.report?.published?.length ?? 0}; text repaired in the PUT ${J(extFor.repaired)}`);
  }

  // 4–5. read back every new flow (processes: ext, fixStepPerms, explicit publish, PublishedAt, graph and permission checks)
  report.steps.readBack = {};
  if (APPLY || !missing.length) {
    const { fixStepPerms, stepPermsStatus } = await import("./apply-ir.mjs");
    for (const n of NEW_FLOW_NAMES) {
      const form = next.forms.find((f) => f.name === n), fam = familyOf(form), gen = slugId(n), id = genToServer[gen] || gen;
      const row = { id };
      report.steps.readBack[gen] = row;
      const draftPath = `/metadata/2/{acc}/${fam}/${id}/draft`;
      const d = await get(draftPath);
      if (d.status !== 200 || !d.body?.Root) throw new Error(`${id}: draft unreadable ${J(errOf(d))}`);
      const live = d.body;
      const patched = structuredClone(live);
      const extFor = makeExtFor({ next, rawOf: plan.rawOf, genToServer });
      const spec = extFor(patched);
      if (spec) applyExt(patched, spec);
      row.repairNeeded = extFor.repaired[n] || [];
      row.extNeeded = !eq(patched, live);
      if (row.extNeeded && !APPLY) say(`${id}: would re-apply ext / repair (${row.repairNeeded.join(", ") || "graph"}) and publish`);
      if (row.extNeeded && APPLY) {
        backup(id, live);
        const put = await kf.call("PUT", draftPath, patched, { retries: 0 });
        row.put = put.status;
        if (put.status >= 300) throw new Error(`${id}: draft PUT ${J(errOf(put))}`);
        if (fam === "form") {
          const pub = await kf.call("POST", `/metadata/2/{acc}/form/${id}/publish`, {}, { retries: 0 });
          row.publish = pub.status;
          if (pub.status >= 300) throw new Error(`${id}: publish ${J(errOf(pub))}`);
        }
      }
      if (fam === "process" && APPLY) {
        const fx = await fixStepPerms(id, { publish: true, backupDir: bk });
        row.fixStepPerms = fx;
        if (fx?.error) throw new Error(`${id}: fixStepPerms ${J(fx)}`);
        if (fx?.publish === undefined || fx.publish === null) {
          const pub = await kf.call("POST", `/metadata/2/{acc}/process/${id}/publish`, {}, { retries: 0 });
          row.publish = pub.status;
          if (pub.status >= 300) throw new Error(`${id}: publish ${J(errOf(pub))}`);
        } else row.publish = fx.publish;
      }
      const back = (await get(draftPath)).body || {};
      row.missingFields = form.fields.map((f) => f.id).filter((f) => !(f in back));
      row.textLeft = repairText(structuredClone(back), Object.fromEntries(Object.entries(plan.rawOf(gen)).map(([k, v]) => [k === gen ? back.Root : genToServer[k] || k, v])), wordIdsOf(genToServer));
      row.modelName = back[back.Root]?.Name;
      if (fam === "process") {
        // the engine validators ran on our build before the PUT; on the server-shaped draft only the graph rules count
        row.graph = T45.checkProcessGraph(back, form).filter((p) => !/^[A-Z][A-Z0-9_]+: /.test(p));
        row.perms = await stepPermsStatus(id);
        row.publishedAt = back.PublishedAt;
      }
      say(`${id} "${row.modelName}": fields missing ${row.missingFields.length}; text left corrupted ${row.textLeft.length}${fam === "process" ? `; graph ${row.graph.length} problem(s); permissions ${row.perms.backrefs}/${row.perms.permissions} linked; published ${row.publishedAt}` : ""}`);
      if (!APPLY) continue;
      if (row.missingFields.length) throw new Error(`${id}: read-back missing ${row.missingFields.join(", ")}`);
      if (row.textLeft.length) throw new Error(`${id}: read-back still corrupted at ${row.textLeft.join(", ")}`);
      if (row.modelName !== n) throw new Error(`${id}: model name ${row.modelName}, expected ${n}`);
      if (fam === "process") {
        if (row.graph.length) throw new Error(`${id}: live graph: ${row.graph.slice(0, 4).join(" | ")}`);
        if (!back.PublishedAt || Date.parse(back.PublishedAt) < Date.parse(report.startedAt)) throw new Error(`${id}: PublishedAt ${back.PublishedAt} predates this run (not published)`);
        const p = row.perms;
        if (p.backrefs !== p.permissions || p.unfixedFunctions || p.booleanComparisons || p.mandatory) throw new Error(`${id}: step-permission read-back ${J(p).slice(0, 300)}`);
      }
      const m = readJson(manifestFile); m[gen] = blobHash(remap(plan.rawOf(gen), genToServer)); writeJson(manifestFile, m);
    }
  }

  // 5b. PG Trade Activity: the dates-only revise gate on the live draft
  {
    const row = {};
    report.steps.taGate = row;
    const id = T21.FLOW_ID, draftPath = `/metadata/2/{acc}/process/${id}/draft`;
    const d = await get(draftPath);
    if (d.status !== 200 || !d.body?.Root) throw new Error(`${id}: draft unreadable ${J(errOf(d))}`);
    const taForm = next.forms.find((f) => f.name === T21.FLOW);
    const tp = planTaGate(d.body, taForm);
    row.changed = tp.changed; row.drift = tp.drift; row.otherUnchanged = tp.otherUnchanged;
    say(`${id}: revise gate ${tp.changed.length ? `${APPLY ? "patching" : "would patch"} ${tp.changed.join(", ")}` : "already in place"}; drift ${tp.drift.length}; nothing else moves: ${tp.otherUnchanged ? "yes" : "NO"}`);
    if (tp.drift.length) throw new Error(`${id}: live conditions drift from the IR: ${tp.drift.slice(0, 4).join(" | ")}`);
    if (!tp.otherUnchanged) throw new Error(`${id}: the gate patch would touch more than the gated conditions`);
    if (APPLY && tp.changed.length) {
      const { fixStepPerms, stepPermsStatus } = await import("./apply-ir.mjs");
      backup(id, d.body);
      const put = await kf.call("PUT", draftPath, tp.blob, { retries: 0 });
      row.put = put.status;
      if (put.status >= 300) throw new Error(`${id}: draft PUT ${J(errOf(put))}`);
      const fx = await fixStepPerms(id, { publish: true, backupDir: bk });
      row.fixStepPerms = fx;
      if (fx?.error) throw new Error(`${id}: fixStepPerms ${J(fx)}`);
      if (fx?.publish === undefined || fx.publish === null) {
        const pub = await kf.call("POST", `/metadata/2/{acc}/process/${id}/publish`, {}, { retries: 0 });
        row.publish = pub.status;
        if (pub.status >= 300) throw new Error(`${id}: publish ${J(errOf(pub))}`);
      } else row.publish = fx.publish;
      const back = (await get(draftPath)).body || {};
      const again = planTaGate(back, taForm);
      row.readBack = { changedLeft: again.changed, drift: again.drift, publishedAt: back.PublishedAt, perms: await stepPermsStatus(id) };
      if (again.changed.length || again.drift.length) throw new Error(`${id}: conditions after publish: ${J(row.readBack).slice(0, 300)}`);
      if (!back.PublishedAt || Date.parse(back.PublishedAt) < Date.parse(report.startedAt)) throw new Error(`${id}: PublishedAt ${back.PublishedAt} predates this run (not published)`);
      const p = row.readBack.perms;
      if (p.backrefs !== p.permissions || p.unfixedFunctions || p.booleanComparisons || p.mandatory) throw new Error(`${id}: step-permission read-back ${J(p).slice(0, 300)}`);
      const m = readJson(manifestFile); m[id] = blobHash(remap(plan.built.ta.blob, genToServer)); writeJson(manifestFile, m);
      say(`${id}: published ${back.PublishedAt}; every condition equals the IR; permissions ${p.backrefs}/${p.permissions} linked`);
    }
  }

  // 6. grants (new rows), then audited
  report.steps.grants = [];
  const memberOf = async (g) => {
    const fid = genToServer[g.flow] || g.flow;
    const mem = await get(`/flow/2/{acc}/${g.family}/${fid}/member${Q}&page_size=200&page_number=1`);
    return { fid, status: mem.status, have: rows(mem.body).find((x) => x._id === roleIds[g.role]) };
  };
  for (const g of plan.grants) {
    const isNew = NEW_FLOW_NAMES.includes(g.model);
    if (isNew && missing.includes(g.model) && !APPLY) { report.steps.grants.push({ role: g.role, flow: g.flow, want: `${g.memberRole} ${J(g.permission)}`, action: "would grant (flow not live yet)" }); continue; }
    const { fid, status, have } = await memberOf(g);
    const row = { role: g.role, flow: fid, want: `${g.memberRole} ${J(g.permission)}`, have: have ? `${have.Role} ${J(have.Permission)}` : status === 200 ? "none" : `members GET ${status}` };
    report.steps.grants.push(row);
    if (have && have.Role === g.memberRole && eq([...(have.Permission || [])].sort(), [...g.permission].sort())) { row.action = "already"; continue; }
    if (have && !APPLY) { row.action = `would change ${row.have} → ${row.want}`; continue; }
    if (!APPLY) { row.action = status === 200 ? "would grant" : "would grant (members unreadable)"; continue; }
    const r = await kf.call("POST", `/flow/2/{acc}/${g.family}/${fid}/member/batch${Q}`, [{ _id: roleIds[g.role], Name: g.role, _application_id: APP, Role: g.memberRole, Permission: g.permission, Kind: "AppRole" }], { retries: 0 });
    row.action = `granted ${r.status}`;
    if (r.status >= 300) throw new Error(`grant ${g.role} on ${fid}: ${J(errOf(r))}`);
    const after = await memberOf(g);
    row.audit = after.have ? `${after.have.Role} ${J(after.have.Permission)}` : "missing";
    if (!after.have || after.have.Role !== g.memberRole) throw new Error(`grant ${g.role} on ${fid}: audit ${row.audit}`);
  }
  const tally = report.steps.grants.reduce((a, g) => ((a[String(g.action).split(" (")[0]] = (a[String(g.action).split(" (")[0]] || 0) + 1), a), {});
  say(`grants: ${J(tally)}`);

  // 7. account-wide names (dry run only; applyIR PASS 1 adopts a same-named flow from another app)
  if (!APPLY) {
    const ex = [];
    for (let pg = 1; pg <= 20; pg++) {
      const r = await get(`/flow/2/{acc}/explore?page_size=200&page_number=${pg}`);
      if (r.status !== 200 || !Array.isArray(r.body)) throw new Error(`explore page ${pg}: ${r.status}`);
      ex.push(...r.body);
      if (r.body.length < 200) break;
    }
    const names = [...NEW_FLOW_NAMES, ...T45.NEW_LISTS.map(([n]) => n)];
    report.steps.names = names.map((n) => {
      const hits = ex.filter((f) => f.Name === n), foreign = hits.filter((f) => f._application_id !== APP);
      return { name: n, state: foreign.length ? `USED by ${foreign.length} flow(s) in another app` : hits.length ? `used in this app by ${hits.map((h) => h._id).join(", ")}` : "free" };
    });
    const ids = NEW_FLOW_NAMES.map(slugId);
    report.steps.flowIds = ids.map((id) => ({ id, state: ex.some((f) => f._id === id) ? (ex.find((f) => f._id === id)._application_id === APP ? "this app" : "USED by another app") : "free" }));
    const used = report.steps.names.filter((n) => n.state.startsWith("USED"));
    say(`names: ${report.steps.names.filter((n) => n.state === "free").length}/${names.length} free; flow ids free ${report.steps.flowIds.filter((x) => x.state === "free").length}/${ids.length}${used.length ? `; ${used.map((n) => `${n.name}: ${n.state}`).join("; ")}` : ""}`);
    if (used.length) throw new Error(`names used in another app: ${used.map((n) => n.name).join(", ")}`);
  }
}

async function main() {
  const report = { mode: APPLY ? "apply" : OFFLINE ? "offline" : "dry-run (read-only GETs)", startedAt: new Date().toISOString(), app: T45.APP_ID, baseRef: BASE_REF, gap: GAP_MS, ok: false };
  try {
    const next = readJson(IR_PATH);
    const base = JSON.parse(git(BASE_REF, "runs/promotion-governance/app-spec.json"));
    const idMap = readJson(join(STATE, "id-map.json"));
    const plan = offlinePlan({ base, next, idMap });
    report.offline = { problems: plan.problems };
    for (const k of ["irGates", "validate", "liveFlowsUnchanged", "graphs", "phase4Audit", "taGate", "newFlows", "subset", "grants"]) report.offline[k] = plan[k];
    say(`IR gates: ${plan.irGates.length} problem(s); validateIR ${plan.validate.errors.length} error(s), ${plan.validate.warnings} warning(s) (${plan.validate.knownFalsePositives} known false positives, ${plan.validate.otherWarnings.length} other, none on the new flows)`);
    say(`live flows unchanged (PG Trade Activity aside): ${plan.liveFlowsUnchanged ? "yes" : "NO"}`);
    say(`PG Trade Activity revise gate: ${plan.taGate.changed.length} condition(s) to patch (${plan.taGate.changed.join(", ")}); drift ${plan.taGate.drift.length}; graph checks patched ${plan.taGate.graph.length}, IR ${plan.taGate.nextGraph.length}; nothing else moves: ${plan.taGate.otherTaEntitiesUnchanged ? "yes" : "NO"}`);
    for (const [n, g] of Object.entries(plan.graphs)) say(`${n}: ${g.steps} steps (${g.tasks} task(s)), ${g.gotos} goto(s), ${g.fields} fields, ${(g.bytes / 1e3).toFixed(0)} kB; checks: ${g.problems.length} problem(s); ext ${J(g.ext)}`);
    say(`Phase 4 permission audit: ${plan.phase4Audit.length} problem(s) (PG Trade Activity and PG Deduction fields and permissions unchanged)`);
    for (const [id, f] of Object.entries(plan.newFlows)) say(`new ${f.type} ${id}: ${f.fields} fields; subset build (engine path) = full build: ${f.subsetEqualsFull ? "yes" : "NO"}; the engine path needs ${f.remapCorrupts.length ? f.remapCorrupts.join(", ") : "nothing"} repaired (done in the engine's own PUT)`);
    say(`subset: ${plan.subset.forms} flows, roles reused ${plan.subset.roles.join(", ")}, lists ${plan.subset.lists.length}`);
    say(`grants planned: ${plan.grants.length} new rows (${plan.grants.filter((g) => g.level === "Editable").length} Editable, ${plan.grants.filter((g) => g.level === "ReadOnly").length} ReadOnly)`);
    if (plan.problems.length) throw new Error(`offline plan: ${plan.problems.length} problem(s): ${plan.problems.slice(0, 5).join(" | ")}`);
    say("offline plan OK");
    if (OFFLINE) { report.ok = true; return 0; }
    await online(plan, next, report);
    report.ok = true;
    say(`${APPLY ? "APPLY" : "DRY RUN"} OK — ${pacing.requests} request(s), ${pacing.writes} write(s), ${pacing.held429} held 429(s)`);
  } catch (e) {
    report.error = String(e.message || e);
    console.error(`FAILED: ${report.error}`);
  } finally {
    report.pacing = pacing;
    report.finishedAt = new Date().toISOString();
    if (!OFFLINE || args.includes("--report")) writeFileSync(REPORT, JSON.stringify(report, null, 1) + "\n");
  }
  return report.ok ? 0 : 1;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(await main());
