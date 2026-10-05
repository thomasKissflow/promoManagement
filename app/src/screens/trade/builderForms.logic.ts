// What the builder's forms send to promotions.updateDraft. Lines are replaced wholesale (the services rebuild ids from
// L1 and recompute spend), so every save sends every line, in its numbered order, built from the LineInput fields only.
// Form dates become stored dates only through dubaiDayStart (global constraints).
import type { Id } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { dubaiDayStart } from "@/lib/time";
import type { DraftPatch, LineInput } from "@/services/contracts";
import type { BuilderView, LineRow } from "./builder.logic";

/** Unsaved text in a line's inputs; a key that is absent keeps the saved value. */
export interface LineEdit {
  qty?: string;
  rate?: string;
  target?: string;
}
export type LineEdits = Record<Id, LineEdit>;

export interface LineEditResult {
  inputs: LineInput[];
  /** Per line, what is wrong with its inputs (nothing is saved while any line has an error). */
  errors: Record<Id, string>;
  changed: Id[];
  total: number;
  /** New total − saved total. */
  delta: number;
}

const toInput = (r: LineRow): LineInput => ({ mechanicId: r.mechanicId, skuId: r.skuId, storeId: r.storeId, plannedQty: r.plannedQty, unitRate: r.unitRate, targetQty: r.targetQty, note: r.note });

