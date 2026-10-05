// Match with confidence (F8 rules half): the triple check per claim line (plan · evidence · ERP invoice) plus the
// mechanic's claim calculation, and a confidence computed by code from which checks pass.
import type { CheckState, ClaimLine, Id, Policy, World } from "@/domain/types";
import { findDuplicateOf } from "./anomalies";
import { calculateClaim, planTotals, type ClaimCalcResult } from "./claimCalc";
import { CHECK_SCORE, n, periodsOverlap, round, sum, weekInWindow } from "./common";
import { DEFAULT_EVIDENCE_COVERAGE_THRESHOLD, evidenceGate, verifiedStoreIds, type EvidenceGateResult } from "./evidenceGate";
import { hasApproval } from "./stagePredicates";

export type MatchWorld = Pick<World, "promotions" | "promotionLines" | "mechanics" | "evidence" | "sellOut" | "erpInvoices" | "claims" | "claimLines" | "policies">;

const PROOF_NOUN = { photo: "photo", sell_out: "sell-out", erp_invoice: "ERP invoice", document: "document" } as const;

/** Stated weights of the confidence formula (sum to 1). A check scores pass 1, warn 0.5, fail 0. */
export const CONFIDENCE_WEIGHTS = { plan: 0.3, evidence: 0.3, erp: 0.2, amount: 0.2 } as const;

/** ERP check on a SKU line: sell-in covering at least this share of the claimed cases (but not all) is a warning, less is a fail. */
export const ERP_WARN_SHARE = 0.9;

export interface MatchChecks {
  plan: CheckState;
  evidence: CheckState;
  erp: CheckState;
  amount: CheckState;
}

export interface LineMatch {
  claimLineId: Id;
  checks: MatchChecks;
  /** 0..1, two decimals. */
  confidence: number;
  calc: ClaimCalcResult;
  gate: EvidenceGateResult;
  /** Sell-out cases in the claim period (SKU lines), else null. */
  soldQty: number | null;
  /** ERP sell-in cases in the claim period's months (SKU lines), else null. */
  invoicedQty: number | null;
  /** Cases of the same SKU already accepted on earlier, overlapping lines of this partner. */
  alreadyClaimedQty: number;
  duplicateOfLineId: Id | null;
  /** One plain sentence per check that is not a pass (facts for the match row and the AI explanation). */
  reasons: string[];
}

export function confidenceFrom(c: MatchChecks): number {
  return round(CONFIDENCE_WEIGHTS.plan * CHECK_SCORE[c.plan] + CONFIDENCE_WEIGHTS.evidence * CHECK_SCORE[c.evidence] + CONFIDENCE_WEIGHTS.erp * CHECK_SCORE[c.erp] + CONFIDENCE_WEIGHTS.amount * CHECK_SCORE[c.amount], 2);
}

/** Sell-out cases for a SKU at a partner, weeks whose weekStart falls in [from, to]. */
export function unitsSold(w: Pick<World, "sellOut">, skuId: Id, partnerId: Id, from: string, to: string): number {
  return sum(w.sellOut.filter((r) => r.skuId === skuId && r.partnerId === partnerId && weekInWindow(r.weekStart, from, to)).map((r) => r.units));
}

/** ERP sell-in cases for a SKU at a partner on invoices dated in the months the period touches. */
export function unitsInvoiced(w: Pick<World, "erpInvoices">, skuId: Id, partnerId: Id, from: string, to: string): number {
  const a = from.slice(0, 7);
  const b = to.slice(0, 7);
  return sum(w.erpInvoices.filter((i) => i.partnerId === partnerId && i.invoiceDate.slice(0, 7) >= a && i.invoiceDate.slice(0, 7) <= b).flatMap((i) => i.lines).filter((l) => l.skuId === skuId).map((l) => l.qty));
}

/** Accepted cases of the same SKU and mechanic on earlier, period-overlapping lines from the same partner (live claims). */
export function alreadyClaimedQty(w: Pick<World, "claims" | "claimLines">, line: ClaimLine): number {
  const claim = w.claims.find((c) => c.id === line.claimId);
  if (claim === undefined || line.skuId === null) return 0;
  return sum(
    w.claimLines
      .filter((o) => {
        if (o.id === line.id || o.claimId === line.claimId || o.skuId !== line.skuId || o.mechanicId !== line.mechanicId || o.acceptedAmount <= 0) return false;
        const oc = w.claims.find((c) => c.id === o.claimId);
        return oc !== undefined && oc.status !== "void" && oc.partnerId === claim.partnerId && oc.receivedAt < claim.receivedAt && periodsOverlap(o.periodStart, o.periodEnd, line.periodStart, line.periodEnd);
      })
      .map((o) => (o.claimedQty * o.acceptedAmount) / o.claimedAmount)
  );
}

