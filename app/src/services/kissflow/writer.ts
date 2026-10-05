// The write side of the Kissflow services. A services write runs the same rules as the demo (the shared write modules)
// against a draft of the World; this module then carries the change to Kissflow and proves it landed:
//
//   1. diff     the draft against the live World, record by record, then as Kissflow rows (forward.ts): which rows are
//               created, which fields change (a removed value is cleared), which process items move and where to;
//   2. plan     read each process item's current step, and check that every changed field can be written somewhere on
//               the item's path (step permissions from the blueprint) before anything is sent: a field that cannot is
//               refused up front with a plain message; a derived figure waits for its own step (seeding's rule);
//   3. write    Kissflow first, parents before children, the activity row last (BR14): dataform rows through the batch
//               route, process items through the assignee's update route, then submit / reject / send back / withdraw
//               step by step (parallel arms each submitted, conditional steps walked when Kissflow routes the item
//               through them), board cards created and moved;
//   4. read     every item written is read back and compared, field by field, with what was sent;
//   5. only then does the caller replace its World with the draft.
//
// Retry is safe (accept-then-approve): ids are kept as soon as Kissflow gives them, so a retry updates instead of
// creating twice; a process item is always walked from the step Kissflow says it is at; a create whose answer was lost
// (5xx, no network) is looked up by its business key before anything else. Nothing is ever deleted: a row a plan edit
// drops is retitled "[RETIRED] …" and left out of the world by the reader.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { COLLECTION_KEYS, type CollectionKey, type World } from "@/domain/types";
import { ServiceError } from "../contracts";
import { fieldType, listItems, listName, NEVER_WRITTEN, permAt, phases, stepRuns, type StepDef } from "./blueprint";
import { FLOW_KEYS, FLOWS, type FlowKey } from "./flows";
import { designView, disputeStatusName, forwardRecord, MERGED_INTO, PROCESS_COLLECTION, processTarget, type FwdRow, type KfValue, type StepTarget, type View } from "./forward";
import { businessIdOf, type KfIdMap } from "./inverse";
import { KfCallError, kfError, rowsOf, type KfRow, type KfTransport } from "./transport";
import { bool, num, refId, text } from "./values";

export interface WriterDeps {
  transport: KfTransport;
  /** Business key ↔ item id; the writer adds every item it creates (and forgets a row it retires). */
  ids: KfIdMap;
  /** The demo clock's whole-day offset: the World is shifted by it, Kissflow is not. */
  offsetMs: number;
}

export interface PersistReport {
  /** One line per Kissflow change, e.g. "PG Promotion PRM-2026-0172: update 2 fields, Proposal → Funds Approval". */
  steps: string[];
  /** Derived figures (or soft fields) a step did not let this write store; they are written when the item reaches that step. */
  waiting: string[];
  calls: number;
}

type Want = KfValue | null;

interface RowChange {
  flow: FlowKey;
  key: string;
  label: string;
  kind: "create" | "update" | "retire";
  /** The after-row's wanted values, plus a clear (null) for every value this write removed. */
  want: Record<string, Want>;
  /** Fields this write changes (all of them for a create). */
  changed: Set<string>;
  derived: Set<string>;
  before?: FwdRow;
  after?: FwdRow;
  /** Process items: where the item must end up, and the note a reject or send-back carries. */
  target?: StepTarget | null;
  comment?: string;
  /** Board cards: the status the card must stand in. */
  status?: string;
}

/** What a write does to a process item: walk to a step, send it back, end it (reject / withdraw), or leave it where it is. */
type Action = "stop" | "reject" | "withdraw" | "sendback" | "stay";

interface ProcState {
  itemId: string;
  status: "Draft" | "InProgress" | "Completed" | "Rejected";
  phase: number;
  contexts: Array<{ step: string; aiid: string }>;
  fields: Record<string, unknown>;
}

/** Fields a later step owns that a write may leave (the agreed slots belong to the Retail Partner Agreement arm). */
const SOFT: Partial<Record<FlowKey, Set<string>>> = { promotion: new Set(["Agreed_Slots"]) };
/** Children whose change also changes derived figures on a parent row, when the parent's collection is in the write. */
const PARENTS: Partial<Record<CollectionKey, (r: any) => Array<[CollectionKey, string | null | undefined]>>> = {
  claimLines: (l) => [["claims", l.claimId]],
  promotionLines: (l) => [["promotions", l.promotionId]],
  storeReadiness: (x) => [["promotions", x.promotionId]],
  settlements: (s) => [["claims", s.claimId]],
  matchResults: (m) => [["claimLines", m.claimLineId]]
};
const TITLE: Partial<Record<FlowKey, string>> = { promotionLine: "Line_Title", claimPackLine: "Pack_Line_Title", storeReadiness: "Readiness_Title", storeVisit: "Visit_Title", evidence: "Evidence_Title" };

const flowIndex = (f: FlowKey) => (FLOW_KEYS as readonly string[]).indexOf(f);
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The value that clears a field of this type (master §3.5: blanks are omitted; "" / null only to clear on purpose). */
function clearValue(flow: FlowKey, field: string): Want {
  const t = fieldType(flow, field);
  return t === "Boolean" ? false : t === "Multiselect" ? [] : t === "Text" || t === "Textarea" || t === "Select" || t === "Email" ? "" : null;
}

