#!/usr/bin/env node
// Rebase T3.5 live runner for the T3.1 IR (tooling/kf/rebase-t31-ir.mjs → app-spec.json) on Promotion_Management_POC_A00:
// the PG Deduction graph (replaces the legacy PG Claim graph after the retire procedure, D53), the PG Claim Line /
// PG Posting Set / PG Dispute field appends, the new PG Posting Line dataform, the Phase 3 lists and the D66 grants.
// PG Trade Activity is not touched (T3.1-01/02). Modelled on apply-rebase-t25.mjs (T2.5) and apply-rebase-t11.mjs (new flows).
//
// usage
//   node tooling/kf/apply-rebase-t35.mjs --offline   offline plan only, no network (with --report: → apply-rebase-t31-report.json)
//   node tooling/kf/apply-rebase-t35.mjs             DRY RUN (default): the offline plan, then read-only GETs only
//                                                    (every non-GET is refused in-process); report → apply-rebase-t35-report.json
//   node tooling/kf/apply-rebase-t35.mjs --apply     write (the controller, T3.5), then read everything back
//   options  --gap <ms> request spacing for every request of the process (default 2000, never < 1500)
//            --next-ref <git ref> read the IR from git instead of the working file (T3.1 is applied as 1aa91aa; since
//                       rebase T4.1/T5.1 the working file also adds new flows, lists and grants, which the T3.1 gates refuse)
//            --allow-open  replace the claim graph with legacy claim items still in progress (never for the demo app)
//
// Order and gates (any failure stops; nothing is ever deleted; every write is read back):
//   0. offline plan, 0 problems: the IR patch is complete; IR gates (only the T3.1 flows change; fields kept except the
//      planned required → optional; new fields exactly FIELD_ADDS, optional, appended; lists new or append-only; grants
//      exactly D66); engine validation; every untouched flow rebuilds to the same blob; base proof (the T2.5 IR rebuilds
//      to apply-state.json for every touched flow — PG Claim through 8ded71d^ + the D22 permission-level patch, as T2.1
//      proved for PG Promotion); PG Trade Activity additive check + the T3.1-02 audit + the T2.1 graph checks; the
//      deduction graph checks; append-only merges (mergeAppend) for the dataforms and the board; the replace plan
//      (planReplace) for PG Claim; the new form's subset build equals the full build, both repaired, with what the
//      engine would create corrupted listed; text repaired after the gen-id remap (repairText)
//   1. lists: the 8 new PG lists created and written, the 2 appends; each read back (live items must stay a subset)
//   2. PG Claim Line, PG Settlement (display name PG Posting Set, Claim optional): append-only merge of the LIVE draft,
//      backup, PUT, publish, read back
//   3. PG Dispute (board): append-only merge of the live case draft, backup, PUT, publish, read back
//   4. PG Posting Line: created through the engine (apply-ir.mjs guard: no role PUT, list items already written); text
//      the engine's remap corrupted repaired on the live draft (backup, PUT, publish), read back
//   5. PG Claim → PG Deduction: retire gate (no legacy claim in progress unless the graph is already replaced; Reject not
//      hidden on any legacy step), replace plan on the REAL live draft (0 problems), backup, PUT, fixStepPerms, explicit
//      publish, PublishedAt after the run start, read back (the 6 DED steps and no legacy step, every field, permission
//      back-refs, function categories, no Mandatory, the shell name)
//   6. grants: the D66 level raises and new rows through the member batch, then audited
//   7. apply-state.json (engine-build hashes of the flows written) and id-map.json; report
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import * as T21 from "./rebase-t21-ir.mjs";
import * as T31 from "./rebase-t31-ir.mjs";
import { planReplace, blobHash, remap, entityDiff, KNOWN_WARNINGS } from "./apply-rebase-t21.mjs";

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
const REPORT = resolve(join(ROOT, `runs/promotion-governance/${OFFLINE ? "apply-rebase-t31-report.json" : "apply-rebase-t35-report.json"}`));
/** The IR that is live (T2.5 applied it; no flow T3.1 touches changed since) and the manifest as committed there. */
export const BASE_REF = T31.T25_REF;
/** PG Claim's manifest hash is the engine build of 8ded71d^: D22 (8ded71d) patched two step permissions live. */
const MANIFEST_REFS = { [T31.CLAIM_ID]: "8ded71d^" };
const { CLAIM, CLAIM_LINE, SETTLEMENT, DISPUTE, POSTING_LINE, CLAIM_ID, POSTING_LINE_ID, slugId } = T31;
const DATAFORMS = [[CLAIM_LINE, "form"], [SETTLEMENT, "form"], [DISPUTE, "case"]];
const LEGACY_STEPS = ["Intake", "Validation", "Write-off Approval", "Settlement", "Closed"];
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (x) => JSON.stringify(x);
const eq = (a, b) => J(a) === J(b);
const rows = (b) => (Array.isArray(b) ? b : b?.Data ?? b?.data ?? []);
const errOf = (r) => ({ status: r?.status, body: typeof r?.body === "string" ? r.body.slice(0, 300) : J(r?.body).slice(0, 300) });
const itemNames = (b) => rows(b).map((x) => (typeof x === "string" ? x : x?.Name ?? x?.Value)).filter(Boolean);
const git = (ref, path) => execFileSync("git", ["show", `${ref}:${path}`], { cwd: ROOT, maxBuffer: 64 << 20 }).toString();
const gitIr = (ref) => JSON.parse(git(ref, "runs/promotion-governance/app-spec.json"));
const readJson = (f) => JSON.parse(readFileSync(f, "utf8"));
const writeJson = (f, v) => writeFileSync(f, JSON.stringify(v, null, 1) + "\n");
const idOf = (name) => (name === T21.FLOW ? T21.FLOW_ID : slugId(name));

// ── merges (pure; exported for the tests) ──────────────────────────────────────────────────────────────────
/** Append-only merge of a dataform / board draft: new entities copied, arrays gain the new ids, the listed scalars set,
 *  the listed properties removed (required → optional). Server data on the live draft is kept. */
