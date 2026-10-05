// A simulated Kissflow behind the transport interface, for tests only (never bundled: nothing in the app imports it).
// It holds items per flow and answers the REST routes the Kissflow services use, with the refusals the live tenant
// gives, so the write side can be built and proven offline:
//   dataform  POST …/batch (create with _is_created, update with _id) · GET …/{item} · POST …/allitems/list
//   process   POST …/{P} (create at the StartEvent) · POST …/{item}/{aiid} (the assignee's update) · …/submit ·
//             …/reject {Note} · GET …/sendback/path · …/sendback {Note, _id} · POST …/{item}/withdraw {Note} ·
//             GET …/{item}/{aiid}?_response_type=full
//   board     POST /case/…/{C} (create) · GET/POST …/{item} (read, update) · POST …/{item}/{fromStatus}/move
// Refusals it reproduces: a field the step does not let you edit (400 PermissionDeniedToUpdate), a step-Mandatory
// field while D22 is pending (the same 400, the live behaviour), a Mandatory field left blank at submit
// (400 FormValidationError), a DateTime with milliseconds, an unknown field (FieldNotFound), a bare-string reference,
// a stale activity instance, a reject of a never-submitted draft (400 050202), and a send-back whose target is not a
// past step on the item's send-back path (500 processError). As live, an item read through an activity instance that
// has finished answers that instance's own _status ("Completed"), and a draft shows no step in _current_context.
// Steps advance by the blueprint: parallel arms join, conditional steps run only when their condition holds (the
// trade-activity graph's AND / OR / NOT / ISBLANK / HAS conditions included), and a GotoTask after a step jumps back
// when its condition holds. The graph's hidden buttons are enforced as live (P7: a Hidden Reject or Withdraw answers
// 400 050312; a send-back to a step outside the step's targets is not offered). Every process item is created by the
// simulated API user, whose id `_created_by` carries (User fields resolve to it in the one-account demo, D30).
// It seeds itself from a World through the forward map (as seeding would), or from raw rows (the seeding payloads).
import type { World } from "@/domain/types";
import { blueprintOf, buttonShown, fieldType, gotoFrom, hasField, listItems, NEVER_WRITTEN, parallelArms, permAt, phaseOf, phases, stepDef, stepRuns, type StepDef } from "./blueprint";
import { FLOW_LIST, FLOWS, type FlowDef, type FlowKey } from "./flows";
import { designView, disputeStatusName, forwardWorld, isKfUsers, PROCESS_COLLECTION, processTarget, type KfValue } from "./forward";
import { businessIdOf, personIdFor, type KfIdMap } from "./inverse";
import { KfCallError, pageAll, traced, type CallTrace, type HttpMethod, type KfRow, type KfTransport, type TransportStatus } from "./transport";

interface Context {
  step: string;
  aiid: string;
  done: boolean;
}
interface Item {
  _id: string;
  flow: FlowKey;
  fields: Record<string, unknown>;
  /** Process items. */
  status?: "Draft" | "InProgress" | "Completed" | "Rejected" | "Withdrawn";
  phase?: number;
  contexts?: Context[];
  /** Activity instances the item has left: steps submitted or sent back from, and conditional steps skipped. */
  past?: Array<{ aiid: string; step: string; state: "Completed" | "Skipped" }>;
  /** Reject, send-back and withdraw notes, as live keeps them in _note. */
  notes?: Array<{ Note: string | null; Type: string }>;
  /** Board cards. */
  statusName?: string;
  createdAt: string;
}

export interface FakeCall {
  method: HttpMethod;
  path: string;
  body?: unknown;
  ok: boolean;
}

export interface FakeOptions {
  /** D22 applied: the step-Mandatory routing helpers accept writes. Default false, as the live app is today. */
  d22Applied?: boolean;
  /** Fields accepted with 200 but not stored (live: a Select value outside its list is dropped silently). */
  dropFields?: string[];
  /** Fail a call before (or, with `after`, after) it is applied: a simulated outage or a 5xx that committed. */
  failWhen?: (call: { method: HttpMethod; path: string; body?: unknown }) => { status: number; message: string; after?: boolean } | undefined;
}

export interface FakeSnapshot {
  items: Item[];
  seq: number;
}

export interface FakeKissflow extends KfTransport {
  readonly calls: FakeCall[];
  /** A copy of everything stored, to seed another simulated Kissflow quickly (tests seed once per file). */
  snapshot(): FakeSnapshot;
  restore(s: FakeSnapshot): void;
  /** Business key ↔ item id, as hydrate would build it from these rows (for services built on a known world). */
  idMap(): KfIdMap;
  /** The raw stored item, for assertions. */
  item(flow: FlowKey, key: string): (KfRow & { _status?: string; _current_step?: string; _status_name?: string }) | undefined;
  rows(flow: FlowKey): KfRow[];
  options: FakeOptions;
}

