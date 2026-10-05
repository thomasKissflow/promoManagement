#!/usr/bin/env node
// Phase 5 seeding, step 3 (DRY RUN, fully offline): seed-world.json + derived.json + the IR + mapping.mjs →
//   runs/promotion-governance/seed/payloads/<flow>.json   one file per flow, dependency-ordered, live-ready shapes
//   runs/promotion-governance/seed/plan.json              order, counts, process step walks, per-role calls, request estimate
//   runs/promotion-governance/seed/validation.json        every check below, with a proposed fix per gap
//
// usage   node tooling/kf/seed/build-payloads.mjs [--ir <app-spec.json>] [--seed <dir>] [--strict]
//         --strict exits 1 when validation has errors (default: exit 0 and report).
//
// Never calls Kissflow, never reads .env. References stay placeholders ({$ref}/{$kfId}); the live step resolves them.
//
// Checks (validation.json):
//   field.unknown / field.type / field.readonly   every mapped field id exists on the IR flow with a compatible type,
//                                                 and is writable (no formula, SequenceNumber, Attachment, Image)
//   list.value / list.nomap                       every Select value is an exact item of its IR list
//   ref.unresolved / ref.order / kfid.*           every reference resolves to a record in the payload set, created before it
//   required.missing / mandatory.missing          IR required fields; step-level Mandatory fields at each submitted step
//   step.scope / step.target                      process fields writable only at the steps where their section is Editable
//   step.scope.accepted (info)                    such a field left blank because a related record holds it (GATE-15)
//   number.range / number.nan                     sanity ranges by field-name family
//   key.missing / key.duplicate                   the business key that makes the live step idempotent
//   consistency                                   seed history vs routing, engine vs stored decisions, totals vs lines
//   seed.unmapped / ir.unmapped                   explicit lists, never hidden
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as M from "./mapping.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const IR_PATH = resolve(flag("--ir") || join(ROOT, "runs/current/app-spec.json"));
const SEED_DIR = resolve(flag("--seed") || join(ROOT, "runs/promotion-governance/seed"));
const STRICT = args.includes("--strict");
// the engine's slug (engine/ is a git-ignored materialized copy); the fallback is the same rule, verbatim
const { slug } = await import(pathToFileURL(join(ROOT, "engine/util.mjs")).href).catch(() => ({ slug: (n) => String(n).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/_+/g, "_") || "Field" }));

const ir = JSON.parse(readFileSync(IR_PATH, "utf8"));
const world = JSON.parse(readFileSync(join(SEED_DIR, "seed-world.json"), "utf8"));
const derivedValues = JSON.parse(readFileSync(join(SEED_DIR, "derived.json"), "utf8"));