// ── 1. diff ─────────────────────────────────────────────────────────────────────────────────────────────────────────
function affectedRecords(before: World, after: World, touched: CollectionKey[], vB: View, vA: View): Map<CollectionKey, Set<string>> {
  const out = new Map<CollectionKey, Set<string>>();
  const add = (k: CollectionKey, id: string | null | undefined) => {
    if (id === null || id === undefined) return;
    if (!out.has(k)) out.set(k, new Set());
    out.get(k)?.add(id);
  };
  const touchedSet = new Set(touched);
  const mark = (k: CollectionKey, r: any, v: View) => {
    const merged = MERGED_INTO[k];
    if (merged !== undefined) merged(r, v).forEach((h) => add(h.collection, h.id));
    else add(k, r.id);
    for (const [pk, pid] of PARENTS[k]?.(r) ?? []) if (touchedSet.has(pk)) add(pk, pid);
  };
  for (const k of touched) {
    const b = new Map((before[k] as any[]).map((r) => [r.id, r]));
    const a = new Map((after[k] as any[]).map((r) => [r.id, r]));
    for (const [id, r] of a) if (!b.has(id) || !sameJson(b.get(id), r)) mark(k, r, vA);
    for (const [id, r] of b) if (!a.has(id)) mark(k, r, vB);
  }
  return out;
}

function diffRows(before: World, after: World, touched: CollectionKey[], offsetMs: number): RowChange[] {
  const vB = designView(before, offsetMs), vA = designView(after, offsetMs);
  const affected = affectedRecords(before, after, touched, vB, vA);
  const rowsB = new Map<string, FwdRow>(), rowsA = new Map<string, FwdRow>();
  for (const [k, ids] of affected)
    for (const id of ids) {
      const rb = vB.get(k, id), ra = vA.get(k, id);
      if (rb !== undefined) for (const row of forwardRecord(k, rb, vB)) rowsB.set(`${row.flow}|${row.key}`, row);
      if (ra !== undefined) for (const row of forwardRecord(k, ra, vA)) rowsA.set(`${row.flow}|${row.key}`, row);
    }
  const changes: RowChange[] = [];
  for (const key of new Set([...rowsB.keys(), ...rowsA.keys()])) {
    const b = rowsB.get(key), a = rowsA.get(key);
    const flow = (a ?? b)?.flow as FlowKey;
    const label = `${FLOWS[flow].name} ${(a ?? b)?.key}`;
    if (a === undefined && b !== undefined) {
      if (FLOWS[flow].family === "form") changes.push({ flow, key: b.key, label, kind: "retire", want: {}, changed: new Set(), derived: new Set(), before: b });
      continue;
    }
    if (a === undefined) continue;
    const want: Record<string, Want> = { ...a.fields };
    const changed = new Set<string>();
    if (b === undefined) Object.keys(a.fields).forEach((f) => changed.add(f));
    else {
      for (const f of new Set([...Object.keys(a.fields), ...Object.keys(b.fields)]))
        if (!sameJson(a.fields[f], b.fields[f])) {
          changed.add(f);
          if (!(f in a.fields)) want[f] = clearValue(flow, f);
        }
    }
    const change: RowChange = { flow, key: a.key, label, kind: b === undefined ? "create" : "update", want, changed, derived: a.derived, before: b, after: a };
    const coll = PROCESS_COLLECTION[flow];
    if (coll !== undefined && a.source.collection === coll) {
      const rec = vA.get(coll, a.source.id);
      change.target = processTarget(coll, rec, vA);
      const beforeTarget = b !== undefined ? processTarget(coll, vB.get(coll, b.source.id), vB) : null;
      change.comment = actionComment(coll, rec);
      if (changed.size === 0 && sameJson(change.target, beforeTarget)) continue;
    } else if (FLOWS[flow].family === "case") {
      const rec = vA.get("disputes", a.source.id);
      change.status = disputeStatusName(rec);
      const was = b !== undefined ? disputeStatusName(vB.get("disputes", b.source.id)) : undefined;
      if (changed.size === 0 && change.status === was) continue;
    } else if (changed.size === 0) continue;
    changes.push(change);
  }
  // Parents before children (references resolve to ids created earlier in the same write); the activity row is last.
  return changes.sort((x, y) => flowIndex(x.flow) - flowIndex(y.flow));
}

/** The note a reject or a send-back carries into Kissflow (the native action requires one). */
function actionComment(coll: CollectionKey, r: any): string {
  if (coll === "promotions") {
    if (r.status === "withdrawn") return "Withdrawn: the draft was discarded.";
    return r.approvals.at(-1)?.note ?? "Rejected.";
  }
  if (coll === "envelopeRequests") return r.note ?? "Rejected by the principal.";
  if (coll === "claims") return "Voided: the claim intake was undone.";
  if (coll === "claimPacks") return "Withdrawn: the draft pack was discarded.";
  return "Rejected.";
}

// ── values against what Kissflow holds ──────────────────────────────────────────────────────────────────────────────
function resolver(ids: KfIdMap) {
  return (flow: FlowKey, key: string): string | undefined => ids.byBusinessId[flow].get(key);
}