const err = (status: number, type: string, message: string, code = "KISSFLOW_ERROR_0000") => new KfCallError(status, code, type, message);
/** The simulated API user: the creator of every process item (live: the API key's user). */
export const FAKE_API_USER = { _id: "UsFakeApiUser", Name: "API user" } as const;
const STATUS_ID = (name: string) => `Status_${name.replace(/[^A-Za-z]/g, "").toLowerCase()}`;
const FLOW_BY_ID = new Map(FLOW_LIST.map((f) => [f.id, f.key]));

export function createFakeKissflow(opts: FakeOptions = {}): FakeKissflow & { seedWorld(world: World, offsetMs?: number): void; seedRows(rowsByFlowId: Record<string, KfRow[]>): void } {
  const items = new Map<string, Item>();
  const byFlow = new Map<FlowKey, Item[]>();
  const calls: FakeCall[] = [];
  const trace: CallTrace[] = [];
  let seq = 0;
  const newId = (prefix: string) => `${prefix}${(++seq).toString(36).padStart(5, "0")}`;
  const now = () => new Date(Date.UTC(2026, 8, 24, 5, 0, 0) + seq * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");

  function add(it: Item): Item {
    items.set(it._id, it);
    byFlow.set(it.flow, [...(byFlow.get(it.flow) ?? []), it]);
    return it;
  }
  const flowOf = (id: string): FlowKey => {
    const f = FLOW_BY_ID.get(id);
    if (f === undefined) throw err(403, "PermissionDeniedError", `No flow ${id}`, "KISSFLOW_ERROR_00010");
    return f;
  };

  // ── values ───────────────────────────────────────────────────────────────────────────────────────────────────────
  function checkValue(flow: FlowKey, field: string, v: unknown): void {
    if (!hasField(flow, field)) throw err(400, "FieldNotFound", `Field ${field} is not in ${FLOWS[flow].name}`, "KISSFLOW_ERROR_01003");
    const t = fieldType(flow, field) as string;
    if (NEVER_WRITTEN.has(t)) throw err(400, "PermissionDeniedToUpdate", `${field} cannot be written`, "KISSFLOW_ERROR_050313");
    if (v === null || v === "" || v === undefined) return; // a deliberate clear
    if (t === "DateTime" && (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v)))
      throw err(400, "InvalidDateTime", `${field}: "${String(v)}" is not a date and time without milliseconds`, "KISSFLOW_ERROR_01020");
    if (t === "Date" && (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v))) throw err(400, "InvalidDate", `${field}: "${String(v)}" is not a date`, "KISSFLOW_ERROR_01020");
    if (t === "Number" && typeof v !== "number") throw err(400, "TypeMissMatchError", `${field} takes a number`);
    if (t === "Boolean" && typeof v !== "boolean") throw err(400, "TypeMissMatchError", `${field} takes true or false`);
    if (t === "Multiselect" && (!Array.isArray(v) || v.some((x) => typeof x !== "string"))) throw err(400, "TypeMissMatchError", `${field} takes a list of strings`);
    // Users as { _id } (probes P2/P3): a bare string is refused here so the bug cannot hide.
    if (t === "User" && (typeof v !== "object" || Array.isArray(v) || typeof (v as { _id?: unknown })._id !== "string")) throw err(400, "TypeMissMatchError", `${field} takes { _id } of a user`);
    if (t === "MultiUser" && (!Array.isArray(v) || v.some((x) => typeof x !== "object" || x === null || typeof (x as { _id?: unknown })._id !== "string"))) throw err(400, "TypeMissMatchError", `${field} takes a list of { _id } users`);
    if (t === "Reference") {
      const id = v !== null && typeof v === "object" && !Array.isArray(v) ? (v as { _id?: unknown })._id : undefined;
      // master §3.5: a bare string or an array is silently dropped live; the fake refuses it so the bug cannot hide.
      if (typeof id !== "string" || !items.has(id)) throw err(400, "InvalidReference", `${field} must be { _id } of an existing item`);
    }
  }
  function stored(v: unknown): unknown {
    if (Array.isArray(v)) return v.map((x) => (x !== null && typeof x === "object" && typeof (x as { _id?: unknown })._id === "string" && !items.has((x as { _id: string })._id) ? { _id: (x as { _id: string })._id, Name: "user", Kind: "User" } : x));
    if (v !== null && typeof v === "object" && !Array.isArray(v) && typeof (v as { _id?: unknown })._id === "string" && !items.has((v as { _id: string })._id)) return { _id: (v as { _id: string })._id, Name: "user", Kind: "User" };
    if (v !== null && typeof v === "object" && !Array.isArray(v) && typeof (v as { _id?: unknown })._id === "string") {
      const target = items.get((v as { _id: string })._id);
      return { _id: (v as { _id: string })._id, Name: target === undefined ? "" : String(target.fields[FLOWS[target.flow].businessKey] ?? "") };
    }
    return v;
  }
  /** Live (probe P9): a Select or Multiselect value outside the field's list is taken with 200 and clears the field. */
  const offList = (flow: FlowKey, k: string, v: unknown): boolean => {
    const items = listItems(flow, k);
    if (items === null || v === null || v === undefined || v === "") return false;
    return (Array.isArray(v) ? v : [v]).some((x) => typeof x !== "string" || !items.includes(x));
  };
  const apply = (it: Item, body: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(body))
      if (!k.startsWith("_") && !(opts.dropFields ?? []).includes(k)) {
        if (offList(it.flow, k, v)) delete it.fields[k];
        else it.fields[k] = stored(v);
      }
  };

  // ── process steps ────────────────────────────────────────────────────────────────────────────────────────────────
  /**
   * The steps a phase opens. A parallel block opens one step per arm: the arm's first step whose condition holds on the
   * item (an arm with none is skipped), as Kissflow runs conditional arms (P6: the rework arms).
   */
  const ctxs = (flow: FlowKey, phase: number, fields?: Record<string, unknown>): Context[] => {
    const arms = parallelArms(flow, phase);
    if (arms === null || fields === undefined) return (phases(flow)[phase] ?? []).map((s) => ({ step: s.name, aiid: newId("Ai"), done: false }));
    return arms.flatMap((arm) => {
      const first = arm.find((s) => stepRuns(s, fields));
      return first === undefined ? [] : [{ step: first.name, aiid: newId("Ai"), done: false }];
    });
  };
  /** The next step of an arm after `step` whose condition holds (the re-approval arm: Finance return → Re-approval 1–4), or null. */
  const nextInArm = (flow: FlowKey, phase: number, step: string, fields: Record<string, unknown>): StepDef | null => {
    const arm = parallelArms(flow, phase)?.find((a) => a.some((s) => s.name === step));
    if (arm === undefined) return null;
    return arm.slice(arm.findIndex((s) => s.name === step) + 1).find((s) => stepRuns(s, fields)) ?? null;
  };
  /** The item leaves its current steps: their activity instances stay readable, as finished ones. */
  const retire = (it: Item) => {
    it.past = [...(it.past ?? []), ...(it.contexts ?? []).map((c) => ({ aiid: c.aiid, step: c.step, state: "Completed" as const }))];
  };
  /** A seeded item was walked to its phase: the steps before it are finished (or skipped, when their condition failed). */
  const walked = (it: Item, upTo: number) => {
    it.past = phases(it.flow).slice(0, upTo).flatMap((ph) => ph.map((s) => ({ aiid: newId("Ai"), step: s.name, state: stepRuns(s, it.fields) ? ("Completed" as const) : ("Skipped" as const) })));
  };
  function enterPhase(it: Item, from: number): void {
    const ph = phases(it.flow);
    // A GotoTask after the phase just completed takes the item back (or on) to its target when its condition holds.
    const jump = from > 0 ? gotoFrom(it.flow, from - 1, it.fields) : null;
    retire(it);
    let k = jump ?? from;
    for (let guard = 0; k < ph.length - 1 && (ph[k] as StepDef[]).every((s) => !stepRuns(s, it.fields)) && guard < 4 * ph.length; guard++) {
      for (const s of ph[k] as StepDef[]) it.past = [...(it.past ?? []), { aiid: newId("Ai"), step: s.name, state: "Skipped" }];
      // A GotoTask after a skipped block still runs (live P6: rework arms skipped, the loop back to finance review evaluated).
      k = gotoFrom(it.flow, k, it.fields) ?? k + 1;
    }
    if (k >= ph.length - 1) {
      it.phase = ph.length - 1;
      it.status = "Completed";
      it.contexts = [];
      return;
    }
    it.phase = k;
    it.status = "InProgress";
    it.contexts = ctxs(it.flow, k, it.fields);
  }
  function current(it: Item, aiid: string): Context {
    const c = (it.contexts ?? []).find((x) => x.aiid === aiid && !x.done);
    if (c === undefined || it.status === "Completed" || it.status === "Rejected" || it.status === "Withdrawn") throw err(400, "PermissionDenied", "You do not have permission to submit/update this item anymore", "KISSFLOW_ERROR_050302");
    return c;
  }
  /** Live (25 Sep, PRM-2026-0176): a reject of a draft that was never submitted is refused. */
  const refuseDraft = (it: Item) => {
    if (it.status === "Draft") throw err(400, "ValidationExceptions", "You don't have permission to submit this item anymore.", "KISSFLOW_ERROR_050202");
  };
  /** The steps a send-back may target (GET …/sendback/path): the latest finished instance of each earlier step. */
  function sendBackPath(it: Item): Array<{ _id: string; _activity_id: string; Name: string }> {
    const latest = new Map<string, string>();
    // The graph's send-back targets for the open step ([] = Send back hidden); absent = every passed step (the default).
    const allowed = stepDef(it.flow, (it.contexts ?? []).find((c) => !c.done)?.step ?? "")?.sendBack;
    for (const p of it.past ?? []) if (p.state === "Completed" && phaseOf(it.flow, p.step) < (it.phase ?? 0) && (allowed === undefined || allowed.includes(p.step))) latest.set(p.step, p.aiid);
    return [...latest].sort(([a], [b]) => phaseOf(it.flow, a) - phaseOf(it.flow, b)).map(([step, aiid]) => ({ _id: aiid, _activity_id: `Activity_${step.replace(/\W/g, "").toLowerCase()}`, Name: step }));
  }
  function checkStepWrite(it: Item, step: string, body: Record<string, unknown>): void {
    const refused: string[] = [];
    for (const [k, v] of Object.entries(body)) {
      if (k.startsWith("_")) continue;
      checkValue(it.flow, k, v);
      const p = permAt(it.flow, step, k);
      if (p === "Editable" || (p === "Mandatory" && opts.d22Applied === true)) continue;
      refused.push(k);
    }
    if (refused.length > 0) throw err(400, "PermissionDeniedToUpdate", `You do not have permission to update the fields ${refused.join(", ")}`, "KISSFLOW_ERROR_050313");
  }
  /**
   * One process item as Kissflow answers it. `via` is the activity instance it is read through (undefined: a list row;
   * null: the admin read, which names none). Live (25 Sep): through a finished instance other than the StartEvent the
   * answer carries that instance's own _status, "Completed", with the item's real step in _current_step and
   * _current_context; through a skipped instance it is refused.
   */
  function processView(it: Item, via?: string | null): KfRow {
    const open = (it.contexts ?? []).filter((c) => !c.done);
    const step = it.status === "Completed" ? "Closed" : (open[0]?.step ?? it.contexts?.[0]?.step ?? "");
    const hidden = new Set(Object.keys(it.fields).filter((f) => it.status !== "Completed" && permAt(it.flow, step, f) === "Hidden"));
    let status: string = it.status ?? "";
    let aiid: string | undefined = open[0]?.aiid ?? it.contexts?.[0]?.aiid ?? "";
    if (via === null) aiid = undefined;
    else if (via !== undefined) {
      const mine = (it.contexts ?? []).find((c) => c.aiid === via);
      const gone = (it.past ?? []).find((c) => c.aiid === via);
      if (mine === undefined && gone === undefined) throw err(404, "DocumentNotFound", `The item, ${via}, could not be located within ActivityInstance.`, "KISSFLOW_ERROR_01015");
      if (gone?.state === "Skipped") throw err(400, "ValidationExceptions", "This step was skipped for the item", "KISSFLOW_ERROR_050202");
      aiid = via;
      const finished = mine?.done === true || gone !== undefined;
      if (finished && (mine ?? gone)?.step !== phases(it.flow)[0]?.[0]?.name) status = "Completed";
    }
    return {
      _id: it._id, ...Object.fromEntries(Object.entries(it.fields).filter(([k]) => !hidden.has(k))), _status: status, _current_step: step, _created_at: it.createdAt, _created_by: { ...FAKE_API_USER },
      ...(aiid !== undefined ? { _activity_instance_id: aiid } : {}),
      // A draft names no step or instance in its context (live); the step and instance are the top-level fields.
      _current_context: it.status === "Draft" ? [{ _status: "Draft" }] : open.map((c) => ({ _context_current_step: c.step, _context_activity_instance_id: c.aiid, NodeType: "UserTask" })),
      ...(it.notes !== undefined && it.notes.length > 0 ? { _note: it.notes } : {})
    };
  }
  const listRow = (it: Item): KfRow => {
    if (it.status !== undefined) return { ...processView(it), ...it.fields };
    if (it.statusName !== undefined) return { _id: it._id, ...it.fields, _status_name: it.statusName, _status_id: STATUS_ID(it.statusName), _created_at: it.createdAt };
    return { _id: it._id, ...it.fields, _created_at: it.createdAt };
  };

  // ── routes ───────────────────────────────────────────────────────────────────────────────────────────────────────
  function route(method: HttpMethod, rawPath: string, body: unknown): unknown {
    const [path] = rawPath.split("?") as [string];
    const all = path.split("/").filter(Boolean); // [family, "2", acc, flowId, ...]
    // The admin read of one process item (GET /process/2/{acc}/admin/{P}/{item}) answers like the assignee read.
    const seg = all[0] === "process" && all[3] === "admin" && method === "GET" ? [...all.slice(0, 3), all[4] ?? "", all[5] ?? "", "Ai-admin"] : all;
    const [family, , , flowId, a, b, c, d] = seg;
    if (family === "form" && flowId !== undefined) {
      const flow = flowOf(flowId);
      if (method === "POST" && a === "batch") {
        if (!Array.isArray(body)) throw err(400, "TypeMissMatchError", "batch takes a list of rows");
        const rows = body as Array<Record<string, unknown>>;
        for (const r of rows) {
          for (const [k, v] of Object.entries(r)) if (!k.startsWith("_")) checkValue(flow, k, v);
          if (typeof r._id === "string" && items.get(r._id)?.flow !== flow) throw err(404, "DocumentNotFound", `No item ${r._id}`);
        }
        return rows.map((r) => {
          const it = typeof r._id === "string" ? (items.get(r._id) as Item) : add({ _id: newId("Pk"), flow, fields: {}, createdAt: now() });
          apply(it, r);
          return listRow(it);
        });
      }
      if (method === "POST" && a === "allitems" && b === "list") {
        const q = new URLSearchParams(rawPath.split("?")[1] ?? "");
        const size = Number(q.get("page_size") ?? 50), page = Number(q.get("page_number") ?? 1);
        const all = (byFlow.get(flow) ?? []).map(listRow);
        return { Data: all.slice((page - 1) * size, page * size), count: all.length };
      }
      if (method === "GET" && a !== undefined && b === undefined) {
        const it = items.get(a);
        if (it === undefined || it.flow !== flow) throw err(404, "DocumentNotFound", `No item ${a}`);
        return listRow(it);
      }
    }
    if (family === "process" && flowId !== undefined) {
      const flow = flowOf(flowId);
      if (method === "POST" && a === undefined) {
        const it: Item = { _id: newId("Pk"), flow, fields: {}, status: "Draft", phase: 0, contexts: ctxs(flow, 0), createdAt: now() };
        checkStepWrite(it, (phases(flow)[0] as StepDef[])[0]?.name ?? "", (body ?? {}) as Record<string, unknown>);
        add(it);
        apply(it, (body ?? {}) as Record<string, unknown>);
        return { _id: it._id, _activity_instance_id: it.contexts?.[0]?.aiid, ModelId: flowId };
      }
      const it = a === undefined ? undefined : items.get(a);
      if (it === undefined || it.flow !== flow) throw err(404, "DocumentNotFound", `No item ${a ?? ""}`);
      if (method === "GET" && b !== undefined && c === undefined) return processView(it, b === "Ai-admin" ? null : b);
      if (method === "POST" && b === "withdraw" && c === undefined) {
        // The initiator's withdraw (Kissflow's web client: POST …/{item}/withdraw {Note}). ASSUMPTION: a never-submitted
        // draft is refused as the reject refuses it; Kissflow offers a draft only Save, Submit and Discard.
        refuseDraft(it);
        if (it.status !== "InProgress") throw err(400, "PermissionDenied", "You do not have permission to submit/update this item anymore", "KISSFLOW_ERROR_050302");
        const at = (it.contexts ?? []).find((c) => !c.done)?.step ?? "";
        if (!buttonShown(flow, at, "withdraw")) throw err(400, "ButtonValidationError", "You cannot Withdraw this item as it is restricted at this step.", "KISSFLOW_ERROR_050312");
        const note = (body as { Note?: unknown } | undefined)?.Note;
        it.status = "Withdrawn";
        it.notes = [...(it.notes ?? []), { Note: typeof note === "string" && note.trim() !== "" ? note : null, Type: "withdraw" }];
        return { Success: "Withdrawn successfully" };
      }
      if (method === "POST" && b !== undefined && c === undefined) {
        const ctx = current(it, b);
        checkStepWrite(it, ctx.step, (body ?? {}) as Record<string, unknown>);
        apply(it, (body ?? {}) as Record<string, unknown>);
        return processView(it);
      }
      if (method === "POST" && b !== undefined && c === "submit") {
        const ctx = current(it, b);
        const missing = Object.keys(blueprintOf(flow).fields).filter((f) => permAt(flow, ctx.step, f) === "Mandatory" && (it.fields[f] === undefined || it.fields[f] === null || it.fields[f] === ""));
        if (missing.length > 0) throw err(400, "FormValidationError", `Value is required: ${missing.join(", ")}`, "KISSFLOW_ERROR_050312");
        // Inside a parallel arm the next step of the same arm opens (its own instance); the block joins when every arm is done.
        const next = nextInArm(flow, it.phase ?? 0, ctx.step, it.fields);
        if (next !== null) {
          it.past = [...(it.past ?? []), { aiid: ctx.aiid, step: ctx.step, state: "Completed" }];
          it.contexts = (it.contexts ?? []).map((x) => (x === ctx ? { step: next.name, aiid: newId("Ai"), done: false } : x));
          return { success: "Submitted successfully" };
        }
        ctx.done = true;
        if ((it.contexts ?? []).every((x) => x.done)) enterPhase(it, (it.phase ?? 0) + 1);
        return { success: "Submitted successfully" };
      }
      if (method === "POST" && b !== undefined && c === "reject") {
        refuseDraft(it);
        const rc = current(it, b);
        // Live (P7): a Reject hidden at the step is refused over REST too.
        if (!buttonShown(flow, rc.step, "reject")) throw err(400, "ButtonValidationError", "You cannot Reject this item as it is restricted at this step.", "KISSFLOW_ERROR_050312");
        // Live keeps { Note } as the reject note; any other key (a { Comment }) is accepted and dropped (Note: null).
        const note = (body as { Note?: unknown } | undefined)?.Note;
        it.status = "Rejected";
        it.notes = [...(it.notes ?? []), { Note: typeof note === "string" && note.trim() !== "" ? note : null, Type: "reject" }];
        return { Success: "Rejected successfully" };
      }
      if (method === "GET" && b !== undefined && c === "sendback" && d === "path") {
        const ctx = current(it, b);
        return { _id: ctx.aiid, Name: ctx.step, SendBackPath: sendBackPath(it) };
      }
      if (method === "POST" && b !== undefined && c === "sendback" && d === undefined) {
        current(it, b);
        const { Note, _id } = (body ?? {}) as { Note?: unknown; _id?: unknown };
        const back = sendBackPath(it).find((s) => s._id === _id);
        // Live (25 Sep, PRM-2026-0175): a body without a send-back path instance ({ Comment, Step }) answers 500.
        if (back === undefined) throw err(500, "processError", "An unexpected error has occurred. Please contact our support team.", "process");
        retire(it);
        it.notes = [...(it.notes ?? []), { Note: typeof Note === "string" && Note.trim() !== "" ? Note : null, Type: "sendback" }];
        it.phase = phaseOf(flow, back.Name);
        it.status = "InProgress";
        it.contexts = ctxs(flow, it.phase, it.fields);
        return { Success: "Sent back successfully" };
      }
    }
    if (family === "case" && flowId !== undefined) {
      const flow = flowOf(flowId);
      if (method === "POST" && a === undefined) {
        const f = { ...((body ?? {}) as Record<string, unknown>) };
        delete f.Summary;
        for (const [k, v] of Object.entries(f)) checkValue(flow, k, v);
        const it = add({ _id: `PGD-${String((byFlow.get(flow) ?? []).length + 1).padStart(4, "0")}`, flow, fields: {}, statusName: blueprintOf(flow).statuses?.[0] ?? "", createdAt: now() });
        apply(it, f);
        return listRow(it);
      }
      const it = a === undefined ? undefined : items.get(a);
      if (it === undefined || it.flow !== flow) throw err(404, "DocumentNotFound", `No card ${a ?? ""}`);
      if (method === "GET" && b === undefined) return listRow(it);
      if (method === "POST" && b === undefined) {
        for (const [k, v] of Object.entries((body ?? {}) as Record<string, unknown>)) if (!k.startsWith("_")) checkValue(flow, k, v);
        apply(it, (body ?? {}) as Record<string, unknown>);
        return listRow(it);
      }
      if (method === "POST" && c === "move") {
        const to = (blueprintOf(flow).statuses ?? []).find((s) => STATUS_ID(s) === (body as { _status_id?: unknown } | undefined)?._status_id);
        if (b !== STATUS_ID(it.statusName ?? "")) throw err(400, "ItemUpdatedRecently", "This item was updated recently");
        if (to === undefined) throw err(400, "InvalidStatus", "No such status on this board");
        it.statusName = to;
        return listRow(it);
      }
    }
    if (family === "metadata") throw err(403, "PermissionDeniedError", "Metadata is not simulated", "KISSFLOW_ERROR_00010");
    throw err(404, "EndpointNotFound", `${method} ${path} is not a route`, "KISSFLOW_ERROR_00137");
  }

  async function api(method: HttpMethod, path: string, body?: unknown): Promise<unknown> {
    return traced(trace, `${method} ${path.split("?")[0]}`, async () => {
      const fail = opts.failWhen?.({ method, path, body });
      if (fail !== undefined && fail.after !== true) {
        calls.push({ method, path, body, ok: false });
        throw err(fail.status, "SimulatedFailure", fail.message);
      }
      let out: unknown;
      try {
        out = route(method, path, structuredClone(body));
      } catch (e) {
        calls.push({ method, path, body, ok: false });
        throw e;
      }
      calls.push({ method, path, body, ok: fail === undefined });
      if (fail !== undefined) throw err(fail.status, "SimulatedFailure", fail.message); // it committed, then the answer was lost
      return structuredClone(out);
    });
  }

  function idMap(): KfIdMap {
    const ids: KfIdMap = { byBusinessId: Object.fromEntries(Object.keys(FLOWS).map((k) => [k, new Map()])) as KfIdMap["byBusinessId"], byItemId: new Map(), activityInstance: new Map(), statusIds: new Map() };
    const taken = new Set<string>();
    for (const [flow, list] of byFlow)
      for (const it of list) {
        // People are keyed as the reader keys them: "ps-" + the first name (inverse.personIdFor).
        const name = flow === "person" ? String(it.fields.Person_Name ?? "") : "";
        const key = flow === "person" ? (name === "" ? null : personIdFor(name, taken)) : businessIdOf(flow, listRow(it));
        if (key !== null && flow === "person") taken.add(key);
        if (key === null) continue;
        if (!ids.byBusinessId[flow].has(key)) ids.byBusinessId[flow].set(key, it._id);
        ids.byItemId.set(it._id, { flow, id: key });
        const aiid = it.contexts?.find((x) => !x.done)?.aiid ?? it.contexts?.[0]?.aiid;
        if (aiid !== undefined) ids.activityInstance.set(it._id, aiid);
      }
    for (const s of blueprintOf("dispute").statuses ?? []) ids.statusIds.set(s, STATUS_ID(s));
    return ids;
  }

  const t = {
    kind: "fixture" as const,
    trace,
    calls,
    options: opts,
    api,
    async listAll(flow: FlowDef, list: { pageSize: number; onPage?: (n: number) => void }) {
      return traced(trace, `${flow.name} (simulated)`, async () => {
        const all = (byFlow.get(flow.key) ?? []).map(listRow);
        return pageAll(async (page) => all.slice((page - 1) * list.pageSize, page * list.pageSize), list);
      }, (r) => r.length);
    },
    status: (): TransportStatus => ({ kind: "fixture", label: "Simulated Kissflow (tests)", user: null, accountId: "AcFake", appId: "Promotion_Management_POC_A00", facts: { d22: opts.d22Applied === true ? "applied" : "pending" } }),
    idMap,
    snapshot: (): FakeSnapshot => ({ items: structuredClone([...items.values()]), seq }),
    restore(snap: FakeSnapshot) {
      items.clear();
      byFlow.clear();
      for (const it of structuredClone(snap.items)) add(it);
      seq = snap.seq;
    },
    item(flow: FlowKey, key: string) {
      const it = (byFlow.get(flow) ?? []).find((x) => businessIdOf(flow, listRow(x)) === key);
      return it === undefined ? undefined : listRow(it);
    },
    rows: (flow: FlowKey) => (byFlow.get(flow) ?? []).map(listRow),

    /** Seeds every flow from a World (the design-date frame unless an offset is given), as the seeding run would leave it. */
    seedWorld(world: World, offsetMs = 0) {
      const rows = forwardWorld(world, offsetMs);
      const view = designView(world, offsetMs);
      const idOf = new Map<string, string>();
      const made: Array<{ row: (typeof rows)[number]; it: Item }> = [];
      for (const row of rows) {
        const fam = FLOWS[row.flow].family;
        const _id = fam === "case" ? `PGD-${String(made.filter((m) => m.row.flow === row.flow).length + 1).padStart(4, "0")}` : newId("Pk");
        const it = add({ _id, flow: row.flow, fields: {}, createdAt: now() });
        if (!idOf.has(`${row.flow}|${row.key}`)) idOf.set(`${row.flow}|${row.key}`, _id);
        made.push({ row, it });
      }
      const resolve = (v: KfValue): unknown => {
        // The one-account seed: every cast member's slot holds the API user (D30), unless the person names a Kissflow user.
        if (isKfUsers(v)) {
          const ids = [...new Set(v.$users.map((pid) => world.people.find((x) => x.id === pid)?.kissflowUserId ?? FAKE_API_USER._id))];
          return v.single ? { _id: ids[0] } : ids.map((_id) => ({ _id }));
        }
        if (typeof v === "object" && v !== null && "$ref" in v) {
          const id = idOf.get(`${v.$ref.flow}|${v.$ref.key}`);
          return id === undefined ? undefined : { _id: id };
        }
        if (typeof v === "object" && v !== null && "$kfId" in v) return idOf.get(`${v.$kfId.flow}|${v.$kfId.key}`);
        return v;
      };
      for (const { row, it } of made) {
        for (const [k, v] of Object.entries(row.fields)) {
          const r = resolve(v);
          if (r !== undefined) it.fields[k] = stored(r);
        }
        if (FLOWS[row.flow].family === "case") it.statusName = disputeStatusName(world.disputes.find((d) => d.id === row.source.id) ?? { status: "raised" });
        if (FLOWS[row.flow].family === "process" && PROCESS_COLLECTION[row.flow] === row.source.collection) {
          const rec = (world[row.source.collection] as Array<{ id: string }>).find((r) => r.id === row.source.id);
          const target = seedTarget(row.flow, rec, view);
          const ph = phases(row.flow);
          const k = Math.max(0, phaseOf(row.flow, target.step));
          it.phase = k;
          // Inside the finance rework the item stands on the arm steps its stage codes name (T3.3).
          it.contexts = k === ph.length - 1 ? [] : target.steps !== undefined ? target.steps.map((step) => ({ step, aiid: newId("Ai"), done: false })) : phaseOf(row.flow, target.step) >= 0 && parallelArms(row.flow, k) !== null ? [{ step: target.step, aiid: newId("Ai"), done: false }] : ctxs(row.flow, k);
          walked(it, k);
          // A trade activity sent back to Request after a submit stands there InProgress (only a never-submitted item is a draft).
          const submitted = (rec as { submittedAt?: unknown } | undefined)?.submittedAt != null;
          it.status = target.withdrawn ? "Withdrawn" : target.reject ? "Rejected" : k === ph.length - 1 ? "Completed" : k === 0 && !submitted ? "Draft" : "InProgress";
        }
      }
    },
    /** Seeds from raw rows (for example the seeding payload replay, scripts/kf-replay.ts): process rows carry _status and _current_step. */
    seedRows(rowsByFlowId: Record<string, KfRow[]>) {
      for (const [flowId, rows] of Object.entries(rowsByFlowId)) {
        const flow = flowOf(flowId);
        for (const r of rows) {
          const it = add({ _id: r._id, flow, fields: Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith("_"))), createdAt: now() });
          if (FLOWS[flow].family === "case") it.statusName = String(r._status_name ?? blueprintOf(flow).statuses?.[0] ?? "");
          if (FLOWS[flow].family === "process") {
            const st = String(r._status ?? "Draft");
            const k = Math.max(0, phases(flow).findIndex((p) => p.some((s) => s.name === r._current_step)));
            it.status = /complete/i.test(st) ? "Completed" : /reject/i.test(st) ? "Rejected" : /withdraw/i.test(st) ? "Withdrawn" : /draft/i.test(st) ? "Draft" : "InProgress";
            it.phase = it.status === "Completed" ? phases(flow).length - 1 : k;
            it.contexts = it.status === "Completed" ? [] : ctxs(flow, k);
            walked(it, it.phase);
          }
        }
      }
    }
  };
  return t;
}

