// Deduction-to-activity-line matching (rebase design v2 §2.7 DED.MATCH, §4 Matching F8, D58, D63). The hard filters run
// in order, each failure a stated reason: account, stage, period, brand, invoice no. A line that passes them is scored by
// the unchanged confidence formula (engines/matching.ts: plan 0.3, evidence 0.3, ERP 0.2, amount 0.2). The highest
// confidence wins; a tie goes to the exception queue. Amount is scored, not filtered: an over-claim stays matched to its
// activity and is disputed there (the cap of D56 is an anomaly on the line). Lines are Matched, Duplicate (an earlier
// non-void line of the same account, or a line already claimed through execution, decision 28) or Unmatched; the
// deduction is Matched, Partially matched or Unmatched (D58). Pure.
import type {
  ActivityDeductionLink, ActivityLineClaim, ActivityStageCode, ClaimLine, DeductionClassification, Id, MatchStatus, PromotionLine, TradeActivity, World
} from "@/domain/types";
import { isRetiredActivity, isTradeActivity } from "./activity";
import { findDuplicateOf } from "./anomalies";
import { n, periodsOverlap, round, sum } from "./common";
import { allocateClaimLine, claimTotals, cumulativeLineGross, lineClaimFrom, type LineAllocation } from "./lineClaims";
import { matchClaimLine, type LineMatch, type MatchWorld } from "./matching";

export type DeductionMatchWorld = MatchWorld & Pick<World, "skus" | "brands" | "retailPartners">;

/** D63: a deduction may link while the activity is at these stages; after finance review it cannot. */
export const LINKABLE_STAGES: readonly ActivityStageCode[] = ["ACT.APPROVED", "ACT.HOLD", "ACT.EXEC", "ACT.EXEC_LATE", "ACT.FIN"];
/** Stages past finance review (a new deduction's lines read Unmatched there, D63). */
const PAST_FINANCE: readonly ActivityStageCode[] = [
  "ACT.POST_APPR", "ACT.ERP", "ACT.P_ACCEPT", "ACT.P_DISPUTE", "ACT.P_DISPUTE_INIT", "ACT.P_DISPUTE_L3", "ACT.P_DISPUTE_EXTRA", "ACT.REVIEW", "ACT.DONE"
];
/** The finance rework and its re-approval: approved and executed, but not linkable until it is back at finance review (D63 lists the linkable stages). */
const IN_FINANCE_REWORK: readonly ActivityStageCode[] = ["ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET", "ACT.R1", "ACT.R2", "ACT.R3", "ACT.R4"];

export interface MatchCandidate {
  activityId: Id;
  activityLineIds: Id[];
  /** The first hard filter it failed, or null when it passed them all. */
  rejected: string | null;
  confidence: number | null;
}

export interface DeductionLineMatch {
  claimLineId: Id;
  status: MatchStatus;
  activityId: Id | null;
  activityLineIds: Id[];
  confidence: number | null;
  /** The confidence breakdown on the winning candidate. */
  match: LineMatch | null;
  duplicateOfLineId: Id | null;
  /** Decision 28: the invoice no. is already on an execution claim of this activity line; the link is blocked. */
  alreadyClaimedExecution: { activityLineId: Id; invoiceNo: string } | null;
  /** Several activities score the same: the exception queue decides. */
  tie: boolean;
  candidates: MatchCandidate[];
  /** One sentence for Match_Reason. */
  reason: string;
}

export interface DeductionMatch {
  claimId: Id;
  lines: DeductionLineMatch[];
  matchedAmount: number;
  duplicateAmount: number;
  unmatchedAmount: number;
  classification: DeductionClassification;
  /** Activities the matched lines point at. */
  activityIds: Id[];
}

/** The line's brand: its SKU's brand, else the brand the deduction states on the line (match.brandId), else unknown. */
export function claimLineBrand(w: Pick<World, "skus">, line: Pick<ClaimLine, "skuId" | "match">): Id | null {
  if (line.skuId !== null) return w.skus.find((s) => s.id === line.skuId)?.brandId ?? null;
  return line.match?.brandId ?? null;
}

