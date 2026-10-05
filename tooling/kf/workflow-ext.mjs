// Workflow extensions the App Agents engine cannot author (engine 1.6: addWorkflow emits AppRole-only assignees,
// no goto, no step SLA, no per-step action buttons). Rebase probe P0.2 (research/14-rebase-probes.md).
// Each transform edits a process DRAFT blob in place and mirrors the shapes Kissflow itself stores
// (read from exported process metadata: Resource, GotoTask, SLA, Button column + Permission):
//   · assignees  Activity::Resource ← Resource{ValueType:"Field", Field, DisplayValue} (+ Field::Resource back-ref);
//                ValueType:"AppRole" entries are kept unless `replace` is set. A Field resource may name a
//                User or MultiUser field, or the system field _created_by (the initiator).
//   · goto       a NodeType:"GotoTask" activity placed after a named activity in the same ProcessDef, with
//                Goto:<target activity id>, an optional Activity::Expression condition, and the target's
//                Goto::Activity back-ref. A goto may point backwards (a loop) or forwards (a jump).
//   · sla        an SLA{ActivityDefaultSLA} with an SLA::Expression in MINUTES (e.g. "SLA_Days * 60 * 24"),
//                linked from the activity's ActivityDefaultSLA::SLA.
//   · buttons    a Button column (Reject, Send back, Reassign, Withdraw…) in the model's Button::Row and a
//                per-step Permission{Permission:"Hidden"}; a step with no Permission on the column shows it.
//   · conditions replace a step's skip-unless condition (compiled by the engine's compileFormula).
//   · sendBack   per-step send-back targets: the step's "Send back" Permission with IsSendbackEnabled and
//                SendBackActivity entries naming the targets (stored shape from exported reference metadata;
//                not yet probed live — rebase T2.1), or "Hidden".
//   · always     NOT / AND / OR / ISBLANK / HAS nodes get the Category Kissflow stores (fixFunctionCategories),
//                and > < >= <= != the operand Category (patch-comparisons.mjs); "=" works as emitted.
// Nothing here deletes a flow or an item. usage (library):
//   import { applyExt, patchProcess } from "./workflow-ext.mjs";
//   applyExt(draft, { assignees:{ "Step":[{field:"L1_Approver"}] }, gotos:[{name, after, target, condition}],
//                     sla:{ "Step":"SLA_Days * 60 * 24" }, buttons:{ Reject:{ "Step":"Hidden" } }, conditions:{ "Step":"…" } });
//   await patchProcess(processId, ext, { publish:true, backupDir });
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, writeFileSync } from "node:fs";
import { client } from "./client.mjs";
import { fixComparisonCategory } from "./patch-comparisons.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { compileFormula } = await import(join(ROOT, "engine", "builders.mjs"));
const { eid } = await import(join(ROOT, "engine", "util.mjs"));

const values = (blob) => Object.values(blob).filter((x) => x && typeof x === "object");
const norm = (s) => String(s ?? "").replace(/[^a-z0-9]+/gi, "").toLowerCase();

export function activityByName(blob, name) {
  const hits = values(blob).filter((a) => a.Kind === "Activity" && norm(a.Name) === norm(name));
  if (hits.length !== 1) throw new Error(`activity "${name}": ${hits.length} matches`);
  return hits[0];
}
function fieldOf(blob, ref) {
  if (ref === "_created_by" || ref === "_modified_by") return { Id: ref, Name: ref === "_created_by" ? "Created by" : "Modified by", system: true };
  const f = values(blob).find((x) => x.Kind === "Field" && (x.Id === ref || norm(x.Name) === norm(ref)));
  if (!f) throw new Error(`field "${ref}" not in draft`);
  return f;
}

