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

export function phaseOf(flow: FlowKey, step: string): number {
  return phases(flow).findIndex((ph) => ph.some((s) => s.name === step));
}

export function stepDef(flow: FlowKey, step: string): StepDef | undefined {
  return phases(flow).flat().find((s) => s.name === step);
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

/** Whether a conditional step runs, on the item's current values (a step with no condition always runs). */
export function stepRuns(s: StepDef, values: Record<string, unknown>): boolean {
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