/** Activity lines a deduction line could claim against: same mechanic, then the same SKU, the named stores, or a storeless line. */
export function candidateActivityLines(activityLines: readonly PromotionLine[], line: Pick<ClaimLine, "mechanicId" | "skuId" | "storeIds">): PromotionLine[] {
  return activityLines.filter((l) => {
    if (l.mechanicId !== line.mechanicId) return false;
    if (line.skuId !== null) return l.skuId === line.skuId;
    if (line.storeIds.length > 0) return l.storeId !== null && line.storeIds.includes(l.storeId);
    return l.skuId === null && l.storeId === null;
  });
}

/** Account filter: the same account; or a chain-level activity and an account of that chain; or the same settlement account. */
export function accountMatches(w: Pick<World, "retailPartners">, partnerId: Id, settlementAccount: string | null, a: TradeActivity): boolean {
  if (a.partnerId === partnerId) return true;
  const ta = a.tradeActivity;
  const partner = w.retailPartners.find((r) => r.id === partnerId);
  if (ta.accountLevel === "chain" && ta.customerChain !== null && partner?.chainCode === ta.customerChain) return true;
  return settlementAccount !== null && ta.settlementAccount !== null && settlementAccount === ta.settlementAccount;
}

/** Whether a deduction may link to the activity now (D63), with the reason when not. */
export function linkRefusal(a: TradeActivity): string | null {
  const code = a.tradeActivity.stageCode;
  if (LINKABLE_STAGES.includes(code)) return null;
  if (PAST_FINANCE.includes(code)) return "activity past finance review";
  if (code === "ACT.CANCELLED" || code === "ACT.CXL_FIN" || code === "ACT.CXL_L3") return "activity cancelled";
  if (IN_FINANCE_REWORK.includes(code)) return "activity in finance rework";
  // Customer acceptance and readiness come after approval but before the activity runs: not yet in market.
  return code === "ACT.ACCEPT" || code === "ACT.READY" ? "activity not in market yet" : "activity not yet approved";
}

/**
 * Decision 28: the activity lines already claimed through execution (header Claim_Source Execution, a gross claim on
 * the line). Any of them blocks a deduction link, whatever the invoice numbers say.
 */
export function executionClaimedLines(a: TradeActivity, lines: readonly PromotionLine[]): PromotionLine[] {
  if (a.tradeActivity.deduction.claimSource !== "execution") return [];
  return lines.filter((l) => l.promotionId === a.id && (l.tradeLine?.claim.claimAmountGross ?? 0) > 0);
}

/** The execution claim (header claim source Execution) on one of the lines that already carries this invoice no. */
function executionClaimWithInvoice(a: TradeActivity, lines: readonly PromotionLine[], invoiceNo: string): Id | null {
  if (a.tradeActivity.deduction.claimSource !== "execution") return null;
  return lines.find((l) => l.tradeLine?.claim.customerInvoiceNo === invoiceNo && (l.tradeLine.claim.claimAmountGross ?? 0) > 0)?.id ?? null;
}

/** Scores one candidate with the unchanged confidence formula, as if the line claimed against these activity lines. */
function scoreCandidate(w: DeductionMatchWorld, line: ClaimLine, activityId: Id, lineIds: Id[]): LineMatch {
  const hypo: ClaimLine = { ...line, promotionId: activityId, promotionLineIds: lineIds };
  return matchClaimLine({ ...w, claimLines: w.claimLines.map((l) => (l.id === line.id ? hypo : l)) }, line.id);
}