export function mergeAppend(live, next, { allowScalar = new Set(), allowRemove = new Set() } = {}) {
  const out = structuredClone(live), problems = [];
  for (const [id, e] of Object.entries(next)) {
    if (id === "Root" || !e || typeof e !== "object" || Array.isArray(e) || !e.Kind) continue;
    if (!(id in out)) { out[id] = structuredClone(e); continue; }
    const l = out[id];
    for (const [k, v] of Object.entries(e)) {
      if (k.startsWith("_") || eq(l[k], v)) continue;
      if (Array.isArray(v)) { const seen = new Set((l[k] || []).map((x) => J(x))); l[k] = [...(l[k] || []), ...v.filter((x) => !seen.has(J(x)))]; }
      else if (allowScalar.has(`${id}.${k}`)) l[k] = v;
      else problems.push(`${id}.${k}: live ${J(l[k])} vs new ${J(v)}`);
    }
    for (const k of Object.keys(l)) if (!(k in e) && !k.startsWith("_") && !Array.isArray(l[k])) {
      if (allowRemove.has(`${id}.${k}`)) delete l[k];
      else if (e.Kind === "Field" || e.Kind === "Model") problems.push(`${id}.${k}: live ${J(l[k])}, absent in the new build`);
    }
  }
  return { merged: out, problems };
}

/** remap() swaps generated ids for server ids as text; role ids generated from bare words ("principal", "approver",
 *  "executive") also hit those words inside names and descriptions. Restore such text from the un-remapped build. */
export function repairText(blob, raw, serverIds) {
  const fixed = [];
  for (const [id, e] of Object.entries(blob)) {
    if (!e || typeof e !== "object" || Array.isArray(e)) continue;
    for (const k of ["Name", "Description", "DisplayName", "HelpText"]) {
      const v = e[k];
      if (typeof v !== "string" || serverIds.includes(v) || !serverIds.some((sid) => v.includes(sid))) continue;
      const r = raw[id]?.[k];
      if (typeof r === "string") { e[k] = r; fixed.push(`${id}.${k}`); }
    }
  }
  return fixed;
}
const wordIdsOf = (genToServer) => Object.entries(genToServer).filter(([k, v]) => k && v && k !== v && /^[a-z][a-z_ ]*$/i.test(k) && !/_A\d\d$/.test(k)).map(([, v]) => v);

/** Scalars each touched blob may change (display names, descriptions, text repaired after the remap — the live draft
 *  carries the corruption, the repaired build the intended text) and the properties it may drop. */
export function allowedChanges(name, repaired = []) {
  const id = idOf(name);
  const allowScalar = new Set([...(T31.DISPLAY[name] ? [`${id}.Name`, `${id}.Description`] : []), ...repaired]);
  const allowRemove = new Set(Object.entries(T31.BLOB_FIELD_CHANGES[name] || {}).flatMap(([f, props]) => Object.keys(props).map((k) => `${f}.${k}`)));
  return { allowScalar, allowRemove };
}

// ── IR gates ───────────────────────────────────────────────────────────────────────────────────────────────
const fieldKey = (f) => J({ id: f.id, name: f.name, type: f.type, required: !!f.required, section: f.section ?? null, ref: f.ref ?? null, referredList: f.referredList ?? null, formula: f.formula ?? null, lookup: f.lookup ?? null });
export function irGates(base, next) {
  const problems = [];
  const roleNames = (ir) => (ir.roles || []).map((r) => r.name ?? r);
  if (!eq(roleNames(base), roleNames(next))) problems.push("roles changed");
  const touched = new Set(T31.TOUCHED);
  for (const bf of base.forms) {
    const nf = next.forms.find((f) => f.name === bf.name);
    if (!nf) { problems.push(`${bf.name}: flow removed`); continue; }
    if (!touched.has(bf.name)) { if (!eq(bf, nf)) problems.push(`${bf.name}: changed (T3.1 touches only ${T31.TOUCHED.join(", ")})`); continue; }
    if (bf.flowType !== nf.flowType || (bf.id ?? null) !== (nf.id ?? null)) problems.push(`${bf.name}: flow type or id changed`);
    if ((nf.displayName ?? null) !== (T31.DISPLAY[bf.name] ?? null)) problems.push(`${bf.name}: displayName ${nf.displayName}`);
    if (bf.name !== CLAIM && !eq(bf.workflow ?? null, nf.workflow ?? null)) problems.push(`${bf.name}: workflow changed`);
    if (!eq(bf.statuses ?? null, nf.statuses ?? null) || !eq(bf.transitions ?? null, nf.transitions ?? null)) problems.push(`${bf.name}: board statuses changed`);
    const allowed = T31.FIELD_CHANGES[bf.name] || {};
    const nById = new Map(nf.fields.map((f) => [f.id, f]));
    for (const f of bf.fields) {
      const n = nById.get(f.id);
      if (!n) { problems.push(`${bf.name}: field ${f.id} removed`); continue; }
      const want = { ...f };
      if (allowed[f.id]?.required === false) delete want.required;
      if (fieldKey(want) !== fieldKey(n)) problems.push(`${bf.name}: field ${f.id} changed beyond FIELD_CHANGES`);
    }
    const baseIds = new Set(bf.fields.map((f) => f.id));
    const added = nf.fields.filter((f) => !baseIds.has(f.id));
    if (!eq(added.map((f) => f.id), (T31.FIELD_ADDS[bf.name] || []).map((f) => f.id))) problems.push(`${bf.name}: new fields are not exactly the T3.1 set`);
    if (added.some((f) => f.required || f.formula || f.type === "SequenceNumber" || f.native_hidden)) problems.push(`${bf.name}: a new field is required, computed, a sequence or hidden`);
    for (const f of added) {
      const sec = f.section ?? null, iNew = nf.fields.indexOf(f);
      const lastLive = Math.max(-1, ...nf.fields.map((x, i) => (baseIds.has(x.id) && (x.section ?? null) === sec ? i : -1)));
      if (iNew < lastLive) problems.push(`${bf.name}: new field ${f.id} is not appended after its section's live fields`);
    }
  }
  const created = next.forms.filter((f) => !base.forms.some((b) => b.name === f.name));
  if (!eq(created.map((f) => f.name), [POSTING_LINE])) problems.push(`new flows ${J(created.map((f) => f.name))}, expected only ${POSTING_LINE}`);
  const pl = created.find((f) => f.name === POSTING_LINE);
  if (pl && (pl.flowType !== "Form" || !eq(pl.fields, T31.POSTING_LINE_FORM.fields))) problems.push(`${POSTING_LINE}: not the planned dataform`);
  // lists
  const newListNames = new Set(T31.NEW_LISTS.map(([n]) => n));
  for (const nl of next.lists) {
    const bl = base.lists.find((l) => l.name === nl.name);
    if (!bl) { if (!newListNames.has(nl.name) || !/^PG /.test(nl.name)) problems.push(`unexpected new list ${nl.name}`); continue; }
    if (eq(bl.items, nl.items)) continue;
    const add = T31.LIST_APPENDS[nl.name];
    if (!add || !eq(nl.items, [...bl.items, ...add.filter((x) => !bl.items.includes(x))])) problems.push(`list ${nl.name}: not the planned append-only change`);
  }
  for (const bl of base.lists) if (!next.lists.some((l) => l.name === bl.name)) problems.push(`list ${bl.name} removed`);
  for (const n of newListNames) if (!next.lists.some((l) => l.name === n)) problems.push(`list ${n} missing`);
  // grants: base rows kept (level raised only where planned), new rows exactly GRANT_ADDS, never Delete
  const key = (p) => `${p.role}::${p.model}`;
  const nextPerm = new Map(next.permissions.map((p) => [key(p), p]));
  if (next.permissions.length !== base.permissions.length + T31.GRANT_ADDS.length) problems.push(`grant count ${base.permissions.length} → ${next.permissions.length} (expected +${T31.GRANT_ADDS.length})`);
  for (const p of base.permissions) {
    const n = nextPerm.get(key(p));
    const g = T31.GRANT_CHANGES.find((x) => x.role === p.role && x.model === p.model);
    if (!n) problems.push(`grant ${key(p)} removed`);
    else if (g ? n.level !== g.level || n.scope !== p.scope : !eq(n, p)) problems.push(`grant ${key(p)} changed beyond GRANT_CHANGES`);
  }
  for (const g of T31.GRANT_ADDS) { const n = nextPerm.get(key(g)); if (!n || n.level !== g.level || n.scope !== g.scope) problems.push(`grant ${key(g)} not as planned`); }
  for (const p of next.permissions) if (/Delete/i.test(J(p.level)) || (p.actions || []).some((a) => /Delete/i.test(a))) problems.push(`grant ${key(p)} carries Delete`);
  return problems;
}

