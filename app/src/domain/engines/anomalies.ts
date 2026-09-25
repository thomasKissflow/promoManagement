// Deduction anomaly rules (Rules, not AI): duplicates, off-period, over the plan cap, unknown SKU, not in plan.
import type { ClaimLine, Id, World } from "@/domain/types";
import { PLAN_CAPPED_FORMULAS, planTotals } from "./claimCalc";
import { n, round } from "./common";

export type AnomalyKind = "duplicate" | "off_period" | "over_cap" | "unknown_sku" | "not_in_plan";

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
