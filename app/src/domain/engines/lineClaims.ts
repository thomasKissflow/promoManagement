// Per-line claims and the proof gate at ACT.EXEC / ACT.EXEC_LATE (rebase design v2 §2.3, §2.4, §4 evidence gate, D56).
// Each activity line carries its own claim: invoice no., contract no., gross claim, base and tax at the line's own rate,
// the proof reference and its status. The activity type's proof rule applies per line: photo coverage on display and
// visibility lines, sell-out on price-off, invoices on sell-in, and a document reference wherever the rule is document.
// The cap is per line (a line's gross claim ≤ its amount incl. tax) and lifted on lines paid on proven sell-out and on
// every line when the activity is sell-out. Line claims are cumulative over the rounds (D54). Pure.
import type { ActivityLineClaim, ActivityLineType, ClaimCalcRule, ClaimLine, Id, IsoDateTime, ProofRule, ProofStatus, PromotionLine } from "@/domain/types";
import { n, round, sum } from "./common";
import { splitGross } from "./tax";

/** The proof a single line needs. */
export type LineProofRule = "photo" | "sell_out" | "invoice" | "document";

const FROM_MECHANIC: Record<ClaimCalcRule["evidence"], LineProofRule> = { photo: "photo", sell_out: "sell_out", erp_invoice: "invoice", document: "document" };

/**
 * The line's proof rule: a quantity line takes its mechanic's proof (price-off is paid on sell-out, display on photos,
 * free goods and volume rebates on invoices); a lump-sum line has no quantity to prove, so it takes the type's rule,
 * with photo coverage only when the line names a store (otherwise a document reference).
 */
export function lineProofRule(typeProof: ProofRule, mechanicEvidence: ClaimCalcRule["evidence"], lineType: ActivityLineType, hasStore: boolean): LineProofRule {
  if (lineType === "quantity") return FROM_MECHANIC[mechanicEvidence];
  if (typeProof === "photo") return hasStore ? "photo" : "document";
  return typeProof;
}

/** A document reference is first-class: required on every document line and on every line of a document-proof type. */
export const proofRefRequired = (rule: LineProofRule, typeProof: ProofRule): boolean => rule === "document" || typeProof === "document";

export interface LineCap {
  /** Amount incl. tax, or null when the cap is lifted. */
  cap: number | null;
  lifted: boolean;
  why: string;
}

/** D56: the per-line cap, lifted on sell-out-paid lines (held to the mechanic's tolerance by claimCalc) and on sell-out activities. */
export function lineClaimCap(amountInclTax: number, mechanicEvidence: ClaimCalcRule["evidence"], isSellOut: boolean): LineCap {
  if (isSellOut) return { cap: null, lifted: true, why: "The activity is sell-out: the claim follows proven sell-out." };
  if (mechanicEvidence === "sell_out") return { cap: null, lifted: true, why: "Paid on proven sell-out: the claim is held to the mechanic's tolerance, not to the planned amount." };
  return { cap: round(amountInclTax, 2), lifted: false, why: `Capped at the line's amount incl. tax (AED ${n(amountInclTax)}).` };
}

/** A line claim from a gross amount at the line's rate: base = gross ÷ (1 + rate), tax = gross − base. */
export function lineClaimFrom(gross: number, ratePct: number, extra: Partial<Omit<ActivityLineClaim, "claimAmountGross" | "claimBase" | "claimTax">> = {}): ActivityLineClaim {
  const s = splitGross(gross, ratePct);
  return {
    customerInvoiceNo: null, contractNo: null, proofRef: null, proofStatus: null, proofAt: null, invoiceDate: null,
    ...extra,
    claimAmountGross: s.gross, claimBase: s.base, claimTax: s.tax
  };
}

/** Header claim totals: the sums of the rounded line claims (never a blended rate). */
export function claimTotals(claims: ReadonlyArray<Pick<ActivityLineClaim, "claimAmountGross" | "claimBase" | "claimTax">>): { gross: number; base: number; tax: number } {
  return {
    gross: round(sum(claims.map((c) => c.claimAmountGross ?? 0)), 2),
    base: round(sum(claims.map((c) => c.claimBase ?? 0)), 2),
    tax: round(sum(claims.map((c) => c.claimTax ?? 0)), 2)
  };
}

export interface LineAllocation {
  activityLineId: Id;
  gross: number;
}

/**
 * Spreads a deduction line over the activity lines it claims against. One activity line takes the whole amount; store
 * lines (a display claimed over 14 stores) share it equally over the stores still claimed, so a conceded store gets 0.
 * The amount is what is still claimed: claimed − conceded (recovered) − written off, unless the caller gives one.
 */