function toKf(v: Want, ids: KfIdMap): unknown {
  if (v !== null && typeof v === "object" && "$ref" in v) {
    const id = resolver(ids)(v.$ref.flow, v.$ref.key);
    if (id === undefined) throw new ServiceError("invalid_state", `${FLOWS[v.$ref.flow].name} ${v.$ref.key} is not in Kissflow, so nothing can point at it yet; nothing was sent.`);
    return { _id: id };
  }
  if (v !== null && typeof v === "object" && "$kfId" in v) {
    const id = resolver(ids)(v.$kfId.flow, v.$kfId.key);
    if (id === undefined) throw new ServiceError("invalid_state", `${FLOWS[v.$kfId.flow].name} ${v.$kfId.key} is not in Kissflow yet; nothing was sent.`);
    return id;
  }
  return v;
}

/** Whether Kissflow already holds the wanted value (references by id, numbers to the fils, dates by day, instants by time). */
function holds(want: Want, actual: unknown, ids: KfIdMap): boolean {
  if (want !== null && typeof want === "object" && "$ref" in want) return refId(actual) === resolver(ids)(want.$ref.flow, want.$ref.key);
  if (want !== null && typeof want === "object" && "$kfId" in want) return text(actual) === resolver(ids)(want.$kfId.flow, want.$kfId.key);
  if (want === null || want === "" || (Array.isArray(want) && want.length === 0)) return actual === undefined || actual === null || actual === "" || (Array.isArray(actual) && actual.length === 0);
  if (Array.isArray(want)) {
    const got = Array.isArray(actual) ? actual.map((x) => text(x)).filter((x): x is string => x !== null) : [];
    return got.length === want.length && [...got].sort().join("\u0000") === [...want].sort().join("\u0000");
  }
  if (typeof want === "boolean") return want === false ? bool(actual) !== true : bool(actual) === true;
  if (typeof want === "number") {
    const n = num(actual);
    return n !== null && Math.abs(n - want) < 0.005;
  }
  const t = text(actual);
  if (t === null) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(want)) return t.slice(0, 10) === want;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(want)) return Date.parse(t) === Date.parse(want);
  return t === want || t.replace(/\s+/g, " ").trim() === want.replace(/\s+/g, " ").trim();
}

// ── errors in plain words ───────────────────────────────────────────────────────────────────────────────────────────
const fieldLabel = (f: string) => f.replace(/_/g, " ");
const listOf = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

class Progress {
  readonly done: string[] = [];
  note(s: string) {
    this.done.push(s);
  }
  tail(): string {
    return this.done.length === 0 ? " Nothing was changed in Kissflow." : ` Already saved in Kissflow: ${this.done.join("; ")}. The screen keeps the state before this step; trying again continues from where Kissflow stopped.`;
  }
}

function explain(e: unknown, what: string, step: string | null, sent: string[], flow: FlowKey | null, progress: Progress): ServiceError {
  if (e instanceof ServiceError) return e;
  const k = e instanceof KfCallError ? e : kfError(null, e);
  const s = `${k.type ?? ""} ${k.code ?? ""} ${k.message}`;
  const at = step !== null && step !== "" ? ` at the ${step} step` : "";
  if (/PermissionDeniedToUpdate|050313/.test(s)) {
    const mandatory = flow !== null && step !== null ? sent.filter((f) => permAt(flow, step, f) === "Mandatory") : [];
    if (mandatory.length > 0)
      return new ServiceError("invalid_state", `Kissflow refused to save ${listOf(mandatory.map(fieldLabel))} on ${what}${at}: these routing fields are Mandatory at that step, and Kissflow refuses REST writes to step-Mandatory fields. Decision D22 makes them Editable; until that change is published in Kissflow, this step can only be taken in the Kissflow form.${progress.tail()}`);
    return new ServiceError("invalid_state", `Kissflow did not let this user change ${listOf(sent.map(fieldLabel)) || "these fields"} on ${what}${at}.${progress.tail()}`);
  }
  if (/FormValidationError|050312/.test(s)) return new ServiceError("invalid_input", `Kissflow needs more before ${what} can leave the ${step ?? "current"} step: ${k.message}.${progress.tail()}`);
  if (k.status === 429 || k.status === 423) return new ServiceError("invalid_state", `Kissflow is busy right now (${k.status}) and did not take the change to ${what}.${progress.tail()} Try again in a minute.`);
  if (/EndpointNotFound|00137/.test(s) || k.status === 405) return new ServiceError("invalid_state", `Kissflow does not accept this change to ${what} over its API (${k.message}).${progress.tail()}`);
  if (k.status === 403 || /PermissionDenied|00010|050302/.test(s)) return new ServiceError("invalid_state", `Kissflow did not let this user act on ${what}${at}: the step belongs to another role, or the item has moved on.${progress.tail()}`);
  if (k.status === 404 || /DocumentNotFound/.test(s)) return new ServiceError("not_found", `Kissflow could not find ${what}.${progress.tail()}`);
  if (k.status !== null && k.status >= 400 && k.status < 500) return new ServiceError("invalid_input", `Kissflow refused the change to ${what}${at}: ${k.message}.${progress.tail()}`);
  return new ServiceError("invalid_state", `Kissflow did not answer the change to ${what} (${k.message || "no response"}).${progress.tail()} Try again.`);
}

