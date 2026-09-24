// Shared helpers for the Phase 3 probe scripts. Nothing here deletes anything.
// Evidence goes to tooling/kf/probe/evidence/<name>.json (ids, statuses, error types, request_id PREFIXES —
// never secrets). Each probe is re-runnable: it looks for its own [TEST] items first.
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { client } from "../client.mjs";

export const kf = client();
export const HERE = dirname(fileURLToPath(import.meta.url));
export const Q = `?_application_id=${kf.app}`;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const rows = (b) => (Array.isArray(b) ? b : b?.Data ?? b?.data ?? []);

/** Compact error facts: type, code, message, request_id prefix (service.op). */
export function err(r) {
  const b = r?.body;
  if (!b || typeof b !== "object") return { status: r?.status, body: String(b ?? "").slice(0, 200) };
  const rid = typeof b.request_id === "string" ? b.request_id.replace(/-[0-9a-f-]{20,}$/i, "") : undefined;
  return { status: r.status, type: b.type, code: b.error_code, message: (b.en_message || b.message || "").slice(0, 240), request_id_prefix: rid, args: b.args && JSON.stringify(b.args).length < 600 ? b.args : undefined };
}
export const brief = (r) => (r.status < 300 ? { status: r.status } : err(r));

/** Evidence recorder: log(label, data) prints one line and keeps it; save() writes the file. */
export function recorder(name) {
  const entries = [];
  const log = (label, data = {}) => {
    entries.push({ at: new Date().toISOString(), label, ...data });
    console.log(`• ${label}${Object.keys(data).length ? " " + JSON.stringify(data).slice(0, 600) : ""}`);
  };
  const save = (summary = {}) => {
    const dir = join(HERE, "evidence");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${name}.json`), JSON.stringify({ probe: name, app: kf.app, ranAt: new Date().toISOString(), summary, entries }, null, 1) + "\n");
  };
  return { log, save, entries };
}

/** Server ids from the probe apply checkpoint (falls back to slug_A00). */
export function flowId(name) {
  const p = join(HERE, "state", "id-map.json");
  const gen = `${name.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "")}_A00`;
  if (existsSync(p)) { const m = JSON.parse(readFileSync(p, "utf8")).genToServer || {}; if (m[gen]) return m[gen]; }
  return gen;
}

/** Shared state between probes (ids of [TEST] items, the API user) — tooling/kf/probe/state/probe-state.json. */
const STATE = join(HERE, "state", "probe-state.json");
export function getState() { return existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {}; }
export function setState(patch) { mkdirSync(dirname(STATE), { recursive: true }); const s = { ...getState(), ...patch }; writeFileSync(STATE, JSON.stringify(s, null, 1) + "\n"); return s; }

/** Dataform rows (all items). */
export async function formRows(form) {
  const r = await kf.call("POST", `/form/2/{acc}/${form}/allitems/list${Q}&page_size=200&page_number=1`, {});
  return { status: r.status, rows: rows(r.body), raw: r };
}

/** Find a process item among the caller's myitems views. */
export async function myItem(P, id) {
  for (const view of ["draft", "inprogress", "completed", "rejected", "withdrawn"]) {
    const l = await kf.call("POST", `/process/2/{acc}/${P}/myitems/${view}?apply_preference=false&page_number=1&page_size=200&_application_id=${kf.app}`, {});
    const row = rows(l.body).find((x) => x._id === id);
    if (row) return { view, row };
  }
  return null;
}

/** Full current state of a process item: step(s), status, current activity instance(s), assignees, fields. */
export async function procState(P, id, aiidHint) {
  const found = await myItem(P, id);
  const aiid0 = found?.row?._activity_instance_id ?? aiidHint;
  if (!aiid0) return { view: "not found" };
  let d = (await kf.call("GET", `/process/2/{acc}/${P}/${id}/${aiid0}${Q}&_response_type=full`)).body;
  const ctx = Array.isArray(d?._current_context) ? d._current_context : [];
  const cur = ctx[0]?._context_activity_instance_id;
  if (cur && cur !== aiid0) { const d2 = (await kf.call("GET", `/process/2/{acc}/${P}/${id}/${cur}${Q}&_response_type=full`)).body; if (d2?._id) d = { ...d, ...d2 }; }
  return {
    view: found?.view ?? "direct",
    status: d?._status,
    step: d?._current_step,
    contexts: ctx.map((c) => ({ step: c._context_current_step ?? c._context_activity_id, node: c.NodeType, aiid: c._context_activity_instance_id, assigned: (c._context_assigned_to ?? []).map((a) => a.Name ?? a._id) })),
    aiid: cur ?? aiid0,
    item: d,
  };
}

export const TEST = "[TEST]";
