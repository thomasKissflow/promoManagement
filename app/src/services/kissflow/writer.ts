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
// PG Trade Activity (rebase T2.3): the item walks to the native step its stage code names; a move back through a
// GotoTask (the principal's return, a revision) is a forward submit, not a send-back; a hidden Reject or Withdraw and a
// send-back outside the step's targets are refused before anything is sent (P7); approver fields go out as Kissflow
// users (the person's own user, else the session user, else the item's creator: D30).
//
// Retry is safe (accept-then-approve): ids are kept as soon as Kissflow gives them, so a retry updates instead of
// creating twice; a process item is always walked from the step Kissflow says it is at; a create whose answer was lost
// (5xx, no network) is looked up by its business key before anything else. Nothing is ever deleted: a row a plan edit
// drops is retitled "[RETIRED] …" and left out of the world by the reader.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { COLLECTION_KEYS, type CollectionKey, type World } from "@/domain/types";
import { ServiceError } from "../contracts";
import { buttonShown, fieldType, gotoFrom, listItems, listName, NEVER_WRITTEN, permAt, phaseOf, phases, stepDef, stepRuns, type StepDef } from "./blueprint";
import { FLOW_KEYS, FLOWS, type FlowKey } from "./flows";
import { designView, disputeStatusName, forwardRecord, isKfUsers, MERGED_INTO, PROCESS_COLLECTION, processTarget, type FwdRow, type KfUsers, type KfValue, type StepTarget, type View } from "./forward";
import { businessIdOf, isDeductionRow, type KfIdMap } from "./inverse";
import { KfCallError, kfError, rowsOf, type KfRow, type KfTransport } from "./transport";
import { bool, num, refId, text } from "./values";

export interface WriterDeps {
  transport: KfTransport;
  /** Business key ↔ item id; the writer adds every item it creates (and forgets a row it retires). */
  ids: KfIdMap;
  /** The demo clock's whole-day offset: the World is shifted by it, Kissflow is not. */
  offsetMs: number;
  /**
   * The signed-in Kissflow user (the SDK session), for User and MultiUser values whose person has no Kissflow_User_Id
   * (the one-account demo, D30). When unknown (the dev proxy's API key), the item's creator stands in.
   */
  sessionUserId?: string | null;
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
/** A process write's plan: from the phase Kissflow holds to the landing phase; `loop` = the walk goes through a GotoTask back to an earlier step. */
interface Plan {
  from: number;
  to: number;
  action: Action;
  loop?: { goto: number };
}

interface ProcState {
  itemId: string;
  status: "Draft" | "InProgress" | "Completed" | "Rejected";
  phase: number;
  contexts: Array<{ step: string; aiid: string }>;
  fields: Record<string, unknown>;
}

/**
 * Fields a later step owns that a write may leave. On PG Trade Activity (rebase T2.1) the legacy three-party agreement
 * lives in the optional principal pre-agreement step (written there when it runs), and the legacy authority decision
 * fields are read-only on every step of the new graph (the levels' stamps hold the decisions): legacy writes leave them.
 */
const SOFT: Partial<Record<FlowKey, Set<string>>> = {
  // Next_Cycle_Draft_Id mirrors a link held on the draft (Source_Promotion_Id) and its AI output: it waits for Review.
  // Phase 3 (T3.3, D64): finance, deduction-link, posting, ERP and acceptance history of an item already past the step
  // that writes it waits (blank live; the reader derives it from posting sets and deductions). The services themselves
  // write each at its own step, and refuse a write outside the step's rights before Kissflow would.
  promotion: new Set([
    "Agreed_Slots", "Principal_Agreed_On", "Retail_Partner_Agreed_On", "Authority_Decision_Note", "Authority_Approved_On", "Next_Cycle_Draft_Id",
    "Proof_Overdue", "Claim_Total_Gross", "Claim_Base", "Claim_Tax", "Claim_Source", "Deduction", "Statement_Reference", "Statement_Amount", "Deduction_Claim_Amount", "Deduction_Proof_Ref",
    "Deduction_Invoice_No", "Deduction_Contract_No", "Cofunding_Initial", "Finance_Comments", "Comments_For_Principal", "Principal_Origin", "Fund_Check", "Fund_Available_At_Check",
    "Recovery_Method", "Principal_Tax_Calculated", "Margin_Pct", "Posting_Set", "ERP_Status", "Reapproval_R3_Required", "Reapproval_R4_Required", "Principal_Acceptance_Required",
    "Principal_Acceptance", "Dispute_Reason", "Dispute_Route_To", "Requires_Extra_Approval", "Dispute_SLA_Days", "Dispute_Approver", "Dispute_Extra_Approver", "Dispute_Response", "Reviewed_On"
  ]),
  // A deduction decided before the rebase (D64) carries its statement, match and close facts; once past a section's step they wait.
  claim: new Set(["Matched_Amount", "Unmatched_Amount", "Classification", "Link_Status", "Linked_At", "Linked_By_Name", "Match_Note", "Close_Outcome", "Close_Note", "Closed_At", "Promotion"])
};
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
  return t === "Boolean" ? false : t === "Multiselect" || t === "MultiUser" ? [] : t === "Text" || t === "Textarea" || t === "Select" || t === "Email" ? "" : null;
}