// ── process items ───────────────────────────────────────────────────────────────────────────────────────────────────
function parseState(flow: FlowKey, itemId: string, d: Record<string, unknown>): ProcState {
  const s = (text(d._status) ?? "").toLowerCase().replace(/[^a-z]/g, "");
  const status: ProcState["status"] = s === "completed" ? "Completed" : s === "rejected" || s === "withdrawn" ? "Rejected" : s === "draft" ? "Draft" : "InProgress";
  const ctx = Array.isArray(d._current_context) ? (d._current_context as Array<Record<string, unknown>>) : [];
  let contexts = ctx.map((c) => ({ step: text(c._context_current_step) ?? text(c._context_activity_name) ?? text(c.Name) ?? "", aiid: text(c._context_activity_instance_id) ?? "" })).filter((c) => c.step !== "" && c.aiid !== "");
  if (contexts.length === 0 && text(d._current_step) !== null && text(d._activity_instance_id) !== null) contexts = [{ step: text(d._current_step) as string, aiid: text(d._activity_instance_id) as string }];
  const ph = phases(flow);
  const phase = status === "Completed" ? ph.length - 1 : Math.max(0, ph.findIndex((p) => p.some((x) => contexts.some((c) => c.step === x.name))));
  return { itemId, status, phase, contexts, fields: d };
}

/** The phases a walk submits and the one it lands on (conditional steps it cannot predict are left to Kissflow). */
function landingPhase(flow: FlowKey, t: StepTarget): number {
  return phases(flow).findIndex((p) => p.some((s) => s.name === t.step));
}

/** Can this field be written somewhere between `from` and `to` (Mandatory counts only on a phase that is submitted)? */
function writableOnPath(flow: FlowKey, field: string, from: number, to: number, landing: boolean): boolean {
  const ph = phases(flow);
  for (let k = from; k <= to && k < ph.length; k++)
    for (const s of ph[k] as StepDef[]) {
      const p = permAt(flow, s.name, field);
      if (p === "Editable" || (p === "Mandatory" && (k < to || !landing))) return true;
    }
  return false;
}