/** Field (and AppRole) assignees on a step. specs: [{field}|{role, roleId}]; replace drops existing resources. */
export function setAssignees(blob, stepName, specs, { replace = false } = {}) {
  const act = activityByName(blob, stepName);
  if (act.NodeType !== "UserTask") throw new Error(`"${stepName}" is ${act.NodeType}; assignees go on UserTask steps`);
  const keep = replace ? [] : (act["Activity::Resource"] || []).filter((id) => blob[id]);
  if (replace) for (const id of act["Activity::Resource"] || []) {
    const r = blob[id];
    if (r?.ValueType === "Field" && blob[r.Field]?.["Field::Resource"]) blob[r.Field]["Field::Resource"] = blob[r.Field]["Field::Resource"].filter((x) => x !== id);
    delete blob[id];
  }
  const added = [];
  for (const s of specs) {
    if (s.field) {
      const f = fieldOf(blob, s.field);
      if (keep.some((id) => blob[id]?.ValueType === "Field" && blob[id].Field === f.Id)) continue;
      const id = eid("Resource", `${act.Id}:field:${f.Id}`);
      blob[id] = { Id: id, Kind: "Resource", ValueType: "Field", DisplayValue: f.Name, Field: f.Id, Activity: act.Id };
      if (!f.system) blob[f.Id]["Field::Resource"] = [...new Set([...(blob[f.Id]["Field::Resource"] || []), id])];
      keep.push(id); added.push(`Field:${f.Id}`);
    } else if (s.role && s.roleId) {
      if (keep.some((id) => blob[id]?.ValueType === "AppRole" && blob[id].Value === s.roleId)) continue;
      const id = eid("Resource", `${act.Id}:role:${s.roleId}`);
      blob[id] = { Id: id, Kind: "Resource", ValueType: "AppRole", DisplayValue: s.role, Value: s.roleId, Activity: act.Id };
      keep.push(id); added.push(`AppRole:${s.role}`);
    } else throw new Error(`assignee spec needs {field} or {role, roleId}: ${JSON.stringify(s)}`);
  }
  act["Activity::Resource"] = keep;
  return added;
}

function condition(blob, ownerKey, ownerId, seed, formula) {
  const modelId = blob.Root;
  const exId = eid("Expression", seed);
  blob[exId] = { Id: exId, Kind: "Expression", [ownerKey]: ownerId, ExpressionStr: formula, "Expression::Node": [] };
  const tok = (String(formula).match(/[A-Za-z_][A-Za-z0-9_]*/g) || []).map((t) => values(blob).find((e) => e.Kind === "Field" && e.Model === modelId && e.Id === t)).find(Boolean);
  if (!compileFormula(blob, exId, formula, tok?.Type || "Number", modelId)) { delete blob[exId]; throw new Error(`formula did not compile: ${formula}`); }
  return exId;
}

/** A GotoTask after `after` (same ProcessDef) jumping to `target` when `condition` holds (always, if none). */
export function addGoto(blob, { name, after, target, condition: cond }) {
  const a = activityByName(blob, after), t = activityByName(blob, target);
  const pd = blob[a.ProcessDef];
  const id = eid("Activity", `${blob.Root}:goto:${name}`);
  if (blob[id]) return id; // idempotent
  const g = { Id: id, Kind: "Activity", NodeType: "GotoTask", Name: name, ProcessDef: pd.Id, Goto: t.Id };
  blob[id] = g;
  if (cond) g["Activity::Expression"] = [condition(blob, "Activity", id, `${blob.Root}:goto:${name}:cond`, cond)];
  const order = pd["ProcessDef::Activity"];
  order.splice(order.indexOf(a.Id) + 1, 0, id);
  t["Goto::Activity"] = [...new Set([...(t["Goto::Activity"] || []), id])];
  return id;
}

/** Replace (or set) a step's skip-unless condition. formula null removes it. */
export function setCondition(blob, stepName, formula) {
  const act = activityByName(blob, stepName);
  const dropNodes = (id) => { const n = blob[id]; if (!n) return; for (const k of n["Node::Node"] || []) dropNodes(k); delete blob[id]; };
  for (const ex of act["Activity::Expression"] || []) { for (const n of blob[ex]?.["Expression::Node"] || []) dropNodes(n); delete blob[ex]; }
  delete act["Activity::Expression"];
  if (!formula) return null;
  act["Activity::Expression"] = [condition(blob, "Activity", act.Id, `${act.Id}:cond:${formula}`, formula)];
  return act["Activity::Expression"][0];
}