// ── the new dataform through the engine: the subset IR (references to live flows by server id) ─────────────
export function subsetIR(next, genToServer) {
  const created = new Set([POSTING_LINE]);
  const forms = next.forms.filter((f) => created.has(f.name)).map((f) => ({
    ...structuredClone(f),
    fields: f.fields.map((x) => (x.type === "Reference" && x.ref && !created.has(x.ref) ? { ...structuredClone(x), ref: genToServer[slugId(x.ref)] || slugId(x.ref) } : structuredClone(x))),
  }));
  const used = new Set(forms.flatMap((f) => f.fields.map((x) => x.referredList).filter(Boolean)));
  return { app: next.app, roles: [], lists: next.lists.filter((l) => used.has(l.name)), forms, permissions: [], pages: [], automations: [] };
}
const subsetBuild = (sub) => buildApp(normalizeIR({ ...structuredClone(sub), app: { ...(sub.app || {}), id: T31.APP_ID } }), { pageMode: "none" }).artifacts;

// ── the offline plan (also the first half of the dry run and of --apply) ───────────────────────────────────
export function offlinePlan({ base, next, idMap, manifest }) {
  const out = { problems: [] };
  const pending = T31.patchSpec(structuredClone(next));
  if (pending.length) out.problems.push(`app-spec.json is not fully patched (${pending.length} change(s) pending): run node tooling/kf/rebase-t31-ir.mjs --write`);
  out.irGates = irGates(base, next);
  out.problems.push(...out.irGates.map((p) => `IR: ${p}`));
  const v = validateIR(normalizeIR({ ...structuredClone(next), automations: [], pages: [], app: { ...next.app, id: T31.APP_ID } }));
  const errs = v.issues.filter((i) => i.level === "error"), warns = v.issues.filter((i) => i.level !== "error");
  const known = warns.filter((w) => KNOWN_WARNINGS.some((k) => k.code === w.code && k.re.test(w.msg)));
  out.validate = { errors: errs.map((i) => `${i.code}: ${i.msg}`), warnings: warns.length, knownFalsePositives: known.length, otherWarnings: warns.filter((w) => !known.includes(w)).map((i) => `${i.code}: ${i.msg}`) };
  const touchedRe = new RegExp(`(${[...T31.TOUCHED, POSTING_LINE].join("|")})\\b`);
  out.problems.push(...out.validate.errors.map((e) => `validateIR ${e}`), ...out.validate.otherWarnings.filter((w) => touchedRe.test(w)).map((w) => `validateIR warning ${w}`));
  // builds: base (T2.5 IR) and next, both through the same path; ids remapped as the apply will
  const genToServer = { ...idMap.genToServer };
  for (const [n] of T31.NEW_LISTS) if (!genToServer[slugId(n)]) genToServer[slugId(n)] = slugId(n);
  if (!genToServer[POSTING_LINE_ID]) genToServer[POSTING_LINE_ID] = POSTING_LINE_ID;
  const aOld = T21.buildAll(base).artifacts;
  const built = T31.buildAll(next);
  const touchedIds = new Set([...T31.TOUCHED.map(idOf), POSTING_LINE_ID]);
  const unexpected = [];
  for (const o of aOld.filter((a) => ["form", "process", "case"].includes(a.type) && a.blob)) {
    if (touchedIds.has(o.id)) continue;
    const n = built.artifacts.find((x) => x.id === o.id);
    if (!n || blobHash(remap(o.blob, idMap.genToServer)) !== blobHash(remap(n.blob, genToServer))) unexpected.push(o.id);
  }
  out.otherFlowsUnchanged = unexpected.length === 0;
  if (unexpected.length) out.problems.push(`flows T3.1 does not touch change their blob: ${unexpected.join(", ")}`);
  const baseOf = (id) => remap(aOld.find((a) => a.id === id).blob, idMap.genToServer);
  const rawOf = (id) => built.artifacts.find((a) => a.id === id).blob;
  const nextOf = (id) => remap(rawOf(id), genToServer);
  // base proof per touched live flow
  const manIrs = {};
  out.baseProof = Object.fromEntries(T31.TOUCHED.map((name) => {
    const id = idOf(name), h = blobHash(baseOf(id));
    if (manifest[id] === h) return [id, { manifest: manifest[id], baseRebuild: h, equal: true }];
    const ref = MANIFEST_REFS[id];
    if (!ref) return [id, { manifest: manifest[id], baseRebuild: h, equal: false }];
    manIrs[ref] ||= T21.buildAll(gitIr(ref), { ext: false }).artifacts;
    const m = remap(manIrs[ref].find((a) => a.id === id).blob, idMap.genToServer);
    const d = entityDiff(m, baseOf(id));
    const permOnly = !d.added.length && d.refused.every((r) => /^Permission_[^.]+\.Permission: "Mandatory" → "Editable"$/.test(r));
    return [id, { manifest: manifest[id], baseRebuild: h, manifestRef: ref, manifestRefRebuild: blobHash(m), equal: blobHash(m) === manifest[id] && permOnly, delta: d.refused }];
  }));
  for (const [id, b] of Object.entries(out.baseProof)) if (!b.equal) out.problems.push(`${id}: the base IR (${BASE_REF}) does not rebuild to apply-state.json (${b.manifest} vs ${b.baseRebuild})`);
  // PG Trade Activity: additive only (T3.1-01), the Phase 3 permission audit (T3.1-02), the T2.1 graph checks
  const taForm = next.forms.find((f) => f.name === T21.FLOW);
  out.tradeActivity = { additive: T31.taAdditiveCheck(base, next), audit: T31.auditTaPermissions(built.ta.blob, taForm), graph: T21.checkGraph(built.ta.blob, taForm), additions: Object.keys(T31.TA_PERMISSION_ADDITIONS).length };
  out.problems.push(...out.tradeActivity.additive.map((p) => `PG Trade Activity additive: ${p}`), ...out.tradeActivity.audit.map((p) => `T3.1-02: ${p}`), ...out.tradeActivity.graph.map((p) => `PG Trade Activity graph: ${p}`));
  // the deduction graph
  const claimForm = next.forms.find((f) => f.name === CLAIM);
  out.deductionGraph = T31.checkDeductionGraph(built.ded.blob, claimForm);
  out.problems.push(...out.deductionGraph.map((p) => `deduction graph: ${p}`));
  const kinds = {};
  for (const e of Object.values(built.ded.blob)) if (e?.Kind) kinds[e.Kind] = (kinds[e.Kind] || 0) + 1;
  out.deductionSummary = { steps: claimForm.workflow.steps.length, userTasks: claimForm.workflow.steps.length - 2, gotos: 0, fields: kinds.Field, entities: kinds, bytes: J(built.ded.blob).length, ext: { functionsRehomed: built.dedExtLog.functionsRehomed, comparisonsRehomed: built.dedExtLog.comparisonsRehomed, permissionBackrefs: built.dedExtLog.permissionBackrefs } };
  // text repaired after the remap (role ids generated from bare words)
  const wordIds = wordIdsOf(genToServer);
  out.repairs = {};
  const repaired = (id) => { const b = nextOf(id); out.repairs[id] = repairText(b, rawOf(id), wordIds); return b; };
  // dataforms and the board: append-only merge onto the base build (stand-in for live)
  out.dataforms = {};
  for (const [name] of DATAFORMS) {
    const id = idOf(name), nb = repaired(id), allow = allowedChanges(name, out.repairs[id]);
    const { merged, problems } = mergeAppend(baseOf(id), nb, allow);
    const d = entityDiff(baseOf(id), merged, allow.allowScalar);
    out.dataforms[id] = { requiredDropped: [...allow.allowRemove].filter((k) => baseOf(id)[k.split(".")[0]]?.[k.split(".")[1]] !== undefined && merged[k.split(".")[0]]?.[k.split(".")[1]] === undefined), addedEntities: d.added.length, addedFields: d.added.filter((x) => merged[x]?.Kind === "Field"), changed: d.changed.map((c) => `${c.kind} ${c.id}: ${c.keys.join(", ")}`), problems };
    out.problems.push(...problems.map((p) => `${id}: not append-only ${p}`));
  }
  // PG Claim: replace plan against the base build
  const claimNext = repaired(CLAIM_ID);
  const rp = planReplace(baseOf(CLAIM_ID), claimNext, { allowedFieldChanges: T31.BLOB_FIELD_CHANGES[CLAIM] });
  out.processPlan = { removed: rp.removed, removedActivities: rp.removedActivities, replacedActivities: rp.replacedActivities, added: rp.added, changedFields: rp.changedFields, foreign: rp.foreign.length, bytes: rp.bytes, baseBytes: rp.liveBytes, problems: rp.problems };
  out.problems.push(...rp.problems.map((p) => `process plan: ${p}`));
  // the new dataform: the subset build (what the engine will create) equals the full build, both REPAIRED. The engine's
  // reuse path remaps every gen id with a plain text replace (bare-word role ids included), and repairText never runs
  // inside it: what it would create corrupted is listed (repairAfterEngine) and step 4 repairs it on the live draft.
  const sub = subsetIR(next, genToServer);
  const sa = subsetBuild(sub).find((a) => a.id === POSTING_LINE_ID);
  const subBlob = sa ? remap(sa.blob, genToServer) : null;
  const engineCorrupts = subBlob ? repairText(subBlob, rawOf(POSTING_LINE_ID), wordIds) : [];
  const fullRepaired = repaired(POSTING_LINE_ID);
  out.newFlow = { id: POSTING_LINE_ID, fields: T31.POSTING_LINE_FORM.fields.length, lists: sub.lists.map((l) => l.name), subsetEqualsFull: !!subBlob && blobHash(subBlob) === blobHash(fullRepaired), repairAfterEngine: engineCorrupts, repairedInFull: out.repairs[POSTING_LINE_ID] };
  if (!out.newFlow.subsetEqualsFull) out.problems.push(`${POSTING_LINE_ID}: the subset build differs from the full build (after repair)`);
  // grants planned
  out.grants = [...T31.GRANT_CHANGES.map((g) => ({ ...g, op: "raise" })), ...T31.GRANT_ADDS.map((g) => ({ ...g, op: "add" }))].map((g) => {
    const form = next.forms.find((f) => f.name === g.model);
    const gr = flowGrant(form.flowType, { editable: g.level !== "ReadOnly", admin: false });
    return { role: g.role, model: g.model, flow: idOf(g.model), op: g.op, level: g.level, family: gr.family, memberRole: gr.role, permission: gr.permission };
  });
  return { ...out, genToServer, nextOf, baseOf, rawOf, repaired, built, claimNext };
}

