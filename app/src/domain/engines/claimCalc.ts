// Claim calculation per mechanic with tolerance (BR13). One formula per ClaimFormula; the proof decides the quantity.
import type { CheckState, ClaimFormula, PromotionLine } from "@/domain/types";
import { n, round, sum } from "./common";

export interface ClaimCalcInput {
  formula: ClaimFormula;
  /** The mechanic's claimRule.tolerancePct, e.g. 0.02. */
  tolerancePct: number;
  claimedQty: number;
  claimedAmount: number;
  /** AED per qty unit agreed on the matched plan lines (spend-weighted, see planTotals). */
  unitRate: number;
  /** Σ plannedQty of the matched plan lines, in the mechanic's qtyUnit. */
  plannedQty: number;
  /**
   * What the proof supports: cases sold (price-off), cases invoiced (volume rebate), verified stores (display).
   * null = no proof. The plan-capped formulas ignore it.
   */
  provenQty: number | null;
  /** Display: stores the matched plan lines cover; store-weeks per store = plannedQty / planStores. */
  planStores?: number;
  /** Volume rebate: cases below this threshold earn nothing. The seed's plan quantities are already the eligible cases, so 0. */
  threshold?: number;
  /** Price-off and volume rebate: cases of the same SKU already accepted on earlier, overlapping lines. */
  alreadyClaimedQty?: number;
}

export interface ClaimCalcResult {
  formula: ClaimFormula;
  /** The quantity that earns money under the formula, never more than claimed. */
  eligibleQty: number;
  expectedAmount: number;
  /** claimedAmount − expectedAmount (positive = over-claimed). */
  variance: number;
  /** variance / expectedAmount; null when nothing is expected. */
  variancePct: number | null;
  toleranceAmount: number;
  withinTolerance: boolean;
  state: CheckState;
  /** Plain working for the match row, e.g. "11 verified stores × 8 weeks × AED 1,500". */
  working: string;
}

/** Formulas whose eligible quantity is capped by the plan rather than by sell-out, invoices or photos. */
export const PLAN_CAPPED_FORMULAS: ReadonlySet<ClaimFormula> = new Set<ClaimFormula>(["free_units_x_unit_cost", "fee_x_sku_stores", "fixed_fee", "sessions_x_cost", "spend_x_coop_rate"]);

export function planTotals(lines: readonly Pick<PromotionLine, "plannedQty" | "plannedSpend" | "storeId">[]): { plannedQty: number; plannedSpend: number; unitRate: number; planStores: number } {
  const plannedQty = sum(lines.map((l) => l.plannedQty));
  const plannedSpend = sum(lines.map((l) => l.plannedSpend));
  const planStores = new Set(lines.filter((l) => l.storeId !== null).map((l) => l.storeId)).size;
  return { plannedQty, plannedSpend, unitRate: plannedQty > 0 ? plannedSpend / plannedQty : 0, planStores };
}

/** "1 session" / "28 sessions". */
const count = (q: number, one: string, many: string) => `${n(q)} ${q === 1 ? one : many}`;

function eligible(i: ClaimCalcInput): { qty: number; working: (q: number) => string } {
  const proven = i.provenQty ?? 0;
  const prior = i.alreadyClaimedQty ?? 0;
  const rate = `AED ${n(i.unitRate)}`;
  const net = (what: string) => (prior > 0 ? ` (${n(proven)} ${what} − ${n(prior)} already claimed)` : ` ${what}`);
  switch (i.formula) {
    case "units_x_unit_rate":
      return { qty: Math.min(i.claimedQty, Math.max(0, proven - prior)), working: (q) => `${count(q, "case", "cases")}${net("sold")} × ${rate}` };
    case "units_above_threshold_x_rate":
      return { qty: Math.min(i.claimedQty, Math.max(0, proven - prior - (i.threshold ?? 0))), working: (q) => `${count(q, "case", "cases")}${net("invoiced")} above the threshold × ${rate}` };
    case "fee_x_store_weeks": {
      const weeks = i.planStores !== undefined && i.planStores > 0 ? i.plannedQty / i.planStores : 0;
      return { qty: Math.min(i.claimedQty, proven * weeks), working: () => `${count(proven, "verified store", "verified stores")} × ${count(weeks, "week", "weeks")} × ${rate}` };
    }
    case "free_units_x_unit_cost":
      return { qty: Math.min(i.claimedQty, i.plannedQty), working: (q) => `${count(q, "free case", "free cases")} × ${rate} unit cost` };
    case "fee_x_sku_stores":
      return { qty: Math.min(i.claimedQty, i.plannedQty), working: (q) => `${count(q, "SKU-store", "SKU-stores")} × ${rate}` };
    case "fixed_fee":
      return { qty: Math.min(i.claimedQty, i.plannedQty), working: (q) => `${count(q, "insertion", "insertions")} × ${rate}` };
    case "sessions_x_cost":
      return { qty: Math.min(i.claimedQty, i.plannedQty), working: (q) => `${count(q, "session", "sessions")} × ${rate}` };
    case "spend_x_coop_rate":
      return { qty: Math.min(i.claimedQty, i.plannedQty), working: (q) => `AED ${n(q)} member spend × ${n(i.unitRate * 100)}% co-op` };
  }
}

export function calculateClaim(i: ClaimCalcInput): ClaimCalcResult {
  const e = eligible(i);
  const qty = Math.max(0, e.qty);
  const expectedAmount = round(qty * i.unitRate, 2);
  const variance = round(i.claimedAmount - expectedAmount, 2);
  const toleranceAmount = round(expectedAmount * i.tolerancePct, 2);
  const withinTolerance = variance <= toleranceAmount;
  return {
    formula: i.formula,
    eligibleQty: qty,
    expectedAmount,
    variance,
    variancePct: expectedAmount > 0 ? round(variance / expectedAmount, 4) : null,
    toleranceAmount,
    withinTolerance,
    state: withinTolerance ? "pass" : "fail",
    working: e.working(qty)
  };
}