export function matchClaimLine(w: MatchWorld, lineId: Id, policy?: Policy): LineMatch {
  const line = w.claimLines.find((l) => l.id === lineId);
  if (line === undefined) throw new Error(`claim line ${lineId} not found`);
  const claim = w.claims.find((c) => c.id === line.claimId);
  const mechanic = w.mechanics.find((m) => m.id === line.mechanicId);
  if (claim === undefined || mechanic === undefined) throw new Error(`claim or mechanic missing for ${lineId}`);
  const pol = policy ?? w.policies[0];
  const promo = line.promotionId === null ? undefined : w.promotions.find((p) => p.id === line.promotionId);
  const planLines = w.promotionLines.filter((l) => line.promotionLineIds.includes(l.id));
  const totals = planTotals(planLines);
  const reasons: string[] = [];

  // Plan check: an approved plan line covers it, inside the window, not already claimed.
  const dup = findDuplicateOf(w, line);
  const planned = promo !== undefined && hasApproval(promo) && planLines.length > 0 && planLines.every((l) => l.promotionId === promo.id && l.mechanicId === line.mechanicId);
  const inPeriod = promo !== undefined && line.periodStart >= promo.start && line.periodEnd <= promo.end;
  const plan: CheckState = planned && dup === null ? (inPeriod ? "pass" : "warn") : "fail";
  if (dup !== null) reasons.push(`Plan: duplicate of ${dup.id}, already claimed on ${dup.claimId}.`);
  else if (!planned) reasons.push("Plan: no approved plan line covers this line.");
  else if (!inPeriod) reasons.push("Plan: the claim period runs outside the promotion window.");

  // Proof and ERP.
  const sold = line.skuId !== null ? unitsSold(w, line.skuId, claim.partnerId, line.periodStart, line.periodEnd) : null;
  const invoiced = line.skuId !== null ? unitsInvoiced(w, line.skuId, claim.partnerId, line.periodStart, line.periodEnd) : null;
  const priorQty = alreadyClaimedQty(w, line);
  const proof = mechanic.claimRule.evidence;
  const verified = promo === undefined ? new Set<Id>() : verifiedStoreIds(w.evidence, promo);
  const scope = line.storeIds.length > 0 ? line.storeIds : (promo?.storeIds ?? []);
  const hasProof = proof === "sell_out" ? (sold ?? 0) > 0 : proof === "erp_invoice" ? (invoiced ?? 0) > 0 : proof === "document" ? claim.sourceDocumentName !== "" : false;
  const gate = evidenceGate({ proof, claimedAmount: line.claimedAmount, storeIds: scope, verified, threshold: pol?.evidenceCoverageThreshold ?? DEFAULT_EVIDENCE_COVERAGE_THRESHOLD, hasProof });
  if (gate.state !== "pass") {
    reasons.push(proof === "photo" ? `Evidence: ${gate.verifiedStoreIds.length} of ${gate.requiredStoreIds.length} stores verified; ${gate.blockedStoreIds.length} blocked (AED ${n(gate.heldAmount)} held).` : `Evidence: no ${PROOF_NOUN[proof]} for the claim period.`);
  }

  let erp: CheckState;
  if (invoiced !== null) {
    erp = invoiced >= line.claimedQty ? "pass" : invoiced >= ERP_WARN_SHARE * line.claimedQty ? "warn" : "fail";
    if (erp !== "pass") reasons.push(`ERP: ${n(invoiced)} cases invoiced for ${n(line.claimedQty)} claimed.`);
  } else {
    const traded = promo !== undefined && w.erpInvoices.some((i) => i.partnerId === claim.partnerId && i.principalId === promo.principalId && i.invoiceDate.slice(0, 7) >= line.periodStart.slice(0, 7) && i.invoiceDate.slice(0, 7) <= line.periodEnd.slice(0, 7));
    // A non-SKU line is backed by trade: no sell-in from this brand owner in the period at all fails the check.
    erp = traded ? "pass" : "fail";
    if (!traded) reasons.push("ERP: no sell-in invoice from this brand owner in the claim period.");
  }

  // Amount: the mechanic's formula over what the proof supports, net of cases already claimed.
  const formula = mechanic.claimRule.formula;
  const provenQty = proof === "photo" ? gate.verifiedStoreIds.length : formula === "units_x_unit_rate" ? (sold ?? 0) : formula === "units_above_threshold_x_rate" ? (invoiced ?? 0) : null;
  const calc = calculateClaim({ formula, tolerancePct: mechanic.claimRule.tolerancePct, claimedQty: line.claimedQty, claimedAmount: line.claimedAmount, unitRate: totals.unitRate, plannedQty: totals.plannedQty, provenQty, planStores: totals.planStores, alreadyClaimedQty: priorQty });
  if (calc.state !== "pass") reasons.push(`Amount: AED ${n(line.claimedAmount)} claimed; AED ${n(calc.expectedAmount)} calculated (${calc.working}).`);

  const checks: MatchChecks = { plan, evidence: gate.state, erp, amount: calc.state };
  return { claimLineId: line.id, checks, confidence: confidenceFrom(checks), calc, gate, soldQty: sold, invoicedQty: invoiced, alreadyClaimedQty: priorQty, duplicateOfLineId: dup?.id ?? null, reasons };
}

export function matchClaim(w: MatchWorld, claimId: Id, policy?: Policy): LineMatch[] {
  return w.claimLines.filter((l) => l.claimId === claimId).sort((a, b) => a.lineNo - b.lineNo).map((l) => matchClaimLine(w, l.id, policy));
}