/** Step SLA from a formula in minutes. */
export function setSla(blob, stepName, formula) {
  const act = activityByName(blob, stepName);
  for (const old of act["ActivityDefaultSLA::SLA"] || []) {
    for (const ex of blob[old]?.["SLA::Expression"] || []) delete blob[ex];
    delete blob[old];
  }
  const slaId = eid("SLA", `${act.Id}:sla`);
  blob[slaId] = { Id: slaId, Kind: "SLA", ActivityDefaultSLA: act.Id, "SLA::Expression": [] };
  blob[slaId]["SLA::Expression"] = [condition(blob, "SLA", slaId, `${act.Id}:sla:expr`, formula)];
  act["ActivityDefaultSLA::SLA"] = [slaId];
  return slaId;
}

const BUTTONS = { Reassign: [1, 2, "Row"], "Send back": [2, 3, "Row"], Reject: [3, 4, "Row"], Submit: [4, 5, "Row"], Withdraw: [0, 1, "Initiator"] };
/** Per-step visibility of an action button. levels: { "<step>": "Hidden" | null } (null = shown). */
export function setButton(blob, button, levels) {
  const model = blob[blob.Root];
  const spec = BUTTONS[button];
  if (!spec) throw new Error(`unknown button ${button}`);
  let rowId = (model["Button::Row"] || [])[0];
  if (!rowId) { rowId = eid("Row", `${blob.Root}:buttons`); model["Button::Row"] = [rowId]; blob[rowId] = { Id: rowId, Kind: "Row", Button: blob.Root }; }
  const row = blob[rowId];
  const listKey = spec[2] === "Row" ? "Row::Column" : "Initiator::Column";
  let col = (row[listKey] || []).map((id) => blob[id]).find((c) => c?.Type === "Button" && c.Name === button);
  if (!col) {
    const id = eid("Column", `${blob.Root}:button:${spec[2]}:${button}`);
    col = { Id: id, Kind: "Column", Type: "Button", Name: button, Label: button, Start: spec[0], End: spec[1], [spec[2]]: rowId, "Column::Permission": [] };
    blob[id] = col;
    row[listKey] = [...(row[listKey] || []), id];
  }
  const out = {};
  for (const [step, level] of Object.entries(levels)) {
    const act = activityByName(blob, step);
    const pid = eid("Permission", `${act.Id}:button:${col.Id}`);
    if (level) {
      blob[pid] = { Id: pid, Kind: "Permission", Column: col.Id, Activity: act.Id, Permission: level };
      col["Column::Permission"] = [...new Set([...(col["Column::Permission"] || []), pid])];
      act["Activity::Permission"] = [...new Set([...(act["Activity::Permission"] || []), pid])];
    } else {
      const existing = (col["Column::Permission"] || []).filter((p) => blob[p]?.Activity === act.Id);
      for (const p of existing) { delete blob[p]; act["Activity::Permission"] = (act["Activity::Permission"] || []).filter((x) => x !== p); }
      col["Column::Permission"] = (col["Column::Permission"] || []).filter((p) => !existing.includes(p));
    }
    out[step] = level || "shown";
  }
  return out;
}

/** Per-step send-back targets (rebase T2.1). levels: { "<step>": ["<target step>", …] | "Hidden" | null }.
 *  The stored shape, read from the reference app's exported process metadata (59 SendBackActivity entities):
 *  the sending step's Permission on the "Send back" button column carries IsSendbackEnabled + Label and
 *  Permission::SendBackActivity → SendBackActivity{Permission, Activity:<target id>, Name:<target name>}; the
 *  target keeps an Activity::SendBackActivity back-ref. "Hidden" hides the button at that step; null removes the
 *  step's entry (the platform default: shown, every step the item has passed — probe P6). Idempotent. */