/** Matches one deduction line against every live trade activity. */
export function matchDeductionLine(w: DeductionMatchWorld, claimLineId: Id): DeductionLineMatch {
  const line = w.claimLines.find((l) => l.id === claimLineId);
  if (line === undefined) throw new Error(`claim line ${claimLineId} not found`);
  const claim = w.claims.find((c) => c.id === line.claimId);
  if (claim === undefined) throw new Error(`claim ${line.claimId} not found`);
  const base = { claimLineId, duplicateOfLineId: null, alreadyClaimedExecution: null, tie: false };

  const dup = findDuplicateOf(w, line);
  if (dup !== null) {
    return { ...base, status: "duplicate", activityId: null, activityLineIds: [], confidence: null, match: null, duplicateOfLineId: dup.id, candidates: [], reason: `Duplicate of ${dup.id} (${dup.retailerRef}): the same invoice no., SKU, quantity ${n(dup.claimedQty)}, amount and period on ${dup.claimId}.` };
  }

  const brandId = claimLineBrand(w, line);
  const settlementAccount = claim.deduction?.settlementAccount ?? null;
  const candidates: MatchCandidate[] = [];
  for (const p of w.promotions) {
    if (!isTradeActivity(p) || isRetiredActivity(p)) continue;
    if (!accountMatches(w, claim.partnerId, settlementAccount, p)) continue; // another account: not a candidate at all
    const own = w.promotionLines.filter((l) => l.promotionId === p.id);
    const lines = candidateActivityLines(own, line);
    if (lines.length === 0) continue;
    const ids = lines.map((l) => l.id);
    const reject = (why: string) => candidates.push({ activityId: p.id, activityLineIds: ids, rejected: why, confidence: null });
    const refusal = linkRefusal(p);
    if (refusal !== null) { reject(refusal); continue; }
    if (!periodsOverlap(line.periodStart, line.periodEnd, p.start, p.end)) { reject("period outside the activity window"); continue; }
    const brand = w.brands.find((b) => b.id === brandId);
    if (brandId !== null && (lines.some((l) => (l.tradeLine?.brandId ?? null) !== brandId) || brand?.principalId !== p.principalId)) { reject("brand not on the activity line or not under its principal"); continue; }
    candidates.push({ activityId: p.id, activityLineIds: ids, rejected: null, confidence: scoreCandidate(w, line, p.id, ids).confidence });
  }

  const passed = candidates.filter((c) => c.rejected === null).sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0) || a.activityId.localeCompare(b.activityId));
  if (passed.length === 0) {
    const why = candidates.length === 0 ? "no activity of this account has a matching line" : candidates.map((c) => `${c.activityId}: ${c.rejected}`).join("; ");
    return { ...base, status: "unmatched", activityId: null, activityLineIds: [], confidence: null, match: null, candidates, reason: `Unmatched: ${why}.` };
  }
  if (passed.length > 1 && passed[0].confidence === passed[1].confidence) {
    return { ...base, status: "unmatched", activityId: null, activityLineIds: [], confidence: passed[0].confidence, match: null, tie: true, candidates, reason: `${passed.filter((c) => c.confidence === passed[0].confidence).map((c) => c.activityId).join(" and ")} match equally well: the exception queue decides.` };
  }
  const best = passed[0];
  const act = w.promotions.find((p) => p.id === best.activityId) as TradeActivity;
  const own = w.promotionLines.filter((l) => best.activityLineIds.includes(l.id));
  const execLine = executionClaimWithInvoice(act, own, line.retailerRef);
  if (execLine !== null) {
    return {
      ...base, status: "duplicate", activityId: act.id, activityLineIds: best.activityLineIds, confidence: best.confidence, match: null, alreadyClaimedExecution: { activityLineId: execLine, invoiceNo: line.retailerRef }, candidates,
      reason: `Already claimed through execution: invoice no. ${line.retailerRef} is on ${execLine}. Settle the existing claim or dispute the difference.`
    };
  }
  const match = scoreCandidate(w, line, act.id, best.activityLineIds);
  return {
    ...base, status: "matched", activityId: act.id, activityLineIds: best.activityLineIds, confidence: match.confidence, match, candidates,
    reason: `Matched to ${act.id} (${best.activityLineIds.length === 1 ? best.activityLineIds[0] : `${best.activityLineIds.length} lines`}) at confidence ${match.confidence.toFixed(2)}.`
  };
}

