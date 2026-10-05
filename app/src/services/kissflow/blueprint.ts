// The Kissflow blueprint facts the write side needs (blueprint.json, generated from the IR by scripts/kf-blueprint.mjs):
// each field's type and section (and the list a Select or Multiselect takes), each process step's permissions, the
// board's statuses and the list items. Pure lookups.
import raw from "./blueprint.json";
import { FLOWS, type FlowKey } from "./flows";

export type Perm = "Editable" | "ReadOnly" | "Hidden" | "Mandatory";
export interface StepDef {
  name: string;
  actor?: string;
  /** Section name → permission at this step. */
  perms: Record<string, Perm>;
  /** Field id → permission, overriding its section (the step-Mandatory routing helpers, D22). */
  fieldPerms?: Record<string, Perm>;
  /** The step runs only when this holds on the item: [field, operator, number] ("Authority_Required = 1"). */
  when?: [string, string, number];
  /** The trade-activity graph (rebase T2.1): the stage code this step stands for. */
  code?: string;
  /** The raw Kissflow condition (AND / OR / NOT / ISBLANK / HAS, `=` on Selects), evaluated by `evalCondition`. */
  cond?: string;
  /** Field assignees (Level_1_Approver, `_created_by`, Initiator, …). */
  assignees?: string[];
  /** The only steps a send-back may target ([] = the Send back button is hidden); absent = Kissflow's default (any passed step). */
  sendBack?: string[];
  /** Per-step buttons where the graph sets them: Reject shown, Withdraw shown. Absent = Kissflow's defaults (both shown). */
  buttons?: { reject: boolean; withdraw: boolean };
}
/** A GotoTask loop: after `after` completes (a step, or a parallel block by name), the item goes to `target` when `cond` holds. */
export interface GotoDef {
  name: string;
  after: string;
  target: string;
  cond: string;
}
interface ParallelDef {
  name: string;
  parallel: StepDef[][];
}
interface FlowBlueprint {
  family: "form" | "process" | "case";
  /** Field id → [IR type, section, list name for a Select or Multiselect]. */
  fields: Record<string, [string, string | null] | [string, string | null, string]>;
  steps?: Array<StepDef | ParallelDef>;
  gotos?: GotoDef[];
  statuses?: string[];
}

const FLOWS_BP = (raw as unknown as { flows: Record<string, FlowBlueprint> }).flows;
const LISTS = (raw as unknown as { lists?: Record<string, string[]> }).lists ?? {};

export function blueprintOf(flow: FlowKey): FlowBlueprint {
  const b = FLOWS_BP[FLOWS[flow].name];
  if (b === undefined) throw new Error(`${FLOWS[flow].name} is not in the blueprint`);
  return b;
}

export const fieldType = (flow: FlowKey, field: string): string | undefined => blueprintOf(flow).fields[field]?.[0];
export const fieldSection = (flow: FlowKey, field: string): string | null => blueprintOf(flow).fields[field]?.[1] ?? null;
export const hasField = (flow: FlowKey, field: string): boolean => blueprintOf(flow).fields[field] !== undefined;
/** The items of the list a Select or Multiselect field takes, or null (not a list field, or a list the IR does not carry). */
export function listItems(flow: FlowKey, field: string): readonly string[] | null {
  const name = blueprintOf(flow).fields[field]?.[2];
  return name === undefined ? null : (LISTS[name] ?? null);
}
export const listName = (flow: FlowKey, field: string): string | null => blueprintOf(flow).fields[field]?.[2] ?? null;

/** Kissflow computes these itself: they are never written. */
export const NEVER_WRITTEN = new Set(["SequenceNumber", "Attachment", "Image"]);

/**
 * A process as phases: each phase is the steps active together (one step, or the arms of a parallel block). The last
 * phase is the terminal "Closed" step, which has no assignee and no permissions.
 */
export function phases(flow: FlowKey): StepDef[][] {
  return (blueprintOf(flow).steps ?? []).map((s) => ("parallel" in s ? s.parallel.map((arm) => arm[0] as StepDef) : [s]));
}

/**
 * Every step of each phase, the later steps of a parallel arm included (the trade-activity graph's re-approval arm runs
 * Finance return, then Re-approval 1–4). `phases` keeps one step per arm: the walk submits arms as Kissflow opens them.
 */
function allSteps(flow: FlowKey): StepDef[][] {
  return (blueprintOf(flow).steps ?? []).map((s) => ("parallel" in s ? s.parallel.flat() : [s]));
}