export function setSendBack(blob, levels) {
  setButton(blob, "Send back", {}); // ensure the column exists
  const row = blob[blob[blob.Root]["Button::Row"][0]];
  const col = (row["Row::Column"] || []).map((id) => blob[id]).find((c) => c?.Type === "Button" && c.Name === "Send back");
  const out = {};
  for (const [step, level] of Object.entries(levels)) {
    const act = activityByName(blob, step);
    const pid = eid("Permission", `${act.Id}:button:${col.Id}`);
    // drop what this step had (permission, its SendBackActivity entries and their target back-refs)
    for (const s of blob[pid]?.["Permission::SendBackActivity"] || []) {
      const t = blob[blob[s]?.Activity];
      if (t?.["Activity::SendBackActivity"]) t["Activity::SendBackActivity"] = t["Activity::SendBackActivity"].filter((x) => x !== s);
      delete blob[s];
    }
    delete blob[pid];
    col["Column::Permission"] = (col["Column::Permission"] || []).filter((p) => p !== pid);
    act["Activity::Permission"] = (act["Activity::Permission"] || []).filter((p) => p !== pid);
    if (level === null || level === undefined) { out[step] = "default"; continue; }
    if (level === "Hidden") blob[pid] = { Id: pid, Kind: "Permission", Column: col.Id, Activity: act.Id, Permission: "Hidden" };
    else {
      if (!Array.isArray(level) || !level.length) throw new Error(`send back at "${step}": targets must be a non-empty array or "Hidden"`);
      const sbas = [];
      for (const target of level) {
        const t = activityByName(blob, target);
        if (t.Id === act.Id) throw new Error(`send back at "${step}" targets itself`);
        if (t.NodeType === "EndEvent" || t.NodeType === "GotoTask" || t.NodeType === "Parallel") throw new Error(`send back at "${step}" targets ${t.NodeType} "${target}"`);
        const sid = eid("SendBackActivity", `${act.Id}:sendback:${t.Id}`);
        blob[sid] = { Id: sid, Kind: "SendBackActivity", Permission: pid, Activity: t.Id, Name: t.Name };
        t["Activity::SendBackActivity"] = [...new Set([...(t["Activity::SendBackActivity"] || []), sid])];
        sbas.push(sid);
      }
      blob[pid] = { Id: pid, Kind: "Permission", Column: col.Id, Activity: act.Id, IsSendbackEnabled: true, Label: "Send back", "Permission::SendBackActivity": sbas };
    }
    col["Column::Permission"] = [...col["Column::Permission"], pid];
    act["Activity::Permission"] = [...(act["Activity::Permission"] || []), pid];
    out[step] = level;
  }
  return out;
}

// Operand category by field type, as Kissflow stores function nodes (reference process metadata, 40+ samples):
// isBlank(User) → "User", isBlank(MultiUser) → "UserList", has(Multiselect) → "StringList", not → "Boolean".
const OPERAND = { Text: "String", Textarea: "String", Select: "String", Email: "String", Number: "Number", Currency: "Currency", Date: "Date", DateTime: "DateTime", User: "User", MultiUser: "UserList", Multiselect: "StringList", Reference: "Reference", Attachment: "JSONList", Boolean: "Boolean" };
/** Re-home NOT / AND / OR / ISBLANK / HAS / HASALL and a User-typed "!=" to the stored Category + DataType Boolean.
 *  As the engine emits them (NOT/ISBLANK "Logical"), a condition fails every submit into the step with
 *  400 01088 "Function is not implemented" (probe P3b). Returns the count of nodes changed. */