// ── network: pacing for EVERY request of this process; the dry run refuses any non-GET ─────────────────────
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
  if (APP !== T31.APP_ID) throw new Error(`.env KF_APP_ID is ${APP}; this runner only targets ${T31.APP_ID}`);
  const Q = `?_application_id=${APP}`;
  const get = (path) => kf.call("GET", path, undefined, { retries: 2 });
  const idMapFile = join(STATE, "id-map.json"), manifestFile = join(STATE, "apply-state.json");
  const bk = join(STATE, "backups");
  const backup = (name, blob) => { mkdirSync(bk, { recursive: true }); writeFileSync(join(bk, `t35-backup-${name}-${Date.now()}.json`), J(blob)); };
  const genToServer = plan.genToServer;
  report.steps = {};

  // 1. lists
  report.steps.lists = [];
  const listOps = [...T31.NEW_LISTS.map(([n, items]) => ({ list: n, items, op: "create" })), ...Object.keys(T31.LIST_APPENDS).map((n) => ({ list: n, items: next.lists.find((l) => l.name === n).items, op: "append" }))];
  const writtenLists = new Set();
  for (const op of listOps) {
    const gen = slugId(op.list);
    let listId = genToServer[gen] || gen;
    const row = { list: op.list, op: op.op, id: listId };
    report.steps.lists.push(row);
    const probe = await get(`/flow/2/{acc}/list/${listId}${Q}`);
    const mine = probe.status === 200 && probe.body?._application_id === APP;
    if (probe.status === 200 && !mine) throw new Error(`list id ${listId} is owned by ${probe.body?._application_id}`);
    if (!mine && op.op !== "create") throw new Error(`list ${op.list} (${listId}) is not live (GET ${probe.status})`);
    if (!mine) {
      if (!APPLY) { row.action = `would create, then write ${op.items.length} items`; say(`list ${op.list}: ${row.action}`); continue; }
      const cr = await kf.call("POST", `/flow/2/{acc}/list/${Q}`, { Name: op.list, Description: "" }, { retries: 0 });
      let id = cr.body?._id;
      if (!id) { const chk = await get(`/flow/2/{acc}/list/${listId}${Q}`); if (chk.status === 200 && chk.body?._application_id === APP) id = listId; }
      if (!id) throw new Error(`list ${op.list} create failed: ${J(errOf(cr))}`);
      row.created = cr.status; row.id = listId = id;
      genToServer[gen] = id;
      const m = readJson(idMapFile); m.genToServer[gen] = id; writeJson(idMapFile, m);
    }
    const live = itemNames((await get(`/flow/2/{acc}/list/${listId}/items${Q}`)).body);
    const outside = live.filter((x) => !op.items.includes(x));
    if (outside.length) throw new Error(`list ${op.list}: live items outside the new set (${outside.join(", ")}); refusing a replace`);
    if (eq([...live].sort(), [...op.items].sort())) row.action = "already";
    else if (APPLY) {
      const put = await kf.call("POST", `/flow/2/{acc}/list/${listId}/items`, { ListItems: op.items }, { retries: 0 });
      const back = itemNames((await get(`/flow/2/{acc}/list/${listId}/items${Q}`)).body);
      row.action = "written"; row.post = put.status; row.readBack = back.length;
      if (!eq([...back].sort(), [...op.items].sort())) throw new Error(`list ${op.list}: items did not read back (${back.length}/${op.items.length})`);
    } else row.action = `would write ${op.items.length} items (live ${live.length}: ${live.join(", ")})`;
    writtenLists.add(listId);
    say(`list ${op.list} (${listId}): ${row.action}`);
  }
  // a server-chosen list id must reach every blob built from genToServer
  const repairedOf = {};
  const nextOf = (id) => { const b = remap(plan.rawOf(id), genToServer); repairedOf[id] = repairText(b, plan.rawOf(id), wordIdsOf(genToServer)); return b; };

  // 2–3. dataforms and the board: append-only merges of the live drafts
  report.steps.dataforms = [];
  for (const [name, fam] of DATAFORMS) {
    const id = idOf(name);
    const row = { flow: id, family: fam };
    report.steps.dataforms.push(row);
    const sh = await get(`/flow/2/{acc}/${fam}/${id}${Q}`);
    if (sh.status !== 200 || sh.body?._application_id !== APP) throw new Error(`${id}: shell GET ${sh.status} / app ${sh.body?._application_id}`);
    const draftPath = `/metadata/2/{acc}/${fam}/${id}/draft`;
    const d = await get(draftPath);
    if (d.status !== 200 || !d.body?.Root) throw new Error(`${id}: draft unreadable ${J(errOf(d))}`);
    const nb = nextOf(id);
    const baseFields = plan.base.forms.find((f) => f.name === name).fields.map((f) => f.id);
    const liveFields = new Set(Object.values(d.body).filter((e) => e?.Kind === "Field").map((e) => e.Id));
    row.drift = { liveFields: liveFields.size, baseFields: baseFields.length, missingLive: baseFields.filter((f) => !liveFields.has(f)) };
    if (row.drift.missingLive.length) throw new Error(`${id}: base IR fields missing live: ${row.drift.missingLive.join(", ")}`);
    const { merged, problems } = mergeAppend(d.body, nb, allowedChanges(name, repairedOf[id]));
    row.repaired = repairedOf[id];
    const newFields = Object.values(nb).filter((e) => e?.Kind === "Field" && !(e.Id in d.body)).map((e) => e.Id);
    row.shell = { name: sh.body?.Name, status: sh.body?.Status };
    row.newFields = newFields; row.problems = problems; row.already = eq(merged, d.body);
    if (problems.length) throw new Error(`${id}: not append-only: ${problems.slice(0, 3).join(" | ")}`);
    say(`${id} "${sh.body?.Name}": +${newFields.length} fields; ${row.already ? "already merged" : APPLY ? "PUT + publish" : "would PUT + publish"}`);
    if (!APPLY) continue;
    if (!row.already) {
      backup(id, d.body);
      const put = await kf.call("PUT", draftPath, merged, { retries: 0 });
      row.put = put.status;
      if (put.status >= 300) throw new Error(`${id}: draft PUT ${J(errOf(put))}`);
    }
    const pub = await kf.call("POST", `/metadata/2/{acc}/${fam}/${id}/publish`, {}, { retries: 0 });
    row.publish = pub.status;
    if (pub.status >= 300) throw new Error(`${id}: publish ${J(errOf(pub))}`);
    const back = (await get(draftPath)).body || {};
    const missing = newFields.filter((f) => !(f in back));
    const wantName = T31.DISPLAY[name];
    const sh2 = wantName ? await get(`/flow/2/{acc}/${fam}/${id}${Q}`) : null;
    row.readBack = { missing, modelName: back[id]?.Name, shellName: sh2?.body?.Name };
    if (missing.length) throw new Error(`${id}: read-back missing ${missing.join(", ")}`);
    if (wantName && back[id]?.Name !== wantName) throw new Error(`${id}: model name ${back[id]?.Name}, expected ${wantName}`);
    // the flow shell keeps its name (T2.5 read back "PG Promotion" on the shell after the model rename; a shell rename is
    // an unprobed write and is left out): the display name lives on the model, which the app reads
    const m = readJson(manifestFile); m[id] = blobHash(remap(plan.rawOf(id), genToServer)); writeJson(manifestFile, m);
    say(`${id}: published; ${newFields.length} new fields read back${wantName ? `; named "${wantName}"` : ""}`);
  }

  // 4. PG Posting Line (new dataform) through the engine
  {
    const row = { flow: POSTING_LINE_ID };
    report.steps.newFlow = row;
    const fl = await get(`/flow/2/{acc}/form/${genToServer[POSTING_LINE_ID] || POSTING_LINE_ID}${Q}`);
    const exists = fl.status === 200 && fl.body?._application_id === APP;
    if (fl.status === 200 && !exists) throw new Error(`${POSTING_LINE_ID}: owned by ${fl.body?._application_id}`);
    row.before = exists ? `exists (${fl.body?.Status})` : `absent (GET ${fl.status})`;
    if (!exists && !APPLY) { row.action = "would create through the engine (apply-ir.mjs guard)"; say(`${POSTING_LINE_ID}: ${row.action}`); }
    if (!exists && APPLY) {
      const { applyInto } = await import("./apply-ir.mjs");
      const stamp = Date.now();
      mkdirSync(bk, { recursive: true });
      copyFileSync(idMapFile, join(bk, `t35-id-map-${stamp}.json`)); copyFileSync(manifestFile, join(bk, `t35-apply-state-${stamp}.json`));
      const before = { ids: readJson(idMapFile), manifest: readJson(manifestFile) };
      const res = await applyInto(subsetIR(next, genToServer), { stateDir: STATE, allowRolePut: false, skipListItems: new Set([...writtenLists, ...Object.values(before.ids.genToServer)]), ignore: ["NO_WORKFLOW", "REF_TARGET_MISSING", "WORKFLOW_MISSED"] });
      const ids = readJson(idMapFile), man = readJson(manifestFile);
      ids.genToServer = { ...before.ids.genToServer, ...ids.genToServer }; ids.app = before.ids.app;
      writeJson(idMapFile, ids); writeJson(manifestFile, { ...before.manifest, ...man });
      Object.assign(genToServer, ids.genToServer);
      row.engine = res.report ? { created: res.report.created, published: res.report.published, errors: res.report.errors, blocked: res.report.blocked } : { validation: res.validation };
      if (!res.ok) throw new Error(`engine apply failed: ${J(res.report?.errors || res.validation?.errors).slice(0, 400)}`);
      say(`${POSTING_LINE_ID}: engine created ${res.report?.created?.length ?? 0}, published ${res.report?.published?.length ?? 0}`);
    }
    if (exists || APPLY) {
      const id = genToServer[POSTING_LINE_ID] || POSTING_LINE_ID;
      const draftPath = `/metadata/2/{acc}/form/${id}/draft`;
      let d = (await get(draftPath)).body || {};
      // Text the engine's gen-id remap corrupted (a bare-word role id inside a Name / Description): repaired from the raw
      // build, keyed by the server ids the draft carries; backed up, PUT, published and read back (fix-1, safety-1).
      const rawByServer = Object.fromEntries(Object.entries(plan.rawOf(POSTING_LINE_ID)).map(([k, v]) => [genToServer[k] || k, v]));
      const original = JSON.parse(J(d));
      const fixed = repairText(d, rawByServer, wordIdsOf(genToServer));
      row.repaired = fixed;
      if (fixed.length && !APPLY) say(`${POSTING_LINE_ID}: would repair ${fixed.join(", ")} (gen-id remap) and publish`);
      if (fixed.length && APPLY) {
        backup(id, original);
        const put = await kf.call("PUT", draftPath, d, { retries: 0 });
        row.repairPut = put.status;
        if (put.status >= 300) throw new Error(`${id}: repair PUT ${J(errOf(put))}`);
        const pub = await kf.call("POST", `/metadata/2/{acc}/form/${id}/publish`, {}, { retries: 0 });
        row.repairPublish = pub.status;
        if (pub.status >= 300) throw new Error(`${id}: publish after repair ${J(errOf(pub))}`);
        d = (await get(draftPath)).body || {};
        const left = repairText(JSON.parse(J(d)), rawByServer, wordIdsOf(genToServer));
        if (left.length) throw new Error(`${id}: read-back still corrupted at ${left.join(", ")}`);
        say(`${POSTING_LINE_ID}: repaired ${fixed.join(", ")}, published, read back clean`);
      }
      const want = T31.POSTING_LINE_FORM.fields.map((f) => f.id);
      row.readBack = { id, missing: want.filter((f) => !(f in d)) };
      if (APPLY && row.readBack.missing.length) throw new Error(`${id}: read-back missing ${row.readBack.missing.join(", ")}`);
    }
  }

  // 5. PG Claim → PG Deduction (replace the graph after the retire procedure)
  {
    const row = {};
    report.steps.process = row;
    const draftPath = `/metadata/2/{acc}/process/${CLAIM_ID}/draft`;
    const sh = await get(`/flow/2/{acc}/process/${CLAIM_ID}${Q}`);
    if (sh.status !== 200 || sh.body?._application_id !== APP) throw new Error(`${CLAIM_ID}: shell GET ${sh.status}`);
    const d = await get(draftPath);
    if (d.status !== 200 || !d.body?.Root) throw new Error(`${CLAIM_ID}: draft unreadable ${J(errOf(d))}`);
    const live = d.body;
    const liveActs = Object.values(live).filter((e) => e?.Kind === "Activity").map((e) => e.Name);
    const replaced = liveActs.includes("Matching");
    row.live = { shell: sh.body?.Name, status: sh.body?.Status, activities: liveActs, graphAlreadyReplaced: replaced, entities: Object.keys(live).length };
    // Reject on the legacy steps (the retire procedure rejects open legacy items through it, P7)
    const rejectCol = Object.values(live).find((e) => e?.Kind === "Column" && e.Type === "Button" && e.Name === "Reject");
    const hiddenOn = (rejectCol?.["Column::Permission"] || []).map((p) => live[p]).filter((p) => p?.Permission === "Hidden").map((p) => live[p.Activity]?.Name).filter((n) => LEGACY_STEPS.includes(n));
    row.legacyRejectHidden = hiddenOn;
    if (!replaced && hiddenOn.length) throw new Error(`${CLAIM_ID}: Reject is Hidden on legacy step(s) ${hiddenOn.join(", ")}: enable it and publish before the retire procedure`);
    // open legacy items (read-only list; the retire procedure's input)
    const open = [];
    for (let pg = 1; pg <= 10; pg++) {
      const r = await get(`/process/2/{acc}/${CLAIM_ID}/myitems/inprogress?apply_preference=false&page_number=${pg}&page_size=200&_application_id=${APP}`);
      if (r.status !== 200) { row.openItems = { error: `GET ${r.status}` }; break; }
      const rs = rows(r.body); open.push(...rs);
      if (rs.length < 200) break;
    }
    if (!row.openItems) {
      const byStep = {};
      for (const it of open) { const k = (it._current_context || []).map((c) => c._context_current_step ?? c._activity_name).filter(Boolean).join(" + ") || String(it._current_step ?? it._status ?? "?"); byStep[k] = (byStep[k] || 0) + 1; }
      row.openItems = { inProgress: open.length, byStep, references: open.map((i) => i.Claim_Reference ?? i._id) };
    }
    say(`${CLAIM_ID} "${sh.body?.Name}": live steps ${J(liveActs)}; open items ${J(row.openItems)}; legacy Reject hidden on ${hiddenOn.length} step(s)`);
    if (APPLY && !replaced && (row.openItems.error || row.openItems.inProgress) && !args.includes("--allow-open")) throw new Error(`${row.openItems.error ?? `${row.openItems.inProgress} legacy claim item(s) still in progress`}: run the app's retire step first (npm run kf:rebase -- retire-claims --apply)`);
    const nb = nextOf(CLAIM_ID);
    const p = planReplace(live, nb, { allowedFieldChanges: T31.BLOB_FIELD_CHANGES[CLAIM] });
    row.plan = { removed: p.removed, removedActivities: p.removedActivities, replacedActivities: p.replacedActivities, added: p.added, changedFields: p.changedFields, foreign: p.foreign, bytes: p.bytes, liveBytes: p.liveBytes, problems: p.problems };
    if (p.problems.length) throw new Error(`${CLAIM_ID}: replace plan: ${p.problems.slice(0, 5).join(" | ")}`);
    say(`${CLAIM_ID} replace plan (live): remove ${J(p.removed)}; add ${J(p.added)}; changed fields ${p.changedFields.length}; foreign kept ${p.foreign.length}; ${(p.bytes / 1e6).toFixed(2)} MB`);
    if (APPLY) {
      backup(CLAIM_ID, live);
      const put = await kf.call("PUT", draftPath, p.merged, { retries: 0 });
      row.put = put.status;
      if (put.status >= 300) throw new Error(`${CLAIM_ID}: draft PUT ${J(errOf(put))}`);
      const { fixStepPerms, stepPermsStatus } = await import("./apply-ir.mjs");
      const fx = await fixStepPerms(CLAIM_ID, { publish: true, backupDir: bk });
      row.fixStepPerms = fx;
      if (fx?.error) throw new Error(`${CLAIM_ID}: fixStepPerms ${J(fx)}`);
      if (fx?.publish === undefined || fx.publish === null) {
        const pub = await kf.call("POST", `/metadata/2/{acc}/process/${CLAIM_ID}/publish`, {}, { retries: 0 });
        row.publish = pub.status;
        if (pub.status >= 300) throw new Error(`${CLAIM_ID}: publish ${J(errOf(pub))}`);
      } else row.publish = fx.publish;
      const back = (await get(draftPath)).body || {};
      const names = Object.values(back).filter((e) => e?.Kind === "Activity").map((e) => e.Name);
      const want = Object.values(T31.EXPECTED_DED);
      const fieldsWant = next.forms.find((f) => f.name === CLAIM).fields.map((f) => f.id);
      const perms = await stepPermsStatus(CLAIM_ID);
      const shell = await get(`/flow/2/{acc}/process/${CLAIM_ID}${Q}`);
      row.readBack = { activities: names, missingSteps: want.filter((n) => !names.includes(n)), legacyLeft: names.filter((n) => LEGACY_STEPS.includes(n) && !want.includes(n)), missingFields: fieldsWant.filter((f) => !(f in back)), perms, publishedAt: back.PublishedAt, shellName: shell.body?.Name, status: shell.body?.Status, modelName: back[CLAIM_ID]?.Name };
      const rb = row.readBack;
      if (rb.missingSteps.length || rb.legacyLeft.length) throw new Error(`${CLAIM_ID}: steps after publish: missing ${rb.missingSteps.join(", ")}; legacy left ${rb.legacyLeft.join(", ")}`);
      if (rb.missingFields.length) throw new Error(`${CLAIM_ID}: fields missing after publish: ${rb.missingFields.join(", ")}`);
      if (!back.PublishedAt || Date.parse(back.PublishedAt) < Date.parse(report.startedAt)) throw new Error(`${CLAIM_ID}: PublishedAt ${back.PublishedAt} predates this run (not published)`);
      if (perms.backrefs !== perms.permissions || perms.unfixedFunctions || perms.booleanComparisons || perms.mandatory) throw new Error(`${CLAIM_ID}: step-permission read-back ${J(perms).slice(0, 300)}`);
      if (rb.modelName !== T31.DISPLAY[CLAIM]) throw new Error(`${CLAIM_ID}: model name after publish ${rb.modelName}, expected ${T31.DISPLAY[CLAIM]}`);
      const m = readJson(manifestFile); m[CLAIM_ID] = blobHash(remap(plan.rawOf(CLAIM_ID), genToServer)); writeJson(manifestFile, m);
      say(`${CLAIM_ID} published (model "${rb.modelName}", shell "${rb.shellName}"): ${names.length} activities; permissions ${perms.backrefs}/${perms.permissions} linked; published ${rb.publishedAt}`);
    }
  }

  // 6. grants (level raises and new rows), then audited
  report.steps.grants = [];
  const rl = await get(`/app_role/2/{acc}/list${Q}&page_size=200&page_number=1`);
  const roleIds = Object.fromEntries(rows(rl.body).map((r) => [r.Name, r._id]));
  const memberOf = async (g) => {
    const fid = genToServer[g.flow] || g.flow;
    const mem = await get(`/flow/2/{acc}/${g.family}/${fid}/member${Q}&page_size=200&page_number=1`);
    return { fid, status: mem.status, have: rows(mem.body).find((x) => x._id === roleIds[g.role]) };
  };
  for (const g of plan.grants) {
    if (!roleIds[g.role]) throw new Error(`role ${g.role} not live`);
    const { fid, status, have } = await memberOf(g);
    const row = { role: g.role, flow: fid, op: g.op, want: `${g.memberRole} ${J(g.permission)}`, have: have ? `${have.Role} ${J(have.Permission)}` : status === 200 ? "none" : `members GET ${status}` };
    report.steps.grants.push(row);
    if (have && have.Role === g.memberRole && eq([...(have.Permission || [])].sort(), [...g.permission].sort())) { row.action = "already"; continue; }
    if (!APPLY) { row.action = status === 200 ? "would grant" : "would grant (flow not live yet)"; continue; }
    const r = await kf.call("POST", `/flow/2/{acc}/${g.family}/${fid}/member/batch${Q}`, [{ _id: roleIds[g.role], Name: g.role, _application_id: APP, Role: g.memberRole, Permission: g.permission, Kind: "AppRole" }], { retries: 0 });
    row.action = `granted ${r.status}`;
    if (r.status >= 300) throw new Error(`grant ${g.role} on ${fid}: ${J(errOf(r))}`);
    const after = await memberOf(g);
    row.audit = after.have ? `${after.have.Role} ${J(after.have.Permission)}` : "missing";
    if (!after.have || after.have.Role !== g.memberRole) throw new Error(`grant ${g.role} on ${fid}: audit ${row.audit}`);
  }
  say(`grants: ${report.steps.grants.map((g) => `${g.role}@${g.flow}: ${g.action}`).join("; ")}`);

  // 7. account-wide names (display names, the new flow, new lists) — dry run only (apply has just used them)
  if (!APPLY) {
    const ex = [];
    for (let pg = 1; pg <= 20; pg++) {
      const r = await get(`/flow/2/{acc}/explore?page_size=200&page_number=${pg}`);
      if (r.status !== 200 || !Array.isArray(r.body)) throw new Error(`explore page ${pg}: ${r.status}`);
      ex.push(...r.body);
      if (r.body.length < 200) break;
    }
    const names = [...Object.values(T31.DISPLAY), POSTING_LINE, ...T31.NEW_LISTS.map(([n]) => n)];
    report.steps.names = names.map((n) => {
      const hits = ex.filter((f) => f.Name === n), foreign = hits.filter((f) => f._application_id !== APP);
      return { name: n, state: foreign.length ? `USED by ${foreign.length} flow(s) in another app` : hits.length ? `used in this app by ${hits.map((h) => h._id).join(", ")}` : "free" };
    });
    const used = report.steps.names.filter((n) => n.state.startsWith("USED"));
    say(`names: ${report.steps.names.filter((n) => n.state === "free").length}/${names.length} free${used.length ? `; ${used.map((n) => `${n.name}: ${n.state}`).join("; ")}` : ""}`);
    if (used.length) throw new Error(`names used in another app: ${used.map((n) => n.name).join(", ")}`);
  }
}