/** The user ids a User or MultiUser value holds as Kissflow returns it ({ _id, Name } or a list of them). */
const userIds = (v: unknown): string[] => (Array.isArray(v) ? v : v === null || v === undefined || v === "" ? [] : [v]).map((x) => (typeof x === "string" ? x : refId(x))).filter((x): x is string => x !== null && x !== "");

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
      change.comment = actionComment(coll, rec, vA);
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
function actionComment(coll: CollectionKey, r: any, v: View): string {
  if (coll === "promotions" && r.tradeActivity !== undefined) {
    // A trade activity's move carries the reason its write logged (one activity entry per write, BR14).
    const last = v.all("activity").filter((a: any) => a.recordRef?.kind === "promotion" && a.recordRef.id === r.id).at(-1);
    return last?.note ?? r.tradeActivity.cancellation?.cancellationReason ?? last?.summary ?? "Withdrawn.";
  }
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

/** Resolves PG Person ids to Kissflow users (see WriterDeps.sessionUserId); null when nobody can stand in. */
type UserOf = (personId: string) => string | null;

function toKf(v: Want, ids: KfIdMap, userOf?: UserOf): unknown {
  if (isKfUsers(v)) {
    const out = resolveUsers(v, userOf);
    return v.single ? (out[0] === undefined ? null : { _id: out[0] }) : out.map((_id) => ({ _id }));
  }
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

function resolveUsers(v: KfUsers, userOf?: UserOf): string[] {
  const out = v.$users.map((p) => {
    const u = userOf?.(p) ?? null;
    if (u === null) throw new ServiceError("invalid_state", `No Kissflow user stands for ${p}: the person has no Kissflow user id and the session user is not known; nothing was sent.`);
    return u;
  });
  return [...new Set(out)];
}

/** Whether Kissflow already holds the wanted value (references by id, numbers to the fils, dates by day, instants by time). */
function holds(want: Want, actual: unknown, ids: KfIdMap, userOf?: UserOf): boolean {
  if (isKfUsers(want)) {
    let wanted: string[];
    try {
      wanted = resolveUsers(want, userOf);
    } catch {
      return false;
    }
    const got = [...new Set(userIds(actual))];
    return got.length === wanted.length && got.every((u) => wanted.includes(u));
  }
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
  // A step inside a parallel arm (the re-approval arm's Re-approval 1–4) stands in its block's phase.
  const known = contexts.map((c) => phaseOf(flow, c.step)).filter((k) => k >= 0);
  const phase = status === "Completed" ? ph.length - 1 : known.length === 0 ? 0 : Math.min(...known);
  return { itemId, status, phase, contexts, fields: d };
}

/** The phases a walk submits and the one it lands on (conditional steps it cannot predict are left to Kissflow). */
function landingPhase(flow: FlowKey, t: StepTarget): number {
  return phaseOf(flow, t.step);
}

/** The phases a plan passes, in order, the landing phase last (a loop: the current phase, then the goto target onwards). */
function pathPhases(plan: Plan): number[] {
  const out: number[] = [];
  if (plan.action !== "stop") return [plan.from];
  if (plan.loop !== undefined) {
    out.push(plan.from);
    for (let k = plan.loop.goto; k <= plan.to; k++) out.push(k);
    return out;
  }
  for (let k = plan.from; k <= plan.to; k++) out.push(k);
  return out;
}

/** Can this field be written somewhere on the path (Mandatory counts only on a phase that is submitted, not the landing one)? */
function writableOnPath(flow: FlowKey, field: string, path: number[]): boolean {
  const ph = phases(flow);
  return path.some((k, i) =>
    (ph[k] ?? []).some((s) => {
      const p = permAt(flow, s.name, field);
      return p === "Editable" || (p === "Mandatory" && i < path.length - 1);
    })
  );
}

/** The wanted values as plain field values (references and users as their keys), for evaluating a goto's condition before the walk. */
function plainValues(want: Record<string, Want>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(want).map(([k, v]) => [k, v !== null && typeof v === "object" && !Array.isArray(v) ? ("$users" in v ? v.$users : "$ref" in v ? v.$ref.key : v.$kfId.key) : v]));
}

/**
 * Parents before children by flow order, except where a row points at a row this same write creates later in that
 * order (an activity's Posting_Set at finance review → the posting set parked in the same write, T3.3): the created row
 * goes first. A cycle keeps the flow order (the reference then fails plainly, nothing half-sent).
 */
function orderByReferences(changes: RowChange[], ids: KfIdMap): RowChange[] {
  const keyOf = (ch: RowChange) => `${ch.flow}|${ch.key}`;
  const created = new Set(changes.filter((ch) => ch.kind === "create" && ids.byBusinessId[ch.flow].get(ch.key) === undefined).map(keyOf));
  const deps = (ch: RowChange): string[] =>
    Object.values(ch.want).flatMap((v) => (v !== null && typeof v === "object" && !Array.isArray(v) ? ("$ref" in v ? [`${v.$ref.flow}|${v.$ref.key}`] : "$kfId" in v ? [`${v.$kfId.flow}|${v.$kfId.key}`] : []) : [])).filter((k) => created.has(k) && k !== keyOf(ch));
  const out: RowChange[] = [];
  const placed = new Set<string>();
  const left = [...changes];
  while (left.length > 0) {
    const i = left.findIndex((ch) => deps(ch).every((d) => placed.has(d)));
    if (i < 0) return [...out, ...left];
    const [ch] = left.splice(i, 1) as [RowChange];
    out.push(ch);
    placed.add(keyOf(ch));
  }
  return out;
}

// ── the write ───────────────────────────────────────────────────────────────────────────────────────────────────────
export async function persistChange(deps: WriterDeps, before: World, after: World, touched: CollectionKey[]): Promise<PersistReport> {
  const { transport, ids } = deps;
  const report: PersistReport = { steps: [], waiting: [], calls: 0 };
  const call = async (method: "GET" | "POST" | "PUT", path: string, body?: unknown) => {
    report.calls++;
    return transport.api(method, path, body);
  };
  const changes = orderByReferences(diffRows(before, after, touched.filter((k) => (COLLECTION_KEYS as readonly string[]).includes(k)), deps.offsetMs), ids);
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
  const plans = new Map<RowChange, Plan>();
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
      // An item still on a step the blueprint does not have (a legacy PG Promotion item the T2.5 retire missed).
      const unknown = st.contexts.filter((c) => phaseOf(ch.flow, c.step) < 0).map((c) => c.step);
      if (unknown.length > 0 && st.status === "InProgress")
        throw new ServiceError("invalid_state", `Kissflow holds ${ch.label} at ${listOf(unknown)}, a step the current ${FLOWS[ch.flow].name} workflow does not have (an item from before the rebase); it must be retired, not moved. Nothing was sent.`);
    }
    const from = st?.phase ?? 0;
    const t = ch.target ?? { step: "", action: "stay" as const };
    const closed = st !== null && (st.status === "Completed" || st.status === "Rejected");
    let action: Action = t.action === "reject" || t.action === "withdraw" ? t.action : t.action === "stay" && st !== null ? "stay" : "stop";
    // A reject may name the step it happens at (Phase 4: a cancel walks the cancellation branch to Cancelled, then the final
    // actor rejects it there in the same session); the walk to it is planned like a stop.
    const walkThenReject = action === "reject" && t.step !== "" && st !== null && !(st.status === "Completed" || st.status === "Rejected") && landingPhase(ch.flow, t) > from;
    let to = action === "stop" || walkThenReject ? landingPhase(ch.flow, t) : from;
    if ((action === "stop" || walkThenReject) && to < 0) to = from;
    let loop: Plan["loop"];
    if (action === "stop" && to < from) {
      // Back to an earlier step: through a GotoTask after the current step when its condition will hold (the principal
      // return, a revision, the finance rework loop), otherwise a send-back.
      const values = { ...(st?.fields ?? {}), ...plainValues(ch.want) };
      // The GotoTask may sit after a later step that will be skipped (the dispute steps loop back after the extra approval).
      let g = gotoFrom(ch.flow, from, values);
      for (let k = from + 1; g === null && k < phases(ch.flow).length - 1 && (phases(ch.flow)[k] as StepDef[]).every((x) => !stepRuns(x, values)); k++) g = gotoFrom(ch.flow, k, values);
      if (g !== null && g <= to) loop = { goto: g };
      else action = "sendback";
    }
    const ends = action === "reject" || action === "withdraw";
    if (closed && (ends || to !== from)) {
      if (st?.status === "Rejected" && ends) action = "stay"; // already rejected or withdrawn: a retry has nothing left to do
      else throw new ServiceError("invalid_state", `${ch.label} is ${st?.status === "Completed" ? "closed" : "rejected"} in Kissflow, so it cannot move any more.${progress.tail()}`);
    }
    // Live (25 Sep, PRM-2026-0176): Kissflow refuses to reject a draft that was never submitted (400 050202). Its own
    // actions on such a draft are Save, Submit and Discard, and Discard deletes it, which this app never does.
    if (action === "reject" && st?.status === "Draft")
      throw new ServiceError("invalid_state", `Kissflow cannot reject ${ch.label}: it is a draft that was never submitted, and Kissflow ends such a draft only by discarding (deleting) it, which this app never does. Nothing was sent.`);
    // The buttons the graph hides are refused by Kissflow over REST too (P7: a Hidden Reject answers 400 050312).
    const here = walkThenReject ? t.step : (st?.contexts[0]?.step ?? null);
    if (here !== null && st?.status === "InProgress") {
      if (action === "reject" && !buttonShown(ch.flow, here, "reject"))
        throw new ServiceError("invalid_state", `Kissflow hides Reject at the ${here} step of ${ch.label} (business steps end Completed or Cancelled, never Rejected); nothing was sent.`);
      if (action === "withdraw" && !buttonShown(ch.flow, here, "withdraw"))
        throw new ServiceError("invalid_state", `Kissflow hides Withdraw at the ${here} step of ${ch.label} (after approval a cancellation goes through a change request); nothing was sent.`);
      if (action === "sendback") {
        const allowed = stepDef(ch.flow, here)?.sendBack;
        const toStep = ((phases(ch.flow)[to] as StepDef[])[0] as StepDef).name;
        if (allowed !== undefined && !allowed.includes(toStep))
          throw new ServiceError("invalid_state", `Kissflow does not let the ${here} step send ${ch.label} back to ${toStep}${allowed.length === 0 ? " (Send back is hidden there)" : ` (it may go back to ${listOf(allowed)})`}; nothing was sent.`);
      }
    }
    const plan: Plan = { from, to, action, ...(loop !== undefined ? { loop } : {}) };
    plans.set(ch, plan);
    const path = walkThenReject ? pathPhases({ ...plan, action: "stop" }) : pathPhases(plan);
    const blocked: string[] = [];
    for (const f of ch.changed) {
      if (NEVER_WRITTEN.has(fieldType(ch.flow, f) ?? "")) continue;
      if (closed ? false : writableOnPath(ch.flow, f, path)) continue;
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
  const written = new Map<RowChange, { itemId: string; sent: Record<string, Want>; userOf?: UserOf }>();
  const remember = (ch: RowChange, itemId: string, body: Record<string, Want>, uo?: UserOf) => {
    const w = written.get(ch) ?? { itemId, sent: {} };
    Object.assign(w.sent, body);
    if (uo !== undefined) w.userOf = uo;
    written.set(ch, w);
  };
  // People → Kissflow users: the person's own user, else the session user, else the item's creator (D30: in the
  // one-account demo the presenter, who created the item, holds every cast member's slot).
  const peopleById = new Map(after.people.map((x) => [x.id, x]));
  const userOfItem = (creator: string | null): UserOf => (pid) => peopleById.get(pid)?.kissflowUserId ?? deps.sessionUserId ?? creator;
  const creatorOf = (st: ProcState | null): string | null => (st === null ? null : (refId(st.fields._created_by) ?? text(st.fields._created_by)));
  const setId = (flow: FlowKey, key: string, itemId: string, aiid?: string) => {
    ids.byBusinessId[flow].set(key, itemId);
    ids.byItemId.set(itemId, { flow, id: key });
    if (aiid !== undefined) ids.activityInstance.set(itemId, aiid);
  };
  const body = (ch: RowChange, fields: Iterable<string>, uo?: UserOf) => {
    const out: Record<string, unknown> = {}, sent: Record<string, Want> = {};
    for (const f of fields) {
      const v = ch.want[f];
      if (v === undefined || NEVER_WRITTEN.has(fieldType(ch.flow, f) ?? "")) continue;
      out[f] = toKf(v, ids, uo);
      sent[f] = v;
    }
    return { out, sent };
  };

  async function findByKey(flow: FlowKey, key: string, created?: RowChange): Promise<KfRow | undefined> {
    const rows = await transport.listAll(FLOWS[flow], { pageSize: 200 });
    // After a create whose answer was lost, only the item that create may have made counts (live-04, D118): never an item
    // the writer already knew (the retired legacy claim beside a new deduction carries the same Claim_Reference), never
    // a row marked retired, and for a PG Claim only a row of the same kind (a deduction is created as a deduction).
    const mayBe = (r: KfRow) =>
      created === undefined ||
      (!ids.byItemId.has(r._id) && !(text(r[FLOWS[flow].businessKey]) ?? "").startsWith("[RETIRED") && (flow !== "claim" || isDeductionRow(r) === (created.after?.fields.Intake_Channel !== undefined || created.after?.fields.Statement_Reference !== undefined)));
    // The newest row with the key: an older one may be a left-out row with the same title (a kf:contract [TEST] card).
    const hit = rows.filter((r) => businessIdOf(flow, r) === key && mayBe(r)).sort((a, b) => String(b._created_at ?? "").localeCompare(String(a._created_at ?? "")))[0];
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
      const hit = await findByKey(ch.flow, ch.key, ch).catch(() => undefined);
      if (hit !== undefined) return hit._id;
      throw e;
    }
    const hit = await findByKey(ch.flow, ch.key, ch);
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
    const plan = plans.get(ch) as Plan;
    const ph = phases(ch.flow);
    let st = states.get(ch) ?? null;
    let stepName: string | null = st?.contexts[0]?.step ?? (ph[0] as StepDef[])[0]?.name ?? null;
    let sentNow: string[] = [];
    let uo = userOfItem(creatorOf(st));
    try {
      if (st === null) {
        const start = (ph[0] as StepDef[])[0] as StepDef;
        // Users wait for the first update: the creator (who stands in for the cast in the demo) is known once the item exists.
        const { out, sent } = body(ch, Object.keys(ch.want).filter((f) => ch.want[f] !== null && ch.want[f] !== "" && !isKfUsers(ch.want[f]) && permAt(ch.flow, start.name, f) === "Editable"), uo);
        sentNow = Object.keys(out);
        let aiid: string | undefined;
        const itemId = await createOnce(ch, async () => {
          const r = (await call("POST", `/process/2/{acc}/${P}`, out)) as { _id?: string; _activity_instance_id?: string };
          aiid = r._activity_instance_id;
          return r._id;
        });
        setId(ch.flow, ch.key, itemId, aiid ?? ids.activityInstance.get(itemId));
        st = await readProcess(ch.flow, itemId);
        uo = userOfItem(creatorOf(st));
        remember(ch, itemId, sent, uo);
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
          return !holds(ch.want[f] as Want, (st as ProcState).fields[f], ids, uo);
        });
        const { out, sent } = body(ch, fields, uo);
        sentNow = Object.keys(out);
        if (sentNow.length === 0) return;
        await call("POST", `/process/2/{acc}/${P}/${itemId}/${ctx.aiid}`, out);
        Object.assign((st as ProcState).fields, out);
        remember(ch, itemId, sent, uo);
        progress.note(`${ch.label}: ${sentNow.length} field(s) at ${ctx.step}`);
      };
      const open = () => (st as ProcState).contexts;
      // Inside a parallel block (the finance rework): submit the arms the write closed or moved on, one at a time, until the
      // open steps are the ones the target names (an arm's next step, e.g. Finance return → Re-approval 2, opens on submit).
      const desired = ch.target?.steps ?? (ch.target?.step ? [ch.target.step] : []);
      if (plan.action === "stop" && plan.to === st.phase && desired.length > 0 && open().some((c) => !desired.includes(c.step))) {
        for (let guard = 0; st.phase === plan.to && st.status === "InProgress" && open().some((c) => !desired.includes(c.step)) && guard < 8; guard++) {
          const ctx = open().find((c) => !desired.includes(c.step)) as { step: string; aiid: string };
          await fill(ctx, true);
          stepName = ctx.step;
          sentNow = [];
          await call("POST", `/process/2/{acc}/${P}/${itemId}/${ctx.aiid}/submit`, {});
          progress.note(`${ch.label} submitted at ${ctx.step}`);
          report.steps.push(`${ch.label}: ${ctx.step} submitted`);
          st = await readProcess(ch.flow, itemId);
        }
        if (st.status !== "Completed") for (const ctx of open()) await fill(ctx, false);
        return;
      }
      if (plan.action === "stay" || (plan.action === "stop" && plan.to === st.phase)) {
        for (const ctx of open()) await fill(ctx, false);
        return;
      }
      if (plan.action === "reject") {
        if (plan.to > st.phase) {
          // Walk forward to the step the reject happens at (each skipped step left to Kissflow), as a stop plan walks.
          for (let guard = 0; st.phase < plan.to && st.status === "InProgress" && guard < ph.length + 2; guard++) {
            const was = st.phase;
            for (const ctx of open()) {
              await fill(ctx, true);
              stepName = ctx.step;
              sentNow = [];
              await call("POST", `/process/2/{acc}/${P}/${itemId}/${ctx.aiid}/submit`, {});
              progress.note(`${ch.label} submitted at ${ctx.step}`);
            }
            st = await readProcess(ch.flow, itemId);
            const skipped = ph.slice(was + 1, st.phase).every((p) => p.every((s) => !stepRuns(s, st?.fields ?? {})));
            if (st.status !== "InProgress" || !(st.phase > was && st.phase <= plan.to) || !skipped)
              throw new ServiceError("invalid_state", `Kissflow moved ${ch.label} to ${st.contexts.map((c) => c.step).join(" and ") || st.status}, not towards ${((ph[plan.to] as StepDef[])[0] as StepDef).name}; it was not rejected.${progress.tail()}`);
          }
        }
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
      // Walk forward: fill and submit every open step until the item stands at the landing phase (or closes). A loop
      // plan first submits the current step, whose GotoTask takes the item back to an earlier step, then walks on.
      const fromStep = open().map((c) => c.step).join(" + ");
      let looping = plan.loop !== undefined;
      for (let guard = 0; (looping || st.phase < plan.to) && st.status !== "Completed" && guard < ph.length + 2; guard++) {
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
        const base = looping ? (plan.loop as { goto: number }).goto - 1 : was;
        const skipped = ph.slice(base + 1, st.phase).every((p) => p.every((s) => !stepRuns(s, st?.fields ?? {})));
        const moved = looping ? st.phase >= base + 1 && st.phase <= plan.to : st.phase > was && st.phase <= plan.to;
        if (!moved || !skipped)
          throw new ServiceError("invalid_state", `Kissflow moved ${ch.label} to ${st.contexts.map((c) => c.step).join(" and ") || "an unexpected step"}, not towards ${((ph[plan.to] as StepDef[])[0] as StepDef).name}; the screen was not updated.${progress.tail()}`);
        looping = false;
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
          const want = t.steps ?? [t.step];
          const ok = t.step === "Closed" ? st.status === "Completed" : want.every((x) => st.contexts.some((c) => c.step === x)) && (t.steps === undefined || st.contexts.every((c) => want.includes(c.step)));
          if (!ok) throw new ServiceError("invalid_state", `Kissflow shows ${ch.label} at ${st.contexts.map((c) => c.step).join(" and ") || st.status}, not at ${want.join(" and ")}; the screen was not updated.`);
        }
      } else if (fam === "case") {
        got = (await call("GET", `/case/2/{acc}/${FLOWS[ch.flow].id}/${itemId}`)) as Record<string, unknown>;
        if (ch.status !== undefined && text(got._status_name) !== ch.status) throw new ServiceError("invalid_state", `Kissflow shows ${ch.label} in ${text(got._status_name) ?? "no status"}, not ${ch.status}; the screen was not updated.`);
      } else got = (await call("GET", `/form/2/{acc}/${FLOWS[ch.flow].id}/${itemId}`)) as Record<string, unknown>;
    } catch (e) {
      throw e instanceof ServiceError ? e : explain(e, ch.label, null, [], null, progress);
    }
    const wrong = Object.entries(w?.sent ?? {}).filter(([f, v]) => !hidden.has(f) && !holds(v, got[f], ids, w?.userOf)).map(([f]) => f);
    if (wrong.length > 0)
      throw new ServiceError("invalid_state", `Kissflow saved ${ch.label} but read back different values for ${listOf(wrong.map(fieldLabel))}; the screen was not updated.${progress.tail()}`);
  }
  return report;
}
