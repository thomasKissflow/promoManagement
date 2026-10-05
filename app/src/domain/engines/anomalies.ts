// Deduction anomaly rules (Rules, not AI): duplicates, off-period, over the plan cap, unknown SKU, not in plan; and on the
// new spine (rebase design v2 §4 Anomalies, Phase 3): a claim above the line's amount incl. tax (D56), proof before the
// activity start, the same proof on two lines, a deduction line already claimed through execution (decision 28), and
// links above the statement amount. Each blocks the Settler and carries its value at risk.
import type { ClaimLine, Id, IsoDateTime, PromotionLine, TradeActivity, World } from "@/domain/types";
import { PLAN_CAPPED_FORMULAS, planTotals } from "./claimCalc";
import { n, round, sum } from "./common";
import { lineClaimCap } from "./lineClaims";

export type AnomalyKind =
  | "duplicate" | "off_period" | "over_cap" | "unknown_sku" | "not_in_plan"
  | "claim_above_amount_incl_tax" | "proof_before_start" | "duplicate_proof" | "already_claimed_execution" | "over_claim_on_deduction";

export interface Anomaly {
  kind: AnomalyKind;
  claimLineId: Id;
  /** The earlier line for a duplicate; null otherwise. */
  relatedLineId: Id | null;
  /** Value at risk: the whole line for a duplicate / off-period / unknown SKU / not in plan, the excess for over-cap. */
  amount: number;
  message: string;
}

export type AnomalyWorld = Pick<World, "claims" | "claimLines" | "promotions" | "promotionLines" | "mechanics" | "skus">;

/**
 * An exact repeat of an earlier line from the same retail partner on another live claim:
 * same retailer reference, SKU, quantity, amount and period. "Earlier" = its claim was received first.
 */
export function findDuplicateOf(w: Pick<World, "claims" | "claimLines">, line: ClaimLine): ClaimLine | null {
  const claim = w.claims.find((c) => c.id === line.claimId);
  if (claim === undefined) return null;
  const earlier = w.claimLines.filter((o) => {
    if (o.claimId === line.claimId) return false;
    const oc = w.claims.find((c) => c.id === o.claimId);
    if (oc === undefined || oc.status === "void" || oc.partnerId !== claim.partnerId) return false;
    const before = oc.receivedAt < claim.receivedAt || (oc.receivedAt === claim.receivedAt && o.id < line.id);
    return before && o.retailerRef === line.retailerRef && o.skuId === line.skuId && o.claimedQty === line.claimedQty && o.claimedAmount === line.claimedAmount && o.periodStart === line.periodStart && o.periodEnd === line.periodEnd;
  });
  return earlier.sort((a, b) => a.id.localeCompare(b.id))[0] ?? null;
}

export function lineAnomalies(w: AnomalyWorld, lineId: Id): Anomaly[] {
  const line = w.claimLines.find((l) => l.id === lineId);
  if (line === undefined) throw new Error(`claim line ${lineId} not found`);
  const out: Anomaly[] = [];
  const at = (kind: AnomalyKind, amount: number, message: string, relatedLineId: Id | null = null) => out.push({ kind, claimLineId: line.id, relatedLineId, amount, message });

  const dup = findDuplicateOf(w, line);
  if (dup !== null) at("duplicate", line.claimedAmount, `Repeats ${dup.id} (${dup.retailerRef}): the same SKU, quantity ${n(dup.claimedQty)} and AED ${n(dup.claimedAmount)} were already claimed on ${dup.claimId}.`, dup.id);

  const promo = line.promotionId === null ? undefined : w.promotions.find((p) => p.id === line.promotionId);
  const planLines = w.promotionLines.filter((l) => line.promotionLineIds.includes(l.id));
  if (promo === undefined || planLines.length === 0) {
    at("not_in_plan", line.claimedAmount, promo === undefined ? "No promotion is linked to this line." : `No plan line on ${promo.id} matches this line.`);
  } else if (line.periodStart < promo.start || line.periodEnd > promo.end) {
    at("off_period", line.claimedAmount, `The claim period falls outside the ${promo.name} window.`);
  }

  if (line.skuId !== null) {
    const known = w.skus.some((s) => s.id === line.skuId);
    const onPlan = promo !== undefined && w.promotionLines.some((l) => l.promotionId === promo.id && l.skuId === line.skuId);
    if (!known || !onPlan) at("unknown_sku", line.claimedAmount, known ? `SKU ${line.skuId} is not on the promotion's plan.` : `SKU ${line.skuId} is not in the catalogue.`);
  }

  const mechanic = w.mechanics.find((m) => m.id === line.mechanicId);
  if (mechanic !== undefined && planLines.length > 0 && PLAN_CAPPED_FORMULAS.has(mechanic.claimRule.formula)) {
    const t = planTotals(planLines);
    if (line.claimedQty > t.plannedQty) {
      at("over_cap", round((line.claimedQty - t.plannedQty) * t.unitRate, 2), `${n(line.claimedQty)} ${mechanic.claimRule.qtyUnit} claimed; the plan covers ${n(t.plannedQty)}.`);
    }
  }
  return out;
}