/** The arms of a parallel phase (each arm's steps in order), or null when the phase is a single step. */
export function parallelArms(flow: FlowKey, phase: number): StepDef[][] | null {
  const raw = blueprintOf(flow).steps?.[phase];
  return raw !== undefined && "parallel" in raw ? raw.parallel : null;
}

/** The phase a step stands in (a step inside a parallel arm: the block's phase); "Closed" (a completed item) is the terminal phase. */
export function phaseOf(flow: FlowKey, step: string): number {
  const ph = allSteps(flow);
  const k = ph.findIndex((p) => p.some((s) => s.name === step));
  return k < 0 && step === "Closed" && ph.length > 0 ? ph.length - 1 : k;
}

/** The step a stage code stands on (trade-activity graph), or undefined. */
export function stepByCode(flow: FlowKey, code: string): StepDef | undefined {
  return allSteps(flow).flat().find((s) => s.code === code);
}

/** The phase a GotoTask placed after this phase jumps to, when its condition holds on the item's values; null otherwise. */
export function gotoFrom(flow: FlowKey, phase: number, values: Record<string, unknown>): number | null {
  const bp = blueprintOf(flow);
  const raw = bp.steps?.[phase];
  if (raw === undefined) return null;
  const names = new Set([raw.name, ...phases(flow)[phase].map((s) => s.name)]);
  for (const g of bp.gotos ?? []) if (names.has(g.after) && evalCondition(g.cond, values)) return phaseOf(flow, g.target);
  return null;
}

/** Every GotoTask of a flow. */
export const gotosOf = (flow: FlowKey): GotoDef[] => blueprintOf(flow).gotos ?? [];

/** Whether a button is shown at a step (Kissflow's default: shown). */
export function buttonShown(flow: FlowKey, step: string, button: "reject" | "withdraw"): boolean {
  return stepDef(flow, step)?.buttons?.[button] ?? true;
}

export function stepDef(flow: FlowKey, step: string): StepDef | undefined {
  return allSteps(flow).flat().find((s) => s.name === step);
}

/** The permission a field has at a step: the field override, else its section's; a step with no entry is read-only. */
export function permAt(flow: FlowKey, step: string, field: string): Perm {
  const s = stepDef(flow, step);
  if (s === undefined) return "ReadOnly";
  const own = s.fieldPerms?.[field];
  if (own !== undefined) return own;
  const section = fieldSection(flow, field);
  return (section !== null ? s.perms[section] : undefined) ?? "ReadOnly";
}

export const writableAt = (flow: FlowKey, step: string, field: string): boolean => {
  const p = permAt(flow, step, field);
  return p === "Editable" || p === "Mandatory";
};