// ── IR index ────────────────────────────────────────────────────────────────────────────────────────────────
const FORMS = new Map(ir.forms.map((f) => [f.name, f]));
const LISTS = new Map(ir.lists.map((l) => [l.name, new Set(l.items)]));
const fieldOf = (flow, id) => FORMS.get(flow)?.fields.find((x) => x.id === id);
const flowId = (name) => FORMS.get(name)?.id || `${slug(name)}_A00`;
const family = (f) => (f.flowType === "Process" ? "process" : f.flowType === "Case" || f.flowType === "Board" ? "case" : "form");
const WAVE = new Map();
for (const w of ir.architecture?.build_order || []) for (const it of w.items || []) { const m = /^(PG [A-Za-z\- ]+?)(?:\s*\(|$)/.exec(it); if (m && FORMS.has(m[1].trim())) WAVE.set(m[1].trim(), w.wave); }
const roleOfActor = (a) => a; // IR step actors are role names already

// ── issue log ───────────────────────────────────────────────────────────────────────────────────────────────
const issues = [];
const issue = (severity, code, where, message, extra = {}) => issues.push({ severity, code, ...where, message, ...extra });

// ── context with seed-field access tracking (for the explicit "unmapped seed fields" list) ──────────────────
const accessed = Object.fromEntries(Object.keys(world).map((k) => [k, new Set()]));
const proxies = {};
function proxify(coll, rec) {
  return new Proxy(rec, { get(t, p, rcv) { if (typeof p === "string" && Object.prototype.hasOwnProperty.call(t, p)) accessed[coll].add(p); return Reflect.get(t, p, rcv); } });
}
const ctx = {
  d: derivedValues,
  all: (coll) => (proxies[coll] ||= (world[coll] || []).map((r) => proxify(coll, r))),
  get: (coll, id) => (id === null || id === undefined ? undefined : ctx.all(coll).find((r) => r.id === id))
};

// ── evaluate the map ────────────────────────────────────────────────────────────────────────────────────────
const TYPE_OK = {
  text: ["Text", "Textarea", "Email"], num: ["Number", "Currency"], pct: ["Number"], date: ["Date"], dt: ["DateTime"],
  bool: ["Boolean", "Checkbox"], list: ["Select"], multi: ["Multiselect"], ref: ["Reference"], kfid: ["Text", "Textarea"]
};
const flows = new Map(); // flow name → { name, sources, key, rows, spec }
const collectionPlan = {};
const refsSeen = []; // { flow, rowSeedId, field, target:{flow, seedId}, kind:'ref'|'kfid' }

for (const [coll, spec] of Object.entries(M.COLLECTIONS)) {
  if (spec.notSeeded) { collectionPlan[coll] = { seeded: false, reason: spec.notSeeded, records: (world[coll] || []).length }; continue; }
  if (spec.mergeInto) { collectionPlan[coll] = { seeded: "merged", into: spec.mergeInto, reason: spec.why, records: (world[coll] || []).length }; continue; }
  const srcColl = spec.fromCollection || coll;
  const form = FORMS.get(spec.flow);
  if (!form) { issue("error", "flow.unknown", { flow: spec.flow, collection: coll }, `mapped flow "${spec.flow}" is not in the IR`); continue; }
  // static field checks (once per mapping entry)
  for (const [fid, fs] of Object.entries(spec.fields)) {
    const f = fieldOf(spec.flow, fid);
    const where = { flow: spec.flow, field: fid, collection: coll };
    if (!f) { issue("error", "field.unknown", where, `field id ${fid} does not exist on ${spec.flow}`); continue; }
    if (!TYPE_OK[fs.t]?.includes(f.type)) issue("error", "field.type", where, `transform "${fs.t}" is not compatible with IR type ${f.type}`);
    if (f.formula || ["SequenceNumber", "Attachment", "Image"].includes(f.type)) issue("error", "field.readonly", where, `${fid} is ${f.formula ? "a formula" : f.type}: never written`);
    if ((fs.t === "list" || fs.t === "multi") && f.referredList !== fs.list) issue("error", "field.type", where, `mapped to list "${fs.list}" but the IR field uses "${f.referredList}"`);
    if (fs.t === "ref" && f.ref !== fs.flow) issue("error", "field.type", where, `mapped to reference flow "${fs.flow}" but the IR field references "${f.ref}"`);
  }
  let entry = flows.get(spec.flow);
  if (!entry) { entry = { name: spec.flow, form, sources: [], key: spec.key, rows: [], target: spec.target, board: spec.board }; flows.set(spec.flow, entry); }
  entry.sources.push(coll);
  let count = 0;
  for (const r of ctx.all(srcColl)) {
    if (spec.filter && !spec.filter(r, ctx)) continue; // derived collections (requestedEnvelopes) take only some records
    let subs;
    try { subs = spec.rows ? spec.rows(r, ctx) : [r]; } catch (e) { issue("error", "transform.error", { flow: spec.flow, collection: coll, seedId: r.id }, `rows(): ${e.message}`); continue; }
    subs.forEach((x, i) => {
      const seedId = spec.seedIdOf ? spec.seedIdOf(x, ctx) : spec.rows && subs.length > 1 ? `${r.id}#${i + 1}` : spec.fromCollection && spec.rows ? `${r.id}#${i + 1}` : r.id;
      const row = { seedId, source: coll, fields: {}, derived: [], constants: [] };
      for (const [fid, fs] of Object.entries(spec.fields)) {
        const where = { flow: spec.flow, field: fid, seedId };
        let raw;
        try { raw = fs.get ? fs.get(x, ctx) : undefined; } catch (e) { issue("error", "transform.error", where, e.message); continue; }
        let val;
        try { val = transform(fs, raw, x, where); } catch (e) { issue("error", "transform.error", where, e.message); continue; }
        if (val === undefined) continue;
        row.fields[fid] = val;
        if (fs.derived) row.derived.push(fid);
        if (fs.constant) row.constants.push(fid);
      }
      row.key = Object.fromEntries(spec.key.map((k) => [k, row.fields[k]]));
      entry.rows.push(row);
      count++;
    });
  }
  collectionPlan[coll] = { seeded: true, flow: spec.flow, records: (world[srcColl] || []).length, rows: count, ...(spec.fromCollection ? { from: srcColl } : {}), ...(spec.filter ? { filtered: true } : {}) };
}

function transform(fs, raw, x, where) {
  switch (fs.t) {
    case "text": return M.TRANSFORMS.text(raw);
    case "num": { const v = M.TRANSFORMS.num(raw, fs); if (v !== undefined && !Number.isFinite(v)) { issue("error", "number.nan", where, `not a finite number: ${raw}`); return undefined; } return v; }
    case "pct": { const v = M.TRANSFORMS.pct(raw); if (v !== undefined && !Number.isFinite(v)) { issue("error", "number.nan", where, `not a finite number: ${raw}`); return undefined; } return v; }
    case "bool": return M.TRANSFORMS.bool(raw);
    case "date": return M.TRANSFORMS.date(raw);
    case "dt": return M.TRANSFORMS.dt(raw);
    case "list": {
      if (raw === null || raw === undefined) return undefined;
      const v = fs.map ? fs.map[raw] : raw;
      if (v === undefined) { issue("error", "list.nomap", where, `seed value "${raw}" has no item in ${fs.list}`, { seedValue: raw, list: fs.list }); return undefined; }
      if (!LISTS.get(fs.list)?.has(v)) { issue("error", "list.value", where, `"${v}" is not an item of ${fs.list}`, { value: v, list: fs.list }); return undefined; }
      return v;
    }
    case "multi": { // an array of seed keys → list items; an empty array is blank
      if (raw === null || raw === undefined) return undefined;
      if (!Array.isArray(raw)) { issue("error", "list.nomap", where, `Multiselect seed value is not an array: ${JSON.stringify(raw)}`, { list: fs.list }); return undefined; }
      const out = [];
      for (const k of raw) {
        const v = fs.map ? fs.map[k] : k;
        if (v === undefined) { issue("error", "list.nomap", where, `seed value "${k}" has no item in ${fs.list}`, { seedValue: k, list: fs.list }); continue; }
        if (!LISTS.get(fs.list)?.has(v)) { issue("error", "list.value", where, `"${v}" is not an item of ${fs.list}`, { value: v, list: fs.list }); continue; }
        out.push(v);
      }
      return out.length ? out : undefined;
    }
    case "ref": {
      if (raw === null || raw === undefined) return undefined;
      refsSeen.push({ ...where, kind: "ref", target: { flow: fs.flow, seedId: raw } });
      return { $ref: { flow: fs.flow, seedId: raw } };
    }
    case "kfid": {
      if (raw === null || raw === undefined) return undefined;
      const flow = fs.flow || fs.flowOf?.(x, ctx);
      if (!flow) { issue("error", "kfid.unresolved", where, `no host flow for soft key ${raw}`); return undefined; }
      refsSeen.push({ ...where, kind: "kfid", target: { flow, seedId: raw } });
      return { $kfId: { flow, seedId: raw } };
    }
  }
  throw new Error(`unknown transform ${fs.t}`);
}

// ── process step walks (fields written only where their section is Editable) ─────────────────────────────────
function stagesOf(form) {
  const out = [];
  for (const st of form.workflow?.steps || []) {
    if (st.branches) out.push(st.branches.flatMap((b) => b.steps));
    else out.push([st]);
  }
  return out;
}
const nameToId = (form, n) => form.fields.find((f) => f.name === n)?.id;
function condHolds(cond, fields) {
  const m = /^\s*(\w+)\s*(=|>|<|>=|<=)\s*(-?\d+(?:\.\d+)?)\s*$/.exec(cond || "");
  if (!m) return { ok: false, known: false };
  const v = fields[m[1]];
  if (v === undefined) return { ok: false, known: false, field: m[1] };
  const n = Number(m[3]);
  const ok = m[2] === "=" ? v === n : m[2] === ">" ? v > n : m[2] === "<" ? v < n : m[2] === ">=" ? v >= n : v <= n;
  return { ok, known: true, field: m[1] };
}
function walkProcess(entry, row) {
  const form = entry.form;
  const stages = stagesOf(form);
  const allSteps = stages.flat();
  const sectionOf = (fid) => fieldOf(form.name, fid)?.section;
  const editableAt = (st, sec) => st.field_permissions?.[sec] === "Editable";
  const srcRec = ctx.get(row.source, row.seedId);
  const target = entry.target(srcRec, ctx) || { step: null, why: "no target" };
  const where = { flow: form.name, seedId: row.seedId };
  const idx = stages.findIndex((s) => s.some((x) => x.name === target.step));
  if (idx < 0) { issue("error", "step.target", where, `target step "${target.step}" is not a step of ${form.name} (${target.why})`); return null; }
  const remaining = new Set(Object.keys(row.fields));
  const walk = [];
  let submits = 0;
  for (let i = 0; i <= idx; i++) {
    for (const st of stages[i]) {
      const isTarget = i === idx;
      if (st.condition) {
        const c = condHolds(st.condition, row.fields);
        if (!c.known) issue("error", "mandatory.missing", { ...where, field: c.field }, `condition "${st.condition}" on ${st.name} cannot be evaluated (value missing)`);
        if (!c.ok) { if (isTarget && st.name === target.step) issue("error", "step.target", where, `target ${st.name} is skipped by its condition "${st.condition}"`); walk.push({ step: st.name, skipped: `condition ${st.condition} is false` }); continue; }
      }
      if (st.name === "Closed" || !st.actor) { walk.push({ step: st.name, terminal: true }); continue; }
      const write = {};
      for (const fid of [...remaining]) { if (editableAt(st, sectionOf(fid))) { write[fid] = row.fields[fid]; remaining.delete(fid); } }
      const action = isTarget && st.name === target.step ? (target.action === "reject" ? "reject" : "stop") : "submit";
      if (action === "submit" || action === "reject") {
        // step-level Mandatory fields must hold a value when the step is completed
        for (const [n, perm] of Object.entries(st.field_permissions || {})) if (perm === "Mandatory") { const fid = nameToId(form, n); if (fid && row.fields[fid] === undefined) issue("error", "mandatory.missing", { ...where, field: fid }, `${fid} is Mandatory at ${st.name} and has no value`); }
      }
      if (action === "submit") submits++;
      walk.push({ stage: i, step: st.name, actor: st.actor, write, action });
    }
  }
  // required IR fields are validated at the first submit
  for (const f of form.fields.filter((f) => f.required)) if (row.fields[f.id] === undefined) issue(submits > 0 ? "error" : "warning", "required.missing", { ...where, field: f.id }, `${f.id} is required${submits > 0 ? " (validated at the StartEvent submit)" : " (item stays a draft at the StartEvent, so Kissflow will not enforce it yet)"}`);
  // anything not written is dropped: its section is not Editable on the path to the target. Judged after every
  // row is built (stepDrops below): accepted when a related record holds the value (mapping.STEP_SCOPE_ACCEPTED, GATE-15)
  for (const fid of remaining) {
    const sec = sectionOf(fid);
    const at = allSteps.filter((s) => editableAt(s, sec)).map((s) => s.name);
    stepDrops.push({ where: { ...where, field: fid }, value: row.fields[fid], text: `section "${sec}" is Editable only at ${at.join(" / ") || "no step"}; the item stops at ${target.step}` });
    delete row.fields[fid];
  }
  const create = walk[0]?.write || {};
  const start = { step: walk[0]?.step, actor: walk[0]?.actor, action: walk[0]?.action };
  return { target: { step: target.step, action: target.action, why: target.why }, start, create, steps: walk.slice(1).map(({ stage, ...s }) => ({ ...s, stage })), submits };
}

// ── assemble payload rows per family ────────────────────────────────────────────────────────────────────────
const stepDrops = []; // { where, value, text } — fields a step walk cannot write (judged below)
for (const entry of flows.values()) {
  const fam = family(entry.form);
  for (const row of entry.rows) {
    if (fam === "process") {
      const w = walkProcess(entry, row);
      if (w) Object.assign(row, { create: w.create, start: w.start, steps: w.steps, target: w.target });
      else row.create = { ...row.fields };
    } else {
      for (const f of entry.form.fields.filter((f) => f.required)) if (row.fields[f.id] === undefined) issue("error", "required.missing", { flow: entry.name, seedId: row.seedId, field: f.id }, `${f.id} is required`);
      row.create = row.fields;
      if (fam === "case") { const src = ctx.get(row.source, row.seedId); row.moves = M.BOARD_PATH[row.source]?.(src) ?? []; row.targetStatus = row.moves.at(-1) || entry.form.statuses?.[0]?.name; for (const mv of row.moves) if (!(entry.form.statuses || []).some((s) => s.name === mv)) issue("error", "step.target", { flow: entry.name, seedId: row.seedId }, `board status "${mv}" is not defined on ${entry.name}`); }
    }
  }
}

// ── step-scope drops: accepted when a related record holds the value (GATE-15), otherwise a warning ────────────
const linkOf = (v) => v?.$ref?.seedId ?? v?.$kfId?.seedId;
const stepScopeAccepted = [];
for (const d of stepDrops) {
  const acc = M.STEP_SCOPE_ACCEPTED?.[d.where.flow]?.[d.where.field];
  let holder = null;
  if (acc) {
    const linked = (flows.get(acc.holder)?.rows || []).filter((r) => linkOf(r.fields[acc.via]) === d.where.seedId && (!acc.where || acc.where(r.fields)));
    if (acc.check === "reverse") { const row = linked.find((r) => r.seedId === linkOf(d.value)); if (row) holder = `${acc.holder} ${row.seedId}.${acc.via} → ${d.where.seedId}`; }
    else if (acc.check === "sum") { const s = linked.reduce((a, r) => a + (Number(r.fields[acc.field]) || 0), 0); if (linked.length && Math.abs(s - d.value) < 0.005) holder = `${acc.holder} ${linked.map((r) => r.seedId).join(" + ")}: sum of ${acc.field} = ${s}`; }
    else { const row = linked.find((r) => r.fields[acc.field] === d.value); if (row) holder = `${acc.holder} ${row.seedId}.${acc.field}`; }
  }
  if (holder) {
    issue("info", "step.scope.accepted", d.where, `not written on the item (${d.text}); stored on ${holder}: ${acc.why} (GATE-15)`, { value: d.value, holder });
    stepScopeAccepted.push({ ...d.where, value: d.value, holder, why: acc.why });
  } else issue("warning", "step.scope", d.where, `dropped: ${d.text}${acc ? `; the accepted holder (${acc.holder}) does not carry the value` : ""}`, { value: d.value });
}

// ── keys ────────────────────────────────────────────────────────────────────────────────────────────────────
for (const entry of flows.values()) {
  for (const k of entry.key) { const f = fieldOf(entry.name, k); if (!f) issue("error", "key.missing", { flow: entry.name, field: k }, `key field ${k} is not on the flow`); else if (!["Text", "Textarea", "Email", "Reference", "Number", "Date"].includes(f.type)) issue("error", "key.missing", { flow: entry.name, field: k }, `key field ${k} has type ${f.type}`); }
  const seen = new Map();
  for (const row of entry.rows) {
    const kv = entry.key.map((k) => row.fields[k] ?? row.create?.[k]);
    if (kv.some((v) => v === undefined)) { issue("error", "key.missing", { flow: entry.name, seedId: row.seedId }, `business key ${entry.key.join("+")} has no value`); continue; }
    const s = JSON.stringify(kv);
    if (seen.has(s)) issue("error", "key.duplicate", { flow: entry.name, seedId: row.seedId }, `business key ${s} repeats ${seen.get(s)}`);
    else seen.set(s, row.seedId);
  }
}

// ── dependency order (IR references + soft keys actually used), tie-break by IR build wave ─────────────────
const present = new Set([...flows.keys()]);
const deps = new Map([...present].map((f) => [f, new Set()]));
for (const f of present) for (const fld of FORMS.get(f).fields) if (fld.type === "Reference" && present.has(fld.ref) && fld.ref !== f) deps.get(f).add(fld.ref);
for (const r of refsSeen) if (present.has(r.target.flow) && r.target.flow !== r.flow) {
  // soft keys written inside a process step walk only need the target to exist before phase B; still order them first when acyclic
  deps.get(r.flow).add(r.target.flow);
}
const order = [];
{
  const indeg = new Map([...present].map((f) => [f, deps.get(f).size]));
  const rank = (f) => [WAVE.get(f) ?? 99, ir.forms.findIndex((x) => x.name === f)];
  const ready = () => [...indeg.entries()].filter(([f, d]) => d === 0 && !order.includes(f)).map(([f]) => f).sort((a, b) => { const [wa, ia] = rank(a), [wb, ib] = rank(b); return wa - wb || ia - ib; });
  while (order.length < present.size) {
    const r = ready();
    if (!r.length) { const cyc = [...present].filter((f) => !order.includes(f)); issue("error", "ref.order", { flow: cyc.join(", ") }, "reference cycle between these flows"); order.push(...cyc); break; }
    const f = r[0]; order.push(f);
    for (const g of present) if (deps.get(g).has(f)) indeg.set(g, indeg.get(g) - 1);
  }
}
const pos = new Map(order.map((f, i) => [f, i]));

// ── reference resolution + ordering ────────────────────────────────────────────────────────────────────────
const rowIndex = new Map(); // `${flow}\u0000${seedId}` → index within flow
for (const entry of flows.values()) entry.rows.forEach((r, i) => rowIndex.set(`${entry.name}\u0000${r.seedId}`, i));
const inCreate = (flow, seedId, field) => { const e = flows.get(flow); const row = e?.rows[rowIndex.get(`${flow}\u0000${seedId}`)]; return row ? Object.prototype.hasOwnProperty.call(row.create || {}, field) : false; };
const stillWritten = (flow, seedId, field) => { const e = flows.get(flow); const row = e?.rows[rowIndex.get(`${flow}\u0000${seedId}`)]; if (!row) return false; return field in (row.create || {}) || (row.steps || []).some((s) => field in (s.write || {})); };
for (const r of refsSeen) {
  if (!stillWritten(r.flow, r.seedId, r.field)) continue; // dropped by step scope (already reported)
  const where = { flow: r.flow, seedId: r.seedId, field: r.field };
  const ti = rowIndex.get(`${r.target.flow}\u0000${r.target.seedId}`);
  if (ti === undefined) { issue("error", r.kind === "ref" ? "ref.unresolved" : "kfid.unresolved", where, `${r.kind === "ref" ? "reference" : "soft key"} target ${r.target.flow} "${r.target.seedId}" is not in the payload set`, { target: r.target }); continue; }
  if (!inCreate(r.flow, r.seedId, r.field)) continue; // written in phase B (step walk): every create has happened by then
  const before = pos.get(r.target.flow) < pos.get(r.flow) || (r.target.flow === r.flow && ti < rowIndex.get(`${r.flow}\u0000${r.seedId}`));
  if (!before) issue("error", r.kind === "ref" ? "ref.order" : "kfid.order", where, `target ${r.target.flow} "${r.target.seedId}" is created after this row`);
}

// ── number sanity ───────────────────────────────────────────────────────────────────────────────────────────
function rangeOf(fid) {
  if (/^Latitude$/.test(fid)) return [22, 27, "UAE latitude"];
  if (/^Longitude$/.test(fid)) return [51, 57, "UAE longitude"];
  if (/Confidence|^Confidence_Score$/.test(fid)) return [0, 1, "confidence 0..1"];
  if (/^Days_Offset$/.test(fid)) return [-365, 365, "signed day offset (a reminder before the date is negative)"];
  if (/Uplift|ROI|Variance|Delta/.test(fid)) return [-1000, 1000, "signed ratio / percentage"];
  if (/_Pct$/.test(fid)) return [0, 100, "percentage points"];
  if (/^Authority_Required$|Authority_Step_Required|^Escalated$/.test(fid)) return [0, 1, "0/1 routing flag"];
  if (/Authority_Level|Level_Code/.test(fid)) return [0, 3, "authority level code"];
  if (/Amount|Spend|Cap|Fee|Price|Cost|Budget|Total|Commitments|Value$/.test(fid)) return [0, 1e9, "AED ≥ 0"];
  if (/Quantity|Count|Units|Volume|Stores|Total|Done|Order|Attempt|Days|Year|Issues|Touched|Radius/.test(fid)) return [0, 1e8, "non-negative count"];
  return null;
}
for (const entry of flows.values()) for (const row of entry.rows) {
  const vals = { ...row.create }; for (const s of row.steps || []) Object.assign(vals, s.write);
  for (const [fid, v] of Object.entries(vals)) {
    if (typeof v !== "number") continue;
    const rg = rangeOf(fid);
    if (rg && (v < rg[0] || v > rg[1])) issue(/Uplift|ROI/.test(fid) ? "warning" : "error", "number.range", { flow: entry.name, seedId: row.seedId, field: fid }, `${v} is outside ${rg[2]} [${rg[0]}, ${rg[1]}]`, { value: v });
    if (/Year|Order|Count|Quantity|Stores|Units_Per_Case|Done|Total$|Attempt|Days|Touched|Issues/.test(fid) && !/Amount|Price|Cost|Spend/.test(fid) && !Number.isInteger(v)) issue("warning", "number.range", { flow: entry.name, seedId: row.seedId, field: fid }, `${v} is not a whole number`, { value: v });
  }
}

// ── consistency checks (seed history vs the numbers Kissflow will route on) ─────────────────────────────────
for (const p of world.promotions) {
  const d = derivedValues.authority[p.id];
  const hadAuthority = p.approvals.some((a) => a.step === "authority") || p.status === "pending_authority";
  const passedFunds = p.approvals.some((a) => a.step === "funds" && a.decision.startsWith("approved"));
  if (d && hadAuthority && d.authorityRequired !== 1) issue("error", "consistency", { flow: "PG Promotion", seedId: p.id, field: "Authority_Required" }, "the seed history has an authority step but authorityForPromotion() says none: Kissflow would skip Authority Approval");
  if (d && passedFunds && !hadAuthority && d.authorityRequired === 1 && ["approved", "closed"].includes(p.status)) issue("error", "consistency", { flow: "PG Promotion", seedId: p.id, field: "Authority_Required" }, "approved without an authority step, but authorityForPromotion() requires one: the step walk would stop at Authority Approval");
}
for (const m of world.matchResults) {
  const eng = derivedValues.matches[m.claimLineId];
  if (!eng) continue;
  const clean = Object.values(eng.checks).every((s) => s === "pass") && !eng.duplicateOfLineId;
  if (m.agentDecision === "straight_through" && !clean) issue("warning", "consistency", { flow: "PG Match Result", seedId: m.id, field: "Match_Outcome" }, `stored straight_through but the engine checks are ${JSON.stringify(eng.checks)}`);
  if ((m.duplicateOfLineId ?? null) !== (eng.duplicateOfLineId ?? null)) issue("warning", "consistency", { flow: "PG Match Result", seedId: m.id }, `stored duplicateOf ${m.duplicateOfLineId} vs engine ${eng.duplicateOfLineId}`);
}
for (const c of world.claims) {
  const s = world.claimLines.filter((l) => l.claimId === c.id).reduce((a, l) => a + l.claimedAmount, 0);
  if (Math.abs(s - c.documentTotal) > 0.005) issue("warning", "consistency", { flow: "PG Claim", seedId: c.id, field: "Claimed_Total" }, `document total ${c.documentTotal} ≠ sum of lines ${s}`);
}
for (const env of world.supportEnvelopes) {
  const row = flows.get("PG Support Envelope")?.rows.find((r) => r.seedId === env.id);
  const committed = (row?.fields.Approved_Commitments ?? 0) + (row?.fields.Pending_Commitments ?? 0);
  if (derivedValues.envelopes[env.id] && Math.abs(committed - derivedValues.envelopes[env.id].committed) > 0.005) issue("error", "consistency", { flow: "PG Support Envelope", seedId: env.id }, `Approved + Pending ${committed} ≠ envelopePosition().committed ${derivedValues.envelopes[env.id].committed}`);
}

// ── unmapped seed fields / unmapped IR fields (explicit) ────────────────────────────────────────────────────
const seedUnmapped = [];
for (const [coll, recs] of Object.entries(world)) {
  const spec = M.COLLECTIONS[coll];
  if (!spec || spec.notSeeded) continue;
  const keys = new Set(recs.flatMap((r) => Object.keys(r)));
  const declared = Object.fromEntries(Object.entries(M.COLLECTIONS).filter(([, s]) => (s.fromCollection || null) === null).filter(([k]) => k === coll).flatMap(([, s]) => Object.entries(s.unmapped || {})));
  for (const k of keys) {
    const read = accessed[coll].has(k);
    if (declared[k]) seedUnmapped.push({ collection: coll, field: k, read, note: declared[k] });
    else if (!read) { seedUnmapped.push({ collection: coll, field: k, read, note: "UNDECLARED: never read by the mapping" }); issue("warning", "seed.unmapped", { collection: coll, field: k }, "seed field never read and not declared in mapping.unmapped"); }
  }
}
const irUnmapped = [];
for (const f of ir.forms) {
  const entry = flows.get(f.name);
  const mapped = new Set(Object.values(M.COLLECTIONS).filter((s) => s.flow === f.name).flatMap((s) => Object.keys(s.fields)));
  const writable = f.fields.filter((x) => !x.formula && !["SequenceNumber"].includes(x.type));
  const un = writable.filter((x) => !mapped.has(x.id));
  irUnmapped.push({ flow: f.name, seeded: Boolean(entry), rows: entry?.rows.length ?? 0, unmappedRequired: un.filter((x) => x.required).map((x) => x.id), unmapped: un.map((x) => `${x.id}:${x.type}`) });
  if (entry) for (const x of un.filter((x) => x.required)) issue("error", "ir.unmapped", { flow: f.name, field: x.id }, `required IR field ${x.id} has no mapping`);
  if (!entry) issue("info", "flow.empty", { flow: f.name }, "no seed source: the flow stays empty after seeding");
}

// ── proposals: one per root cause (don't change IR or seed here — propose) ─────────────────────────────────
const PROPOSALS = [
  { match: (i) => i.flow === "PG Sell-Out" && i.field === "Store", gap: "PG Sell-Out requires Store, but the seed sell-out is weekly per SKU × retail partner (no store).", fix: "IR: add Reference 'Retail Partner' → PG Retail Partner and make Store optional (the UI's matching and uplift engines read partner-level sell-out). Alternative (seed): generate store-level weeks, which changes every engine number (D18)." },
  { match: (i) => i.flow === "PG ERP Invoice" && i.field === "Store", gap: "PG ERP Invoice requires Store, but the simulated ERP invoices are distributor → retail partner (no store).", fix: "IR: make Store optional (Retail_Partner is already required). The matching engine reads partner-level invoices." },
  { match: (i) => i.flow === "PG Promotion Line" && i.field === "SKU", gap: "PG Promotion Line requires SKU, but store-level lines (display, listing, sampling, flyer, loyalty) have no SKU in the seed (PromotionLine.skuId is null by design).", fix: "IR: make PG Promotion Line.SKU optional (Mechanic is the required discriminator)." },
  { match: (i) => i.flow === "PG Mechanic" && i.field === "Claim_Calc_Rule", gap: "PG Claim Calc Rule has 4 items; the seed and the claim-calc engine use 8 formulas.", fix: "IR: add 'Units above Threshold x Rate', 'Fixed Fee', 'Sessions x Cost', 'Spend x Co-op Rate' to PG Claim Calc Rule (and 'Fixed Fee per SKU per Store' stays for listing)." },
  { match: (i) => i.flow === "PG Envelope Request" && i.field === "Support_Envelope", gap: "A pending 'New Envelope' request (ER-2026-017) has no envelope yet, but PG Envelope Request.Support_Envelope is required and validated at submit.", fix: "Seed: add a Requested support envelope for ER-2026-017 (PG Envelope Status already has 'Requested'), or IR: make Support_Envelope optional for Request Type = New Envelope." },
  { match: (i) => i.flow === "PG Store Readiness" && i.field === "Promotion_Line", gap: "PG Store Readiness requires Promotion Line, but readiness is per promotion × store in the seed (BR12) and a store can carry several lines or none.", fix: "IR: make Promotion_Line optional on PG Store Readiness (Promotion + Store are required and identify the row)." }
];
const gapIssues = issues.filter((i) => i.severity === "error");
const gaps = [];
for (const p of PROPOSALS) { const hit = gapIssues.filter(p.match); if (hit.length) gaps.push({ gap: p.gap, fix: p.fix, errors: hit.length, examples: hit.slice(0, 3).map((i) => `${i.flow}${i.seedId ? ` ${i.seedId}` : ""}${i.field ? `.${i.field}` : ""}: ${i.message}`) }); }
const covered = new Set(gapIssues.filter((i) => PROPOSALS.some((p) => p.match(i))));
const rest = gapIssues.filter((i) => !covered.has(i));
const byCode = {};
for (const i of rest) (byCode[`${i.code} ${i.flow ?? ""}.${i.field ?? ""}`] ||= []).push(i);
for (const [k, list] of Object.entries(byCode)) gaps.push({ gap: `${k.trim()}: ${list[0].message}`, fix: "see issue detail", errors: list.length, examples: list.slice(0, 3).map((i) => `${i.seedId ?? ""} ${i.message}`) });

// ── write payload files ─────────────────────────────────────────────────────────────────────────────────────
const OUT = join(SEED_DIR, "payloads");
if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const Q = "?_application_id={app}";
const files = [];
for (const [i, name] of order.entries()) {
  const e = flows.get(name); const fam = family(e.form); const id = flowId(name);
  const endpoints = fam === "form"
    ? { create: `POST /form/2/{acc}/${id}/batch${Q}`, createBody: "array of rows, each with _is_created:true, at most 50 per call, calls sequential", readBack: `POST /form/2/{acc}/${id}/allitems/list${Q}&page_size=200&page_number={n}` }
    : fam === "process"
      ? { create: `POST /process/2/{acc}/${id}${Q}`, update: `POST /process/2/{acc}/${id}/{item}/{activityInstance}${Q}`, submit: `POST /process/2/{acc}/${id}/{item}/{activityInstance}/submit${Q}`, next: `GET /process/2/{acc}/${id}/{item}/{previousActivityInstance}${Q}&_response_type=full → _current_context[]`, reject: "UNVERIFIED over REST (SDK rejectItem); see SEEDING-PLAN" }
      : { create: `POST /case/2/{acc}/${id}${Q}`, statuses: `GET /metadata/2/{acc}/case/${id}_flow_A00/draft (status ids; probe Q7)`, move: `POST /case/2/{acc}/${id}/{item}/{currentStatusId}/move${Q} {_status_id}`, readBack: `GET /case/2/{acc}/${id}/{item}${Q}` };
  const rows = e.rows.map((r) => {
    const base = { seedId: r.seedId, source: r.source, key: r.key };
    if (r.derived.length) base.derivedFields = r.derived;
    if (r.constants.length) base.constantFields = r.constants;
    if (fam === "process") return { ...base, target: r.target, start: r.start, create: r.create, steps: (r.steps || []).map(({ stage, ...s }) => s) };
    if (fam === "case") return { ...base, create: r.create, moves: r.moves, targetStatus: r.targetStatus };
    return { ...base, fields: r.create };
  });
  const file = `${String(i + 1).padStart(2, "0")}-${slug(name)}.json`;
  writeFileSync(join(OUT, file), JSON.stringify({ flow: name, flowId: id, flowIdNote: "expected engine id (slug + _A00); confirm from runs/current/apply-state/id-map.json after the live apply", family: fam, flowType: e.form.flowType || "Form", position: i + 1, wave: WAVE.get(name) ?? null, sources: e.sources, key: e.key, dependsOn: [...deps.get(name)], endpoints, count: rows.length, rows }, null, 1) + "\n");
  files.push(file);
}

// ── plan.json ───────────────────────────────────────────────────────────────────────────────────────────────
const perRole = {};
const advancement = [];
let est = { preRead: 0, create: 0, stepGet: 0, stepUpdate: 0, stepSubmit: 0, stepReject: 0, boardStatusRead: 0, boardMove: 0, readBack: 0 };
const flowPlan = order.map((name, i) => {
  const e = flows.get(name); const fam = family(e.form); const n = e.rows.length;
  const p = { position: i + 1, flow: name, flowId: flowId(name), family: fam, wave: WAVE.get(name) ?? null, rows: n, sources: e.sources, file: files[i] };
  if (fam === "form") { p.requests = { preRead: Math.ceil(n / 200) || 1, create: Math.ceil(n / 50), readBack: Math.ceil(n / 200) || 1 }; }
  if (fam === "process") {
    const r = { preRead: 1, create: n, stepGet: 0, stepUpdate: 0, stepSubmit: 0, stepReject: 0, readBack: n };
    const bump = (actor, action) => { const pr = (perRole[roleOfActor(actor)] ||= { submit: 0, reject: 0, byFlow: {} }); pr[action]++; pr.byFlow[name] = (pr.byFlow[name] || 0) + 1; };
    for (const row of e.rows) {
      const acts = [row.start, ...(row.steps || [])].filter((s) => s && s.action);
      // one GET per stage entered after the StartEvent (create returns the first activity instance; one GET
      // lists both parallel arms), one update per step with fields to write, one submit / reject per step completed
      r.stepGet += new Set((row.steps || []).filter((s) => s.action).map((s) => s.stage)).size;
      r.stepUpdate += (row.steps || []).filter((s) => s.action && Object.keys(s.write || {}).length).length;
      for (const s of acts) { if (s.action === "submit") { r.stepSubmit++; bump(s.actor, "submit"); } if (s.action === "reject") { r.stepReject++; bump(s.actor, "reject"); } }
      advancement.push({ flow: name, seedId: row.seedId, key: row.key, target: row.target, path: [row.start, ...(row.steps || [])].filter(Boolean).map((s) => s.skipped ? `${s.step} (skipped: ${s.skipped})` : s.terminal ? s.step : `${s.step} [${s.actor}] ${s.action}${Object.keys(s.write || {}).length ? ` +${Object.keys(s.write).length} fields` : ""}`) });
    }
    p.requests = r;
  }
  if (fam === "case") { p.requests = { statusRead: 1, create: n, move: e.rows.reduce((a, r) => a + r.moves.length, 0), readBack: n }; p.boardMoves = e.rows.map((r) => ({ seedId: r.seedId, moves: r.moves })); }
  for (const [k, v] of Object.entries(p.requests)) est[k === "statusRead" ? "boardStatusRead" : k === "move" ? "boardMove" : k] = (est[k === "statusRead" ? "boardStatusRead" : k === "move" ? "boardMove" : k] || 0) + v;
  return p;
});
const totalRows = flowPlan.reduce((a, f) => a + f.rows, 0);
const totalRequests = Object.values(est).reduce((a, b) => a + b, 0);
const counts = Object.fromEntries(flowPlan.map((f) => [f.flow, f.rows]));
const errors = issues.filter((i) => i.severity === "error");
const warnings = issues.filter((i) => i.severity === "warning");

const plan = {
  generatedFrom: { ir: IR_PATH.replace(ROOT + "/", ""), seed: "runs/promotion-governance/seed/seed-world.json", derived: "runs/promotion-governance/seed/derived.json", designNow: derivedValues._meta.designNow },
  mode: "dry-run (offline; no Kissflow call was made)",
  totals: { flows: flowPlan.length, rows: totalRows, processItems: advancement.length, boardCards: flowPlan.filter((f) => f.family === "case").reduce((a, f) => a + f.rows, 0), validationErrors: errors.length, validationWarnings: warnings.length },
  order: flowPlan.map((f) => `${f.position}. ${f.flow} (${f.family}, ${f.rows})`),
  counts,
  collections: collectionPlan,
  flows: flowPlan,
  advancement: { byRole: perRole, items: advancement },
  requestEstimate: { ...est, total: totalRequests, note: "Sequential calls at --gap 1500 ms ≈ " + Math.ceil((totalRequests * 1.5) / 60) + " min of pacing. Dataform batches of 50; one GET per process hop (to read _current_context); board status ids read once per board; every flow read back once (dataform pages of 200). Excludes retries and Cloudflare cool-downs." }
};
writeFileSync(join(SEED_DIR, "plan.json"), JSON.stringify(plan, null, 1) + "\n");

const summarize = (list) => { const m = {}; for (const i of list) m[i.code] = (m[i.code] || 0) + 1; return m; };
// issues grouped by (severity, code, flow, field) so 3,744 identical rows read as one line with a count
const groups = new Map();
for (const i of issues) {
  const k = [i.severity, i.code, i.flow ?? i.collection ?? "", i.field ?? ""].join("|");
  const g = groups.get(k) || { severity: i.severity, code: i.code, flow: i.flow ?? i.collection, field: i.field, count: 0, message: i.message, seedIds: [] };
  g.count++; if (g.seedIds.length < 12 && i.seedId) g.seedIds.push(i.seedId); groups.set(k, g);
}
const sev = { error: 0, warning: 1, info: 2 };
const validation = {
  result: errors.length ? "FAIL" : "PASS",
  counts: { errors: errors.length, warnings: warnings.length, info: issues.filter((i) => i.severity === "info").length, byCode: { errors: summarize(errors), warnings: summarize(warnings) } },
  gaps,
  issueGroups: [...groups.values()].sort((a, b) => sev[a.severity] - sev[b.severity] || b.count - a.count),
  issues: issues.filter((i) => groups.get([i.severity, i.code, i.flow ?? i.collection ?? "", i.field ?? ""].join("|")).count <= 50),
  issuesNote: "issues lists every issue of a group with at most 50 members; larger groups appear in issueGroups only (count + first ids). Re-run build-payloads.mjs to reproduce.",
  stepScopeAccepted,
  seedFieldsNotWritten: seedUnmapped,
  irFieldsNotMapped: irUnmapped,
  conventions: "tooling/kf/seed/mapping.mjs header"
};
writeFileSync(join(SEED_DIR, "validation.json"), JSON.stringify(validation, null, 1) + "\n");

console.log(`payloads: ${files.length} flows, ${totalRows} rows → ${OUT.replace(ROOT + "/", "")}`);
console.log(`order: ${order.join(" → ")}`);
console.log(`process items: ${advancement.length}; board cards: ${plan.totals.boardCards}; est. live requests: ${totalRequests}`);
console.log(`validation: ${validation.result} — ${errors.length} errors, ${warnings.length} warnings (${JSON.stringify(validation.counts.byCode.errors)})`);
for (const g of gaps) console.log(`  gap (${g.errors}): ${g.gap}`);
if (STRICT && errors.length) process.exit(1);