export function claimAnomalies(w: AnomalyWorld, claimId: Id): Anomaly[] {
  return w.claimLines.filter((l) => l.claimId === claimId).sort((a, b) => a.lineNo - b.lineNo).flatMap((l) => lineAnomalies(w, l.id));
}

// ── Anomalies on the new spine (Phase 3) ──────────────────────────────────────────────────────────────────────────

/** An anomaly on an activity line (execution claims) or on the activity (links above the statement). */
export interface ActivityAnomaly {
  kind: AnomalyKind;
  activityId: Id;
  activityLineId: Id | null;
  /** The other line or activity for duplicate proof; the deduction for an over-claim on a deduction. */
  relatedId: Id | null;
  amount: number;
  message: string;
}

export type SpineAnomalyWorld = AnomalyWorld & Pick<World, "skus">;

const before = (a: IsoDateTime | null, b: IsoDateTime): boolean => a !== null && Date.parse(a) < Date.parse(b);

/**
 * Execution-claim anomalies on an activity's lines: a claim above the line's amount incl. tax where the cap applies (D56),
 * a proof or invoice dated before the start, and the same proof reference on two lines (here or on another activity).
 */
export function activityLineAnomalies(activity: TradeActivity, lines: readonly PromotionLine[], w: Pick<World, "mechanics" | "promotions" | "promotionLines">): ActivityAnomaly[] {
  const out: ActivityAnomaly[] = [];
  const own = lines.filter((l) => l.promotionId === activity.id);
  for (const l of own) {
    const claim = l.tradeLine?.claim;
    const gross = claim?.claimAmountGross ?? 0;
    if (claim === undefined || gross <= 0) continue;
    const mechanic = w.mechanics.find((m) => m.id === l.mechanicId);
    const cap = lineClaimCap(l.tradeLine?.amountInclTax ?? 0, mechanic?.claimRule.evidence ?? "document", activity.tradeActivity.isSellOut);
    if (cap.cap !== null && gross > cap.cap) {
      out.push({ kind: "claim_above_amount_incl_tax", activityId: activity.id, activityLineId: l.id, relatedId: null, amount: round(gross - cap.cap, 2), message: `AED ${n(gross)} claimed on ${l.id} is above its amount incl. tax (AED ${n(cap.cap)}).` });
    }
    if (before(claim.proofAt, activity.start) || before(claim.invoiceDate, activity.start)) {
      out.push({ kind: "proof_before_start", activityId: activity.id, activityLineId: l.id, relatedId: null, amount: gross, message: `The proof or invoice on ${l.id} is dated before the activity started.` });
    }
    const ref = claim.proofRef ?? "";
    if (ref !== "") {
      const other = w.promotionLines.find((o) => o.id !== l.id && (o.tradeLine?.claim.proofRef ?? "") === ref && (o.tradeLine?.claim.claimAmountGross ?? 0) > 0);
      // A deduction document carries every line it claims, so a shared reference counts only on execution claims.
      if (other !== undefined && activity.tradeActivity.deduction.claimSource === "execution") {
        out.push({ kind: "duplicate_proof", activityId: activity.id, activityLineId: l.id, relatedId: other.id, amount: gross, message: `Proof ${ref} on ${l.id} is also on ${other.id}.` });
      }
    }
  }
  return out;
}