/** A number typed into an input ("4,500" allowed); null when it is not one. */
export function parseAmount(text: string): number | null {
  const t = text.replace(/,/g, "").trim();
  if (t === "" || !/^\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

export function applyLineEdits(rows: readonly LineRow[], edits: LineEdits): LineEditResult {
  const errors: Record<Id, string> = {};
  const changed: Id[] = [];
  const inputs = rows.map((r) => {
    const e = edits[r.id] ?? {};
    const qty = e.qty === undefined ? r.plannedQty : parseAmount(e.qty);
    const rate = e.rate === undefined || r.rateLocked ? r.unitRate : parseAmount(e.rate);
    let target = r.targetQty;
    if (e.target !== undefined && r.targeted) {
      const t = e.target.trim() === "" ? null : parseAmount(e.target);
      if (e.target.trim() !== "" && (t === null || !Number.isInteger(t))) errors[r.id] = "The target is a whole number of cases.";
      else target = t;
    }
    if (qty === null) errors[r.id] = "Enter a quantity of zero or more.";
    else if (rate === null) errors[r.id] = "Enter a rate of zero or more.";
    const next = { ...toInput(r), plannedQty: qty ?? r.plannedQty, unitRate: rate ?? r.unitRate, targetQty: target };
    if (next.plannedQty !== r.plannedQty || next.unitRate !== r.unitRate || next.targetQty !== r.targetQty) changed.push(r.id);
    return next;
  });
  const total = Math.round(inputs.reduce((a, l) => a + l.plannedQty * l.unitRate, 0) * 100) / 100;
  const saved = rows.reduce((a, r) => a + r.plannedSpend, 0);
  return { inputs, errors, changed, total, delta: Math.round((total - saved) * 100) / 100 };
}

/** "2 lines changed · AED 628,000 (+AED 18,000)". */
export function editSummary(r: Pick<LineEditResult, "changed" | "total" | "delta">): string {
  const n = r.changed.length;
  return `${n} ${n === 1 ? "line" : "lines"} changed · ${formatAed(r.total)}${r.delta === 0 ? "" : ` (${formatAed(r.delta, { sign: true })})`}`;
}

/** A Dubai calendar date typed into a date input, "YYYY-MM-DD", or null. */
function dayOrNull(d: string): string | null {
  try {
    return dubaiDayStart(d);
  } catch {
    return null;
  }
}

export interface ProposalForm {
  objective: string;
  successMetric: string;
  partnerCommitment: string;
  start: string;
  end: string;
  /** Record the three-party agreement on agreedOn. */
  agree: boolean;
  agreedOn: string;
}

/** The form as the saved promotion fills it; the agreement date defaults to today. */
export function proposalForm(v: BuilderView, today: string): ProposalForm {
  const p = v.promotion;
  return { objective: p.objective, successMetric: p.successMetric, partnerCommitment: p.partnerCommitment ?? "", start: p.start.slice(0, 10), end: p.end.slice(0, 10), agree: false, agreedOn: today };
}

/** Only what changed; null with nothing to save. `today` is the Dubai date "YYYY-MM-DD". */
export function proposalPatch(v: BuilderView, f: ProposalForm, today: string): { patch: DraftPatch | null; error: string | null } {
  const p = v.promotion;
  if (f.objective.trim() === "") return { patch: null, error: "Add the objective." };
  if (f.successMetric.trim() === "") return { patch: null, error: "Add the success metric." };
  const start = dayOrNull(f.start);
  const end = dayOrNull(f.end);
  if (start === null || end === null) return { patch: null, error: "Enter the window as two dates." };
  if (end < start) return { patch: null, error: "The window ends before it starts." };
  const patch: DraftPatch = {};
  if (f.objective.trim() !== p.objective) patch.objective = f.objective.trim();
  if (f.successMetric.trim() !== p.successMetric) patch.successMetric = f.successMetric.trim();
  const commitment = f.partnerCommitment.trim() === "" ? null : f.partnerCommitment.trim();
  if (commitment !== p.partnerCommitment) patch.partnerCommitment = commitment;
  if (start !== p.start) patch.start = start;
  if (end !== p.end) patch.end = end;
  if (f.agree && p.proposalAgreedAt === null) {
    const on = dayOrNull(f.agreedOn);
    if (on === null) return { patch: null, error: "Enter the day the three parties agreed." };
    if (f.agreedOn > today) return { patch: null, error: "The agreement date cannot be in the future." };
    patch.agreeProposal = true;
    patch.agreedAt = on;
  }
  return { patch: Object.keys(patch).length === 0 ? null : patch, error: null };
}

export interface FixForm {
  /** Target text per store without one. */
  targets: Record<Id, string>;
  agreedOn: string;
  commitment: string;
}

export function fixForm(v: BuilderView, today: string): FixForm {
  return { targets: Object.fromEntries(v.review.targets.map((t) => [t.storeId, ""])), agreedOn: today, commitment: v.promotion.partnerCommitment ?? "" };
}

/**
 * The bounce fixes as one updateDraft (writes to one record are sequential, and one write is one read-back): the targets
 * on the stores' display lines, the agreement on its day, and the retailer's commitment when typed.
 */
export function fixPatch(v: BuilderView, f: FixForm, today: string): { patch: DraftPatch | null; errors: string[] } {
  const errors: string[] = [];
  const patch: DraftPatch = {};
  const edits: LineEdits = {};
  for (const t of v.review.targets) {
    const text = (f.targets[t.storeId] ?? "").trim();
    if (text === "") continue;
    const qty = parseAmount(text);
    if (qty === null || !Number.isInteger(qty) || qty <= 0) {
      errors.push(`The target for ${t.storeName} is a whole number of cases above zero.`);
      continue;
    }
    for (const id of t.lineIds) edits[id] = { target: String(qty) };
  }
  // Saving the lines rebuilds each line's activity fields: its brand comes from its SKU, else the plan's brand, so a line
  // tagged with another principal's brand is re-tagged by the same save.
  if (Object.keys(edits).length > 0 || (v.review.activity?.retag.length ?? 0) > 0) patch.lines = applyLineEdits(v.lines.rows, edits).inputs;
  if (v.review.agreementMissing) {
    const on = dayOrNull(f.agreedOn);
    if (f.agreedOn.trim() === "") {
      // Left empty: the agreement stays unrecorded.
    } else if (on === null) errors.push("Enter the day the three parties agreed.");
    else if (f.agreedOn > today) errors.push("The agreement date cannot be in the future.");
    else {
      patch.agreeProposal = true;
      patch.agreedAt = on;
    }
  }
  const commitment = f.commitment.trim();
  if (commitment !== "" && commitment !== (v.promotion.partnerCommitment ?? "")) patch.partnerCommitment = commitment;
  return { patch: errors.length > 0 || Object.keys(patch).length === 0 ? null : patch, errors };
}