/** Where seeding leaves a process item (mapping.mjs TARGETS; open claims split by whether any amount is undecided). */
function seedTarget(flow: FlowKey, r: any, view: ReturnType<typeof designView>): { step: string; steps?: string[]; reject: boolean; withdrawn?: boolean } { // eslint-disable-line @typescript-eslint/no-explicit-any
  const coll = PROCESS_COLLECTION[flow];
  if (coll === undefined || r === undefined) return { step: "", reject: false };
  // A trade activity stands on the step its stage code names; a cancelled one where it ended (rejected at the cancelled
  // step when the cancellation branch ran, withdrawn before approval otherwise, a never-submitted draft left in Request).
  if (flow === "promotion" && r.tradeActivity !== undefined) {
    const code = r.tradeActivity.stageCode as string;
    if (code === "ACT.CANCELLED") {
      if (r.submittedAt === null) return { step: "Request", reject: false };
      if (r.tradeActivity.cancellation.activityCancelled === true && r.status === "rejected") return { step: "Cancelled", reject: true };
      return { step: "Funds review", reject: false, withdrawn: true };
    }
    const t = processTarget(coll, r, view);
    return { step: t?.step ?? "", ...(t?.steps !== undefined ? { steps: t.steps } : {}), reject: false };
  }
  if (flow === "promotion" && r.status === "rejected") return { step: r.approvals.at(-1)?.step === "authority" ? "Authority Approval" : "Funds Approval", reject: true };
  if (flow === "promotion" && r.status === "withdrawn") return { step: "Proposal", reject: true };
  if (flow === "envelopeRequest" && r.status === "rejected") return { step: "Principal Approval", reject: true };
  if (flow === "claimPack" && r.status === "withdrawn") return { step: "Prepare", reject: true };
  // A deduction stands on the PG Deduction step its stage code names (a claim from before the rebase at Matching, D53).
  const t = processTarget(coll, r, view);
  return { step: t?.step ?? "", reject: false };
}