/** D63: Σ matched amounts linked from one deduction may not exceed its statement amount. */
export function overClaimOnDeduction(activityId: Id, deductionId: Id, statementAmount: number, linkedAmounts: readonly number[]): ActivityAnomaly | null {
  const total = round(sum(linkedAmounts), 2);
  if (total <= statementAmount) return null;
  return { kind: "over_claim_on_deduction", activityId, activityLineId: null, relatedId: deductionId, amount: round(total - statementAmount, 2), message: `AED ${n(total)} is linked from ${deductionId}, above its statement amount of AED ${n(statementAmount)}.` };
}

/**
 * The anomalies on a deduction line read on the new spine: today's line anomalies, plus already claimed through
 * execution (the activity carries an execution claim, decision 28; the invoice no. is named when it is the same), a
 * claim above the matched activity lines' amount incl. tax where the cap applies (D56), and links above the deduction's
 * statement amount (over_claim_on_deduction, D63). Duplicate proof and proof dates are execution-side.
 */
export function deductionLineAnomalies(w: SpineAnomalyWorld, lineId: Id): Anomaly[] {
  const out = lineAnomalies(w, lineId);
  const line = w.claimLines.find((l) => l.id === lineId) as ClaimLine;
  const promo = line.promotionId === null ? undefined : w.promotions.find((p) => p.id === line.promotionId);
  const planLines = w.promotionLines.filter((l) => line.promotionLineIds.includes(l.id));
  if (promo?.tradeActivity === undefined || planLines.length === 0) return out;
  // Decision 28: an execution claim on the activity blocks the link, whatever the invoice numbers say; the invoice no. is named when it is the same.
  const executed = promo.tradeActivity.deduction.claimSource === "execution" ? w.promotionLines.filter((l) => l.promotionId === promo.id && (l.tradeLine?.claim.claimAmountGross ?? 0) > 0) : [];
  const sameInvoice = executed.find((l) => planLines.includes(l) && (l.tradeLine?.claim.customerInvoiceNo ?? "").split(",").map((x) => x.trim()).includes(line.retailerRef));
  const exec = sameInvoice ?? executed.find((l) => planLines.includes(l)) ?? executed[0];
  if (exec !== undefined) {
    const message = sameInvoice !== undefined
      ? `Invoice no. ${line.retailerRef} is already claimed through execution on ${exec.id}: settle the existing claim or dispute the difference.`
      : `${promo.id} is already claimed through execution (${exec.id} carries a claim): settle the existing claim or dispute the difference.`;
    out.push({ kind: "already_claimed_execution", claimLineId: line.id, relatedLineId: exec.id, amount: line.claimedAmount, message });
  }
  const mechanic = w.mechanics.find((m) => m.id === line.mechanicId);
  const cap = lineClaimCap(round(sum(planLines.map((l) => l.tradeLine?.amountInclTax ?? 0)), 2), mechanic?.claimRule.evidence ?? "document", promo.tradeActivity.isSellOut);
  if (cap.cap !== null && line.claimedAmount > cap.cap) out.push({ kind: "claim_above_amount_incl_tax", claimLineId: line.id, relatedLineId: null, amount: round(line.claimedAmount - cap.cap, 2), message: `AED ${n(line.claimedAmount)} claimed is above the activity lines' amount incl. tax (AED ${n(cap.cap)}).` });
  // D63: the matched lines of one deduction may not add up to more than its statement amount.
  const claim = w.claims.find((c) => c.id === line.claimId);
  if (claim?.deduction !== undefined && line.match?.matchStatus === "matched") {
    const matched = w.claimLines.filter((l) => l.claimId === claim.id && l.match?.matchStatus === "matched").map((l) => l.claimedAmount);
    const over = overClaimOnDeduction(promo.id, claim.id, claim.deduction.statementAmount, matched);
    if (over !== null) out.push({ kind: "over_claim_on_deduction", claimLineId: line.id, relatedLineId: null, amount: over.amount, message: over.message });
  }
  return out;
}