/**
 * D58: Matched when every non-duplicate line matched (and something did), Unmatched when nothing matched (a deduction
 * that is all duplicate included: AED 0 matched never reads Matched), else Partially matched.
 */
export function classifyDeduction(amounts: { matched: number; unmatched: number }): DeductionClassification {
  if (amounts.matched <= 0) return "unmatched";
  return amounts.unmatched <= 0 ? "matched" : "partially_matched";
}

export function matchDeduction(w: DeductionMatchWorld, claimId: Id): DeductionMatch {
  const lines = w.claimLines.filter((l) => l.claimId === claimId).sort((a, b) => a.lineNo - b.lineNo);
  const matches = lines.map((l) => matchDeductionLine(w, l.id));
  const amountOf = (s: MatchStatus) => round(sum(lines.filter((_, i) => matches[i].status === s).map((l) => l.claimedAmount)), 2);
  const matched = amountOf("matched");
  const unmatched = amountOf("unmatched");
  return {
    claimId, lines: matches, matchedAmount: matched, duplicateAmount: amountOf("duplicate"), unmatchedAmount: unmatched, classification: classifyDeduction({ matched, unmatched }),
    activityIds: [...new Set(matches.filter((m) => m.status === "matched" && m.activityId !== null).map((m) => m.activityId as Id))]
  };
}

/**
 * The match the record says (for deductions decided before the rebase, D64): Duplicate when the line repeats an
 * earlier one, Matched when it claims against activity lines, else Unmatched. No stage filter: it is history.
 */
export function recordedMatchStatus(w: Pick<World, "claims" | "claimLines">, line: ClaimLine): MatchStatus {
  if (findDuplicateOf(w, line) !== null) return "duplicate";
  return line.promotionId !== null && line.promotionLineIds.length > 0 ? "matched" : "unmatched";
}

// ── The link: what it writes on the activity (Deduction Link section and the line claims) ────────────────────────

export interface DeductionLinkInput {
  activity: TradeActivity;
  activityLines: readonly PromotionLine[];
  /** The deduction whose link moves the activity to finance review (D63). */
  deduction: { id: Id; statementReference: string; statementAmount: number; documentName: string };
  /** Every matched line of every deduction linked to the activity, this one included (line claims are cumulative, D54). */
  matchedLines: ReadonlyArray<Pick<ClaimLine, "id" | "claimId" | "claimedAmount" | "recoveredAmount" | "writtenOffAmount" | "promotionLineIds" | "retailerRef">>;
  /** Stores conceded on store lines (they claim 0). */
  excludedStoreIds?: readonly Id[];
  /** Stores conceded per deduction line (a resolved dispute on that line, concededStoreIds). */
  excludedStoresByLine?: Readonly<Record<Id, readonly Id[]>>;
}

export interface DeductionLinkPatch {
  deduction: ActivityDeductionLink;
  /** Activity line id → its cumulative line claim. Lines with nothing claimed are left out. */
  lineClaims: Record<Id, ActivityLineClaim>;
  totals: { gross: number; base: number; tax: number };
  allocations: LineAllocation[];
}