export function allocateClaimLine(
  line: Pick<ClaimLine, "claimedAmount" | "recoveredAmount" | "writtenOffAmount" | "promotionLineIds">,
  activityLines: ReadonlyArray<Pick<PromotionLine, "id" | "storeId">>,
  opts: { excludedStoreIds?: readonly Id[]; amount?: number } = {}
): LineAllocation[] {
  const lines = activityLines.filter((l) => line.promotionLineIds.includes(l.id));
  const amount = round(opts.amount ?? line.claimedAmount - line.recoveredAmount - line.writtenOffAmount, 2);
  if (lines.length === 0) return [];
  if (lines.length === 1) return [{ activityLineId: lines[0].id, gross: amount }];
  const excluded = new Set(opts.excludedStoreIds ?? []);
  const claimed = lines.filter((l) => l.storeId === null || !excluded.has(l.storeId));
  if (claimed.length === 0) return lines.map((l) => ({ activityLineId: l.id, gross: 0 }));
  const each = round(amount / claimed.length, 2);
  const out = lines.map((l) => ({ activityLineId: l.id, gross: claimed.includes(l) ? each : 0 }));
  // The fils left by the equal split go on the first claimed line, so the allocation adds up exactly.
  const diff = round(amount - sum(out.map((x) => x.gross)), 2);
  const first = out.find((x) => x.gross > 0);
  if (first !== undefined && diff !== 0) first.gross = round(first.gross + diff, 2);
  return out;
}

/** Cumulative gross per activity line over every allocation (all rounds, all linked deductions). */
export function cumulativeLineGross(allocations: readonly LineAllocation[]): Map<Id, number> {
  const out = new Map<Id, number>();
  for (const a of allocations) out.set(a.activityLineId, round((out.get(a.activityLineId) ?? 0) + a.gross, 2));
  return out;
}

// ── The proof gate at ACT.EXEC / ACT.EXEC_LATE ─────────────────────────────────────────────────────────────────────

export interface ProofGateLine {
  activityLineId: Id;
  lineType: ActivityLineType;
  mechanicEvidence: ClaimCalcRule["evidence"];
  storeId: Id | null;
  amountInclTax: number;
  claim: ActivityLineClaim;
  /** Photo lines: the store (or, for a storeless line, the activity) is verified. */
  photoVerified?: boolean;
  /** Sell-out lines: cases sold in the window. */
  soldQty?: number | null;
  /** Invoice lines: cases invoiced in the window. */
  invoicedQty?: number | null;
}

export interface ProofGateInput {
  typeProof: ProofRule;
  isSellOut: boolean;
  start: IsoDateTime;
  /** The submit date (passed in; engines read no clock). */
  today: IsoDateTime;
  lines: readonly ProofGateLine[];
}

export interface ProofGateLineResult {
  activityLineId: Id;
  rule: LineProofRule;
  claimed: boolean;
  hasProof: boolean;
  cap: LineCap;
  overCap: number;
  issues: string[];
}

export interface ProofGateResult {
  ok: boolean;
  lines: ProofGateLineResult[];
  /** Activity-level issues (no proof at all, no invoice no., before the start). */
  issues: string[];
  totals: { gross: number; base: number; tax: number };
}

const proofStatusCounts = (s: ProofStatus | null): boolean => s === "submitted" || s === "verified";

/** The gate the submit from execution must pass (design §2.4 ACT.EXEC): every claimed line proven per its rule and within its cap. */
export function proofGate(i: ProofGateInput): ProofGateResult {
  const lines = i.lines.map((l): ProofGateLineResult => {
    const gross = l.claim.claimAmountGross ?? 0;
    const claimed = gross > 0;
    const rule = lineProofRule(i.typeProof, l.mechanicEvidence, l.lineType, l.storeId !== null);
    const refOk = !proofRefRequired(rule, i.typeProof) || (l.claim.proofRef !== null && l.claim.proofRef !== "" && l.claim.proofStatus !== "rejected");
    const ruleOk = rule === "photo" ? l.photoVerified === true : rule === "sell_out" ? (l.soldQty ?? 0) > 0 : rule === "invoice" ? (l.invoicedQty ?? 0) > 0 : refOk;
    const hasProof = ruleOk && refOk;
    const cap = lineClaimCap(l.amountInclTax, l.mechanicEvidence, i.isSellOut);
    const overCap = cap.cap === null ? 0 : Math.max(0, round(gross - cap.cap, 2));
    const issues: string[] = [];
    if (claimed && !ruleOk) issues.push(rule === "photo" ? "No verified photo for this line." : rule === "sell_out" ? "No sell-out in the window for this line." : rule === "invoice" ? "No invoice in the window for this line." : "No proof reference on this line.");
    if (claimed && ruleOk && !refOk) issues.push("The proof reference is required on this line.");
    if (overCap > 0) issues.push(`AED ${n(gross)} claimed is above the line's amount incl. tax (AED ${n(cap.cap ?? 0)}) by AED ${n(overCap)}.`);
    return { activityLineId: l.activityLineId, rule, claimed, hasProof, cap, overCap, issues };
  });
  const issues: string[] = [];
  const claimedLines = i.lines.filter((l) => (l.claim.claimAmountGross ?? 0) > 0);
  if (Date.parse(i.today) < Date.parse(i.start)) issues.push("The activity has not started: a claim can be submitted from the start date.");
  if (claimedLines.length === 0) issues.push("No line is claimed.");
  if (!claimedLines.some((l) => (l.claim.proofRef ?? "") !== "" || proofStatusCounts(l.claim.proofStatus) || lines.find((r) => r.activityLineId === l.activityLineId)?.hasProof === true)) issues.push("At least one proof is needed.");
  if (!claimedLines.some((l) => (l.claim.customerInvoiceNo ?? "") !== "")) issues.push("At least one customer invoice no. is needed.");
  return {
    ok: issues.length === 0 && lines.every((l) => l.issues.length === 0),
    lines,
    issues,
    totals: claimTotals(i.lines.map((l) => l.claim))
  };
}