// ── conditions ──────────────────────────────────────────────────────────────────────────────────────────────────
// The Kissflow formula subset the trade-activity graph uses (TRADE-ACTIVITY.md "Shapes"): AND(a, b), OR(a, b), NOT(a),
// ISBLANK(field), HAS(multiselect, "item"), and `field = "text"` / `field = 1` (also <>, >, <, >=, <=). Field values
// are read as Kissflow returns them: Selects as strings, Multiselects as string arrays, users as { _id } objects or
// arrays of them. A blank value equals nothing, so NOT(Activity_Cancelled = "Yes") holds while the flag is blank.
type Tok = { t: "id" | "str" | "num" | "op" | "(" | ")" | ","; v: string };
function tokens(src: string): Tok[] {
  const out: Tok[] = [];
  for (let i = 0; i < src.length; ) {
    const c = src[i] as string;
    if (/\s/.test(c)) i++;
    else if (c === "(" || c === ")" || c === ",") (out.push({ t: c, v: c }), i++);
    else if (c === '"') {
      const j = src.indexOf('"', i + 1);
      if (j < 0) throw new Error(`Unterminated text in condition: ${src}`);
      out.push({ t: "str", v: src.slice(i + 1, j) });
      i = j + 1;
    } else if (/[<>=!]/.test(c)) {
      const two = src.slice(i, i + 2);
      const op = ["<=", ">=", "<>", "!="].includes(two) ? two : c;
      out.push({ t: "op", v: op });
      i += op.length;
    } else {
      const m = /^-?\d+(?:\.\d+)?/.exec(src.slice(i)) ?? /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      if (m === null) throw new Error(`Cannot read the condition at "${src.slice(i)}"`);
      out.push({ t: /^-?\d/.test(m[0]) ? "num" : "id", v: m[0] });
      i += m[0].length;
    }
  }
  return out;
}
type Expr = { k: "call"; f: string; args: Expr[] } | { k: "cmp"; op: string; l: Expr; r: Expr } | { k: "field"; name: string } | { k: "lit"; v: string | number };
function parse(src: string): Expr {
  const ts = tokens(src);
  let i = 0;
  const peek = () => ts[i];
  const eat = (t?: Tok["t"]) => {
    const x = ts[i++];
    if (x === undefined || (t !== undefined && x.t !== t)) throw new Error(`Unexpected ${x?.v ?? "end"} in condition: ${src}`);
    return x;
  };
  const atom = (): Expr => {
    const x = eat();
    if (x.t === "str") return { k: "lit", v: x.v };
    if (x.t === "num") return { k: "lit", v: Number(x.v) };
    if (x.t === "(") {
      const e = expr();
      eat(")");
      return e;
    }
    if (x.t === "id" && peek()?.t === "(") {
      eat("(");
      const args: Expr[] = [];
      if (peek()?.t !== ")") for (args.push(expr()); peek()?.t === ","; ) (eat(","), args.push(expr()));
      eat(")");
      return { k: "call", f: x.v.toUpperCase(), args };
    }
    if (x.t === "id") return { k: "field", name: x.v };
    throw new Error(`Unexpected ${x.v} in condition: ${src}`);
  };
  const expr = (): Expr => {
    const l = atom();
    if (peek()?.t === "op") {
      const op = eat("op").v;
      return { k: "cmp", op, l, r: atom() };
    }
    return l;
  };
  const e = expr();
  if (i !== ts.length) throw new Error(`Trailing input in condition: ${src}`);
  return e;
}
const PARSED = new Map<string, Expr>();
const blank = (v: unknown): boolean => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
/** A field value as text for `=` (a Select's item, a reference's or user's id). */
const scalar = (v: unknown): string | number | null => {
  if (blank(v)) return null;
  if (typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "object" && v !== null && "_id" in v) return String((v as { _id: unknown })._id);
  return JSON.stringify(v);
};
function value(e: Expr, values: Record<string, unknown>): unknown {
  switch (e.k) {
    case "lit": return e.v;
    case "field": return values[e.name];
    case "cmp": {
      const l = scalar(value(e.l, values)), r = scalar(value(e.r, values));
      if (e.op === "=" || e.op === "<>" || e.op === "!=") {
        const eq = l !== null && r !== null && (typeof l === "number" || typeof r === "number" ? Number(l) === Number(r) : String(l) === String(r));
        return e.op === "=" ? eq : !eq;
      }
      if (l === null || r === null) return false;
      const a = Number(l), b = Number(r);
      return e.op === ">" ? a > b : e.op === "<" ? a < b : e.op === ">=" ? a >= b : a <= b;
    }
    case "call": {
      const arg = (n: number) => value(e.args[n] as Expr, values);
      switch (e.f) {
        case "AND": return e.args.every((_, n) => arg(n) === true);
        case "OR": return e.args.some((_, n) => arg(n) === true);
        case "NOT": return arg(0) !== true;
        case "ISBLANK": return blank(arg(0));
        case "HAS": {
          const xs = arg(0), item = scalar(arg(1));
          return Array.isArray(xs) && xs.some((x) => scalar(x) === item);
        }
        default: throw new Error(`The condition function ${e.f} is not supported`);
      }
    }
  }
}

/** Evaluates a Kissflow condition on an item's values. */
export function evalCondition(cond: string, values: Record<string, unknown>): boolean {
  let e = PARSED.get(cond);
  if (e === undefined) {
    e = parse(cond);
    PARSED.set(cond, e);
  }
  return value(e, values) === true;
}

/** Whether a conditional step runs, on the item's current values (a step with no condition always runs). */
export function stepRuns(s: StepDef, values: Record<string, unknown>): boolean {
  if (s.cond !== undefined) return evalCondition(s.cond, values);
  if (s.when === undefined) return true;
  const [field, op, n] = s.when;
  const v = Number(values[field] ?? 0);
  switch (op) {
    case "=": return v === n;
    case ">": return v > n;
    case "<": return v < n;
    case ">=": return v >= n;
    case "<=": return v <= n;
    default: return true;
  }
}

export const boardStatuses = (flow: FlowKey): string[] => blueprintOf(flow).statuses ?? [];