// ── the write ───────────────────────────────────────────────────────────────────────────────────────────────────────
export async function persistChange(deps: WriterDeps, before: World, after: World, touched: CollectionKey[]): Promise<PersistReport> {
  const { transport, ids } = deps;
  const report: PersistReport = { steps: [], waiting: [], calls: 0 };
  const call = async (method: "GET" | "POST" | "PUT", path: string, body?: unknown) => {
    report.calls++;
    return transport.api(method, path, body);
  };
  const changes = diffRows(before, after, touched.filter((k) => (COLLECTION_KEYS as readonly string[]).includes(k)), deps.offsetMs);
  const progress = new Progress();

  // ── list values: Kissflow takes a Select or Multiselect value outside its list with 200 and silently clears the field
  // (probe P9), so an off-list value is refused here, before anything is sent.
  for (const ch of changes)
    for (const f of ch.changed) {
      const v = ch.want[f], items = listItems(ch.flow, f);
      if (items === null || v === null || v === undefined || v === "") continue;
      const off = (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).filter((x) => !items.includes(x));
      if (off.length > 0)
        throw new ServiceError("invalid_input", `Kissflow's list ${listName(ch.flow, f)} has no item ${off.map((x) => `"${x}"`).join(", ")} for ${fieldLabel(f)} on ${ch.label}; nothing was sent.`);
    }

  // ── 2. plan: read every existing process item, then check every changed field has a step that takes it ────────
  const states = new Map<RowChange, ProcState>();
  const plans = new Map<RowChange, { from: number; to: number; action: Action }>();
  for (const ch of changes) {
    if (FLOWS[ch.flow].family !== "process" || ch.after === undefined) continue;
    const itemId = ids.byBusinessId[ch.flow].get(ch.key);
    let st: ProcState | null = null;
    if (itemId !== undefined) {
      try {
        st = await readProcess(ch.flow, itemId);
      } catch (e) {
        throw explain(e, ch.label, null, [], ch.flow, progress);
      }
      states.set(ch, st);
    }
    const from = st?.phase ?? 0;
    const t = ch.target ?? { step: "", action: "stay" as const };
    const closed = st !== null && (st.status === "Completed" || st.status === "Rejected");
    let action: Action = t.action === "reject" || t.action === "withdraw" ? t.action : t.action === "stay" && st !== null ? "stay" : "stop";
    let to = action === "stop" ? landingPhase(ch.flow, t) : from;
    if (action === "stop" && to < 0) to = from;
    if (action === "stop" && to < from) action = "sendback";
    const ends = action === "reject" || action === "withdraw";
    if (closed && (ends || to !== from)) {
      if (st?.status === "Rejected" && ends) action = "stay"; // already rejected or withdrawn: a retry has nothing left to do
      else throw new ServiceError("invalid_state", `${ch.label} is ${st?.status === "Completed" ? "closed" : "rejected"} in Kissflow, so it cannot move any more.${progress.tail()}`);
    }
    // Live (25 Sep, PRM-2026-0176): Kissflow refuses to reject a draft that was never submitted (400 050202). Its own
    // actions on such a draft are Save, Submit and Discard, and Discard deletes it, which this app never does.
    if (action === "reject" && st?.status === "Draft")
      throw new ServiceError("invalid_state", `Kissflow cannot reject ${ch.label}: it is a draft that was never submitted, and Kissflow ends such a draft only by discarding (deleting) it, which this app never does. Nothing was sent.`);
    plans.set(ch, { from, to, action });
    const pathTo = action === "stop" ? to : from;
    const blocked: string[] = [];
    for (const f of ch.changed) {
      if (NEVER_WRITTEN.has(fieldType(ch.flow, f) ?? "")) continue;
      if (closed ? false : writableOnPath(ch.flow, f, from, pathTo, true)) continue;
      if (ch.derived.has(f) || SOFT[ch.flow]?.has(f)) {
        report.waiting.push(`${ch.label}: ${f}`);
        continue;
      }
      blocked.push(f);
    }
    if (blocked.length > 0) {
      const where = st === null ? "the start step" : st.status === "Completed" ? "its closed state" : `the ${st.contexts.map((c) => c.step).join(" and ") || "current"} step`;
      throw new ServiceError("invalid_state", `Kissflow holds ${ch.label} at ${where}, where ${listOf(blocked.map(fieldLabel))} can no longer be changed; nothing was sent.`);
    }
  }

  // ── 3. write ──────────────────────────────────────────────────────────────────────────────────────────────────────
  const written = new Map<RowChange, { itemId: string; sent: Record<string, Want> }>();
  const remember = (ch: RowChange, itemId: string, body: Record<string, Want>) => {
    const w = written.get(ch) ?? { itemId, sent: {} };
    Object.assign(w.sent, body);
    written.set(ch, w);
  };
  const setId = (flow: FlowKey, key: string, itemId: string, aiid?: string) => {
    ids.byBusinessId[flow].set(key, itemId);
    ids.byItemId.set(itemId, { flow, id: key });
    if (aiid !== undefined) ids.activityInstance.set(itemId, aiid);
  };
  const body = (ch: RowChange, fields: Iterable<string>) => {
    const out: Record<string, unknown> = {}, sent: Record<string, Want> = {};
    for (const f of fields) {
      const v = ch.want[f];
      if (v === undefined || NEVER_WRITTEN.has(fieldType(ch.flow, f) ?? "")) continue;
      out[f] = toKf(v, ids);
      sent[f] = v;
    }
    return { out, sent };
  };

  async function findByKey(flow: FlowKey, key: string): Promise<KfRow | undefined> {
    const rows = await transport.listAll(FLOWS[flow], { pageSize: 200 });
    // The newest row with the key: an older one may be a left-out row with the same title (a kf:contract [TEST] card).
    const hit = rows.filter((r) => businessIdOf(flow, r) === key).sort((a, b) => String(b._created_at ?? "").localeCompare(String(a._created_at ?? "")))[0];
    const aiid = hit === undefined ? null : text(hit._activity_instance_id);
    if (hit !== undefined && aiid !== null) ids.activityInstance.set(hit._id, aiid);
    return hit;
  }
  /** A create whose answer was lost may have committed: look it up by its key before failing. */
  async function createOnce(ch: RowChange, send: () => Promise<string | undefined>): Promise<string> {
    try {
      const id = await send();
      if (id !== undefined) return id;
    } catch (e) {
      const k = e instanceof KfCallError ? e : kfError(null, e);
      if (k.status !== null && k.status < 500) throw e;
      const hit = await findByKey(ch.flow, ch.key).catch(() => undefined);
      if (hit !== undefined) return hit._id;
      throw e;
    }
    const hit = await findByKey(ch.flow, ch.key);
    if (hit !== undefined) return hit._id;
    throw new ServiceError("invalid_state", `Kissflow answered the create of ${ch.label} without an id, and no such item is in Kissflow.${progress.tail()}`);
  }

  async function readProcess(flow: FlowKey, itemId: string): Promise<ProcState> {
    const get = async (aiid: string | undefined) =>
      (await call("GET", aiid !== undefined ? `/process/2/{acc}/${FLOWS[flow].id}/${itemId}/${aiid}?_response_type=full` : `/process/2/{acc}/admin/${FLOWS[flow].id}/${itemId}`)) as Record<string, unknown>;
    const d = await get(ids.activityInstance.get(itemId));
    let st = parseState(flow, itemId, d);
    // Live (25 Sep): an item read through an activity instance that has finished (the step this write just submitted)
    // answers that instance's own _status, "Completed", while the item stands at a later step. So when the answer came
    // through an instance that is not one of the item's open steps, read it again through the open one.
    const via = text(d._activity_instance_id);
    const now = st.contexts[0];
    if (via !== null && now !== undefined && !st.contexts.some((c) => c.aiid === via)) st = parseState(flow, itemId, await get(now.aiid));
    if (st.contexts[0] !== undefined) ids.activityInstance.set(itemId, st.contexts[0].aiid);
    return st;
  }

  async function writeForm(ch: RowChange): Promise<void> {
    const F = FLOWS[ch.flow].id;
    if (ch.kind === "retire") {
      const itemId = ids.byBusinessId[ch.flow].get(ch.key);
      const title = TITLE[ch.flow] ?? FLOWS[ch.flow].businessKey;
      const old = ch.before?.fields[title];
      if (itemId === undefined || typeof old !== "string") return;
      await call("POST", `/form/2/{acc}/${F}/batch`, [{ _id: itemId, [title]: `[RETIRED] ${old}` }]);
      ids.byBusinessId[ch.flow].delete(ch.key);
      ids.byItemId.delete(itemId);
      progress.note(`${ch.label} retired`);
      report.steps.push(`${ch.label}: retired (retitled [RETIRED], never deleted)`);
      return;
    }
    let itemId = ids.byBusinessId[ch.flow].get(ch.key);
    if (itemId === undefined) {
      const { out, sent } = body(ch, Object.keys(ch.want).filter((f) => ch.want[f] !== null && ch.want[f] !== ""));
      itemId = await createOnce(ch, async () => {
        const echo = rowsOf(await call("POST", `/form/2/{acc}/${F}/batch`, [{ ...out, _is_created: true }]));
        return echo[0]?._id;
      });
      setId(ch.flow, ch.key, itemId);
      remember(ch, itemId, sent);
      progress.note(`${ch.label} created`);
      report.steps.push(`${ch.label}: created`);
      return;
    }
    const { out, sent } = body(ch, ch.changed);
    if (Object.keys(out).length === 0) return;
    await call("POST", `/form/2/{acc}/${F}/batch`, [{ _id: itemId, ...out }]);
    remember(ch, itemId, sent);
    progress.note(`${ch.label} updated`);
    report.steps.push(`${ch.label}: ${Object.keys(out).length} field(s) updated`);
  }

  async function statusId(flow: FlowKey, name: string): Promise<string> {
    const known = ids.statusIds.get(name);
    if (known !== undefined) return known;
    // Not seen on any card yet: the board's caseflow metadata names every status.
    const meta = (await call("GET", `/flow/2/{acc}/case/${FLOWS[flow].id}`)) as { _default_workflow_id?: string };
    const cfd = (await call("GET", `/metadata/2/{acc}/case/${FLOWS[flow].id}/caseflow/${meta._default_workflow_id ?? ""}/draft`)) as Record<string, any>;
    for (const id of cfd?.[cfd?.Root]?.["CaseFlow::Status"] ?? []) if (typeof cfd[id]?.Name === "string") ids.statusIds.set(cfd[id].Name, id);
    const found = ids.statusIds.get(name);
    if (found === undefined) throw new ServiceError("invalid_state", `The Kissflow board has no status called ${name}.`);
    return found;
  }

  async function writeBoard(ch: RowChange): Promise<void> {
    const C = FLOWS[ch.flow].id;
    let itemId = ids.byBusinessId[ch.flow].get(ch.key);
    if (itemId === undefined) {
      const { out, sent } = body(ch, Object.keys(ch.want).filter((f) => ch.want[f] !== null && ch.want[f] !== ""));
      itemId = await createOnce(ch, async () => {
        try {
          return ((await call("POST", `/case/2/{acc}/${C}`, out)) as { _id?: string })._id;
        } catch (e) {
          const k = e instanceof KfCallError ? e : kfError(null, e);
          // master §3.7: a board may insist on its starter Summary; a 4xx did not commit, so retry once with it.
          if (k.status !== null && k.status < 500 && /summary/i.test(k.message)) return ((await call("POST", `/case/2/{acc}/${C}`, { Summary: out[FLOWS[ch.flow].businessKey], ...out })) as { _id?: string })._id;
          throw e;
        }
      });
      setId(ch.flow, ch.key, itemId);
      remember(ch, itemId, sent);
      progress.note(`${ch.label} created`);
      report.steps.push(`${ch.label}: card created`);
    } else {
      const { out, sent } = body(ch, ch.changed);
      if (Object.keys(out).length > 0) {
        try {
          await call("POST", `/case/2/{acc}/${C}/${itemId}`, out);
        } catch (e) {
          const k = e instanceof KfCallError ? e : kfError(null, e);
          if (!(k.status === 404 || k.status === 405 || /EndpointNotFound/.test(k.message))) throw e;
          // ASSUMPTION (master §3.7 view-scoped family): the card update route; kf:contract reports which one answers.
          await call("PUT", `/case/2/{acc}/${C}/view/${C}_all/${itemId}/update`, out);
        }
        remember(ch, itemId, sent);
        progress.note(`${ch.label} updated`);
        report.steps.push(`${ch.label}: ${Object.keys(out).length} field(s) updated`);
      }
    }
    if (ch.status === undefined) return;
    const card = (await call("GET", `/case/2/{acc}/${C}/${itemId}`)) as Record<string, unknown>;
    if (text(card._status_name) === ch.status) return;
    const to = await statusId(ch.flow, ch.status);
    await call("POST", `/case/2/{acc}/${C}/${itemId}/${text(card._status_id) ?? ""}/move`, { _status_id: to });
    progress.note(`${ch.label} moved to ${ch.status}`);
    report.steps.push(`${ch.label}: moved ${text(card._status_name) ?? "?"} → ${ch.status}`);
  }

  async function writeProcess(ch: RowChange): Promise<void> {
    const P = FLOWS[ch.flow].id;
    const plan = plans.get(ch) as { from: number; to: number; action: Action };
    const ph = phases(ch.flow);
    let st = states.get(ch) ?? null;
    let stepName: string | null = st?.contexts[0]?.step ?? (ph[0] as StepDef[])[0]?.name ?? null;
    let sentNow: string[] = [];
    try {
      if (st === null) {
        const start = (ph[0] as StepDef[])[0] as StepDef;
        const { out, sent } = body(ch, Object.keys(ch.want).filter((f) => ch.want[f] !== null && ch.want[f] !== "" && permAt(ch.flow, start.name, f) === "Editable"));
        sentNow = Object.keys(out);
        let aiid: string | undefined;
        const itemId = await createOnce(ch, async () => {
          const r = (await call("POST", `/process/2/{acc}/${P}`, out)) as { _id?: string; _activity_instance_id?: string };
          aiid = r._activity_instance_id;
          return r._id;
        });
        setId(ch.flow, ch.key, itemId, aiid ?? ids.activityInstance.get(itemId));
        st = await readProcess(ch.flow, itemId);
        remember(ch, itemId, sent);
        progress.note(`${ch.label} created at ${start.name}`);
        report.steps.push(`${ch.label}: created at ${start.name}`);
      }
      const itemId = st.itemId;
      /** Writes every wanted value this step takes that Kissflow does not hold yet (Mandatory ones only when submitting). */
      const fill = async (ctx: { step: string; aiid: string }, submitting: boolean) => {
        stepName = ctx.step;
        const fields = Object.keys(ch.want).filter((f) => {
          const p = permAt(ch.flow, ctx.step, f);
          if (!(p === "Editable" || (submitting && p === "Mandatory"))) return false;
          if (!ch.changed.has(f) && (ch.want[f] === null || ch.want[f] === "")) return false;
          return !holds(ch.want[f] as Want, (st as ProcState).fields[f], ids);
        });
        const { out, sent } = body(ch, fields);
        sentNow = Object.keys(out);
        if (sentNow.length === 0) return;
        await call("POST", `/process/2/{acc}/${P}/${itemId}/${ctx.aiid}`, out);
        Object.assign((st as ProcState).fields, out);
        remember(ch, itemId, sent);
        progress.note(`${ch.label}: ${sentNow.length} field(s) at ${ctx.step}`);
      };
      const open = () => (st as ProcState).contexts;
      if (plan.action === "stay" || (plan.action === "stop" && plan.to === st.phase)) {
        for (const ctx of open()) await fill(ctx, false);
        return;
      }
      if (plan.action === "reject") {
        for (const ctx of open()) await fill(ctx, false);
        const ctx = open()[0];
        if (ctx === undefined) return;
        stepName = ctx.step;
        sentNow = [];
        // The documented body is { Note } (Kissflow API reference, "Reject an item"); a { Comment } body is accepted and dropped.
        await call("POST", `/process/2/{acc}/${P}/${itemId}/${ctx.aiid}/reject`, { Note: ch.comment ?? "Rejected." });
        progress.note(`${ch.label} rejected at ${ctx.step}`);
        report.steps.push(`${ch.label}: rejected at ${ctx.step}`);
        st = await readProcess(ch.flow, itemId);
        return;
      }
      if (plan.action === "withdraw") {
        for (const ctx of open()) await fill(ctx, false);
        const first = open()[0];
        if (st.status === "Draft" && first !== undefined) {
          // Kissflow offers a never-submitted draft only Save, Submit and Discard, and Discard deletes it. Nothing is
          // deleted here: the initiator submits the draft and withdraws it at once, so it ends Withdrawn, with the note.
          await fill(first, true);
          stepName = first.step;
          sentNow = [];
          await call("POST", `/process/2/{acc}/${P}/${itemId}/${first.aiid}/submit`, {});
          progress.note(`${ch.label} submitted at ${first.step} to be withdrawn`);
          st = await readProcess(ch.flow, itemId);
        }
        stepName = open()[0]?.step ?? stepName;
        sentNow = [];
        // ASSUMPTION (Kissflow's own web client, process module withdrawForm): the initiator's withdraw is
        // POST …/{item}/withdraw { Note }, with no activity instance in the path. kf:contract checks it on a [TEST] item.
        await call("POST", `/process/2/{acc}/${P}/${itemId}/withdraw`, { Note: ch.comment ?? "Withdrawn." });
        progress.note(`${ch.label} withdrawn`);
        report.steps.push(`${ch.label}: withdrawn at ${stepName ?? "?"}`);
        st = await readProcess(ch.flow, itemId);
        return;
      }
      if (plan.action === "sendback") {
        for (const ctx of open()) await fill(ctx, false);
        const ctx = open()[0];
        const toStep = ((ph[plan.to] as StepDef[])[0] as StepDef).name;
        if (ctx === undefined) return;
        stepName = ctx.step;
        sentNow = [];
        // Kissflow's own web client: GET …/{aiid}/sendback/path lists the steps this one may send back to (each a past
        // activity instance), then POST …/{aiid}/sendback { Note, _id: that instance }. A step name instead answers 500.
        const path = (await call("GET", `/process/2/{acc}/${P}/${itemId}/${ctx.aiid}/sendback/path`)) as { SendBackPath?: Array<{ _id?: unknown; Name?: unknown }> } | null;
        const back = (path?.SendBackPath ?? []).filter((s) => s.Name === toStep && typeof s._id === "string").at(-1);
        if (back === undefined)
          throw new ServiceError("invalid_state", `Kissflow does not offer ${toStep} as a step to send ${ch.label} back to from ${ctx.step}; it was not sent back.${progress.tail()}`);
        await call("POST", `/process/2/{acc}/${P}/${itemId}/${ctx.aiid}/sendback`, { Note: ch.comment ?? "Sent back.", _id: back._id });
        progress.note(`${ch.label} sent back to ${toStep}`);
        report.steps.push(`${ch.label}: sent back ${ctx.step} → ${toStep}`);
        st = await readProcess(ch.flow, itemId);
        return;
      }
      // Walk forward: fill and submit every open step until the item stands at the landing phase (or closes).
      const fromStep = open().map((c) => c.step).join(" + ");
      for (let guard = 0; st.phase < plan.to && st.status !== "Completed" && guard < ph.length + 2; guard++) {
        const was = st.phase;
        for (const ctx of open()) {
          await fill(ctx, true);
          stepName = ctx.step;
          sentNow = [];
          await call("POST", `/process/2/{acc}/${P}/${itemId}/${ctx.aiid}/submit`, {});
          progress.note(`${ch.label} submitted at ${ctx.step}`);
        }
        st = await readProcess(ch.flow, itemId);
        if (st.status === "Completed") break;
        const skipped = ph.slice(was + 1, st.phase).every((p) => p.every((s) => !stepRuns(s, st?.fields ?? {})));
        if (st.phase <= was || st.phase > plan.to || !skipped)
          throw new ServiceError("invalid_state", `Kissflow moved ${ch.label} to ${st.contexts.map((c) => c.step).join(" and ") || "an unexpected step"}, not towards ${((ph[plan.to] as StepDef[])[0] as StepDef).name}; the screen was not updated.${progress.tail()}`);
      }
      if (st.status !== "Completed") for (const ctx of open()) await fill(ctx, false);
      report.steps.push(`${ch.label}: ${fromStep} → ${st.status === "Completed" ? "Closed" : open().map((c) => c.step).join(" + ")}`);
    } catch (e) {
      throw explain(e, ch.label, stepName, sentNow, ch.flow, progress);
    }
  }

  for (const ch of changes) {
    const fam = FLOWS[ch.flow].family;
    try {
      if (fam === "process") await writeProcess(ch);
      else if (fam === "case") await writeBoard(ch);
      else await writeForm(ch);
    } catch (e) {
      throw explain(e, ch.label, null, Object.keys(ch.want).filter((f) => ch.changed.has(f)), null, progress);
    }
  }

  // ── 4. read back: every item written must hold what was sent (and stand at the step or status it should) ─────────
  for (const ch of changes) {
    const w = written.get(ch);
    const fam = FLOWS[ch.flow].family;
    const itemId = w?.itemId ?? ids.byBusinessId[ch.flow].get(ch.key);
    if (itemId === undefined || ch.kind === "retire") continue;
    if (w === undefined && fam === "form") continue;
    let got: Record<string, unknown>;
    let hidden = new Set<string>();
    try {
      if (fam === "process") {
        const st = await readProcess(ch.flow, itemId);
        got = st.fields;
        const plan = plans.get(ch);
        const t = ch.target;
        const stepNow = st.status === "Completed" ? "Closed" : (st.contexts[0]?.step ?? "");
        hidden = new Set(Object.keys(w?.sent ?? {}).filter((f) => st.status !== "Completed" && permAt(ch.flow, stepNow, f) === "Hidden"));
        if (plan?.action === "reject" && st.status !== "Rejected") throw new ServiceError("invalid_state", `Kissflow still shows ${ch.label} as ${st.status}, not rejected; the screen was not updated.`);
        if (plan?.action === "withdraw" && (text(st.fields._status) ?? "").toLowerCase() !== "withdrawn")
          throw new ServiceError("invalid_state", `Kissflow shows ${ch.label} as ${text(st.fields._status) ?? st.status}, not withdrawn; the screen was not updated.${progress.tail()}`);
        if (plan?.action === "stop" && t !== undefined && t !== null && t.step !== "" && st.status !== "Rejected") {
          const ok = t.step === "Closed" ? st.status === "Completed" : st.contexts.some((c) => c.step === t.step);
          if (!ok) throw new ServiceError("invalid_state", `Kissflow shows ${ch.label} at ${stepNow || st.status}, not at ${t.step}; the screen was not updated.`);
        }
      } else if (fam === "case") {
        got = (await call("GET", `/case/2/{acc}/${FLOWS[ch.flow].id}/${itemId}`)) as Record<string, unknown>;
        if (ch.status !== undefined && text(got._status_name) !== ch.status) throw new ServiceError("invalid_state", `Kissflow shows ${ch.label} in ${text(got._status_name) ?? "no status"}, not ${ch.status}; the screen was not updated.`);
      } else got = (await call("GET", `/form/2/{acc}/${FLOWS[ch.flow].id}/${itemId}`)) as Record<string, unknown>;
    } catch (e) {
      throw e instanceof ServiceError ? e : explain(e, ch.label, null, [], null, progress);
    }
    const wrong = Object.entries(w?.sent ?? {}).filter(([f, v]) => !hidden.has(f) && !holds(v, got[f], ids)).map(([f]) => f);
    if (wrong.length > 0)
      throw new ServiceError("invalid_state", `Kissflow saved ${ch.label} but read back different values for ${listOf(wrong.map(fieldLabel))}; the screen was not updated.${progress.tail()}`);
  }
  return report;
}