async function main() {
  const report = { mode: APPLY ? "apply" : OFFLINE ? "offline" : "dry-run (read-only GETs)", startedAt: new Date().toISOString(), app: T31.APP_ID, baseRef: BASE_REF, gap: GAP_MS, ok: false };
  try {
    const NEXT_REF = flag("--next-ref");
    const next = NEXT_REF ? gitIr(NEXT_REF) : readJson(IR_PATH);
    const base = gitIr(BASE_REF);
    const idMap = readJson(join(STATE, "id-map.json"));
    // the base proof reads the manifest as committed at the base ref (a resumed --apply has already rewritten the file)
    const manifest = JSON.parse(git(BASE_REF, "runs/promotion-governance/apply-state/apply-state.json"));
    const plan = offlinePlan({ base, next, idMap, manifest });
    plan.base = base;
    report.offline = { problems: plan.problems };
    for (const k of ["irGates", "validate", "otherFlowsUnchanged", "baseProof", "tradeActivity", "deductionGraph", "deductionSummary", "repairs", "dataforms", "processPlan", "newFlow", "grants"]) report.offline[k] = plan[k];
    say(`IR gates: ${plan.irGates.length} problem(s); validateIR ${plan.validate.errors.length} error(s), ${plan.validate.warnings} warning(s) (${plan.validate.knownFalsePositives} known false positives, ${plan.validate.otherWarnings.length} other, none on the T3.1 flows)`);
    say(`other flows unchanged: ${plan.otherFlowsUnchanged ? "yes" : "NO"}; base = apply-state (${BASE_REF}): ${Object.entries(plan.baseProof).map(([id, b]) => `${id} ${b.equal ? (b.manifestRef ? `yes (${b.manifestRef} + ${b.delta.length} step-permission level change(s), D22)` : "yes") : "NO"}`).join(", ")}`);
    say(`PG Trade Activity: additive ${plan.tradeActivity.additive.length} problem(s), T3.1-02 audit ${plan.tradeActivity.audit.length}, T2.1 graph checks ${plan.tradeActivity.graph.length}; permission additions ${plan.tradeActivity.additions} (not republished)`);
    say(`PG Deduction graph: ${plan.deductionSummary.steps} steps (${plan.deductionSummary.userTasks} user tasks), ${plan.deductionSummary.fields} fields, ${(plan.deductionSummary.bytes / 1e3).toFixed(0)} kB; checks: ${plan.deductionGraph.length} problem(s); ext ${J(plan.deductionSummary.ext)}`);
    say(`text repaired after remap: ${Object.entries(plan.repairs).map(([id, r]) => `${id} ${r.length ? r.join(", ") : "none"}`).join("; ")}`);
    for (const [id, d] of Object.entries(plan.dataforms)) say(`${id}: +${d.addedEntities} entities (${d.addedFields.length} fields: ${d.addedFields.join(", ")}); required dropped ${d.requiredDropped.join(", ") || "none"}; changed ${d.changed.length ? d.changed.map((c) => c.slice(0, 90)).join("; ") : "none"}; refused ${d.problems.length}`);
    say(`PG Claim replace plan (base stand-in): remove ${J(plan.processPlan.removed)} (${plan.processPlan.removedActivities.join(", ") || "-"}); kept ids ${plan.processPlan.replacedActivities.join(", ") || "-"}; add ${J(plan.processPlan.added)}; changed fields ${plan.processPlan.changedFields.join("; ")}; ${plan.processPlan.problems.length} problem(s)`);
    say(`new flow ${plan.newFlow.id}: ${plan.newFlow.fields} fields, lists ${plan.newFlow.lists.join(", ")}; subset build = full build (both repaired): ${plan.newFlow.subsetEqualsFull ? "yes" : "NO"}; the engine would create ${plan.newFlow.repairAfterEngine.length ? plan.newFlow.repairAfterEngine.join(", ") : "nothing"} corrupted (repaired on the live draft in step 4)`);
    say(`grants planned: ${plan.grants.map((g) => `${g.role} -> ${g.model} ${g.op} ${g.level} (${g.family} ${g.memberRole} ${J(g.permission)})`).join("; ")}`);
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