/** Decision 28: with no execution claim, the deduction claim replaces the line claims (Claim_Source = Deduction). */
export function deductionLinkPatch(i: DeductionLinkInput): DeductionLinkPatch {
  const allocations = i.matchedLines.flatMap((l) => allocateClaimLine(l, i.activityLines, { excludedStoreIds: [...(i.excludedStoreIds ?? []), ...(i.excludedStoresByLine?.[l.id] ?? [])] }));
  const gross = cumulativeLineGross(allocations);
  const invoiceOf = (lineId: Id) => {
    const refs = i.matchedLines.filter((l) => l.promotionLineIds.includes(lineId)).map((l) => l.retailerRef);
    return refs.length === 0 ? null : refs.join(", ");
  };
  const lineClaims: Record<Id, ActivityLineClaim> = {};
  for (const l of i.activityLines) {
    const g = gross.get(l.id);
    if (g === undefined) continue;
    lineClaims[l.id] = lineClaimFrom(g, l.tradeLine?.taxRatePct ?? 0, { customerInvoiceNo: invoiceOf(l.id), proofRef: i.deduction.documentName, proofStatus: "submitted" });
  }
  const own = new Set(i.matchedLines.filter((l) => l.claimId === i.deduction.id).map((l) => l.id));
  const matchedOfAll = round(sum(i.matchedLines.map((l) => l.claimedAmount)), 2);
  const first = i.matchedLines.find((l) => own.has(l.id));
  return {
    deduction: {
      claimSource: "deduction", deductionId: i.deduction.id, statementReference: i.deduction.statementReference, statementAmount: i.deduction.statementAmount,
      deductionClaimAmount: matchedOfAll, deductionProofRef: i.deduction.documentName, deductionInvoiceNo: first?.retailerRef ?? null, deductionContractNo: null, unrecognisedDescription: null
    },
    lineClaims,
    totals: claimTotals(Object.values(lineClaims)),
    allocations
  };
}

// ── Concessions: the line claims follow a resolved dispute (D88 closed, spec-03) ─────────────────────────────────────

const filsOf = (x: number) => Math.round(x * 100);

/**
 * The stores a resolved dispute on this deduction line conceded (they then claim 0 on the activity's store lines). A
 * dispute that names stores and loses its whole amount (recovered or written off) concedes them all. One that loses
 * part concedes the stores the retailer did not answer with a photo in the thread, when they account for exactly the
 * amount lost at the dispute's per-store share (Act 3: Silicon Oasis and Al Qusais, 2 × 12,000 = 24,000; Motor City
 * was answered with a photo). Otherwise no store is named and the amount still claimed is spread over every store.
 */
export function concededStoreIds(w: Pick<World, "disputes" | "evidence">, claimLineId: Id): Id[] {
  const out = new Set<Id>();
  for (const d of w.disputes) {
    if (d.claimLineId !== claimLineId || d.outcome === null || d.storeIds.length === 0) continue;
    const lost = d.outcome.recovered + d.outcome.writtenOff;
    if (!(lost > 0)) continue;
    if (filsOf(lost) === filsOf(d.amount)) {
      d.storeIds.forEach((x) => out.add(x));
      continue;
    }
    const answered = new Set(d.thread.flatMap((m) => (m.evidenceId === null ? [] : [w.evidence.find((e) => e.id === m.evidenceId)?.storeId ?? ""])));
    const conceded = d.storeIds.filter((x) => !answered.has(x));
    if (conceded.length > 0 && filsOf((d.amount / d.storeIds.length) * conceded.length) === filsOf(lost)) conceded.forEach((x) => out.add(x));
  }
  return [...out].sort();
}

export type LinkedClaimWorld = Pick<World, "claims" | "claimLines" | "promotionLines" | "disputes" | "evidence">;

/**
 * The activity's line claims from every deduction linked to it (D63, cumulative), with the stores each line's resolved
 * disputes conceded at 0. The link writes it; a dispute resolving on a linked line writes it again (the same function).
 */
export function linkedClaimPatch(w: LinkedClaimWorld, activity: TradeActivity, deduction: DeductionLinkInput["deduction"]): DeductionLinkPatch {
  const activityLines = w.promotionLines.filter((l) => l.promotionId === activity.id);
  const matchedLines = w.claimLines.filter((l) => {
    const claim = w.claims.find((x) => x.id === l.claimId);
    if (claim === undefined || claim.status === "void") return false;
    const feeds = claim.deduction === undefined ? claim.promotionId === activity.id : claim.deduction.linkedActivityIds.includes(activity.id);
    return feeds && (l.match === undefined ? l.promotionLineIds.length > 0 : l.match.matchStatus === "matched");
  });
  const excludedStoresByLine = Object.fromEntries(matchedLines.map((l) => [l.id, concededStoreIds(w, l.id)]));
  return deductionLinkPatch({ activity, activityLines, deduction, matchedLines, excludedStoresByLine });
}