export function fixFunctionCategories(blob) {
  let n = 0;
  const operand = (node) => {
    const kid = (node["Node::Node"] || []).map((id) => blob[id]).find((k) => k?.Type === "Field");
    return kid ? OPERAND[blob[kid.Field]?.Type] ?? (kid.Field?.startsWith("_") ? "String" : undefined) : undefined;
  };
  for (const node of values(blob)) {
    if (node.Kind !== "Node" || node.Type !== "Function") continue;
    const v = String(node.Value).toUpperCase();
    let cat;
    if (v === "NOT") cat = "Boolean";
    else if (v === "AND" || v === "OR") cat = "Logical";
    else if (v === "ISBLANK" || v === "HAS" || v === "HASALL") cat = operand(node);
    else if (node.Syntax === "Infix" && v === "!=" && /^(User|UserList)$/.test(operand(node) || "")) cat = operand(node);
    else continue;
    if (!cat || (node.Category === cat && node.DataType === "Boolean")) continue;
    node.Category = cat; node.DataType = "Boolean"; n++;
  }
  return n;
}

/** Column::Permission back-refs for every per-step Permission (field, section and button columns). */
export function linkPermissions(blob) {
  let added = 0;
  for (const p of values(blob).filter((o) => o.Kind === "Permission" && o.Activity && o.Column)) {
    const col = blob[p.Column];
    if (!col) continue;
    const refs = (col["Column::Permission"] ||= []);
    if (!refs.includes(p.Id)) { refs.push(p.Id); added++; }
  }
  return added;
}

/** Apply an extension set to a draft blob. ext.roleIds maps role names → server ids for {role} specs. */
export function applyExt(blob, ext = {}) {
  const log = {};
  for (const [step, specs] of Object.entries(ext.assignees || {})) {
    const replace = specs.some((s) => s.replace);
    log[`assignees ${step}`] = setAssignees(blob, step, specs.map((s) => (s.role ? { ...s, roleId: s.roleId || ext.roleIds?.[s.role] } : s)), { replace });
  }
  for (const [step, f] of Object.entries(ext.conditions || {})) { const id = setCondition(blob, step, f); log[`condition ${step}`] = f ? `${f} (${id})` : "removed"; }
  for (const g of ext.gotos || []) log[`goto ${g.name}`] = `${g.after} → ${g.target}${g.condition ? ` when ${g.condition}` : ""} (${addGoto(blob, g)})`;
  for (const [step, f] of Object.entries(ext.sla || {})) log[`sla ${step}`] = `${f} (${setSla(blob, step, f)})`;
  for (const [btn, levels] of Object.entries(ext.buttons || {})) log[`button ${btn}`] = setButton(blob, btn, levels);
  if (ext.sendBack) log["send back"] = setSendBack(blob, ext.sendBack);
  log.functionsRehomed = fixFunctionCategories(blob);
  log.comparisonsRehomed = fixComparisonCategory(blob);
  log.permissionBackrefs = linkPermissions(blob);
  return log;
}

/** GET the process draft, apply `ext`, PUT, publish (optional). Backs the draft up first. */
export async function patchProcess(processId, ext, { publish = true, backupDir, call } = {}) {
  const c = call ? { call } : client();
  const g = await c.call("GET", `/metadata/2/{acc}/process/${processId}/draft`);
  const d = g.body;
  if (g.status >= 300 || !d?.Root) return { processId, error: `draft unreadable (${g.status})` };
  if (backupDir) { mkdirSync(backupDir, { recursive: true }); writeFileSync(join(backupDir, `backup-${processId}-${Date.now()}.json`), JSON.stringify(d)); }
  const log = applyExt(d, ext);
  await new Promise((r) => setTimeout(r, 1500));
  const put = await c.call("PUT", `/metadata/2/{acc}/process/${processId}/draft`, d, { retries: 2 });
  let pub = { status: null };
  if (publish && put.status < 300) { await new Promise((r) => setTimeout(r, 1500)); pub = await c.call("POST", `/metadata/2/{acc}/process/${processId}/publish`, {}, { retries: 2 }); }
  const bad = put.status >= 300 ? put.body : pub.status >= 300 ? pub.body : null;
  return { processId, log, put: put.status, publish: pub.status, ...(bad ? { error: JSON.stringify(bad).slice(0, 600) } : {}) };
}
