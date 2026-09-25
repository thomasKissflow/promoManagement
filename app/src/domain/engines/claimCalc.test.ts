import { describe, expect, it } from "vitest";
import { calculateClaim, planTotals, type ClaimCalcInput } from "./claimCalc";

const base: Omit<ClaimCalcInput, "formula"> = { tolerancePct: 0.02, claimedQty: 0, claimedAmount: 0, unitRate: 0, plannedQty: 0, provenQty: null };

describe("calculateClaim", () => {
  it("price-off: cases sold × discount, above plan when sell-out supports it (DN-PG-2291-L1)", () => {
    const r = calculateClaim({ ...base, formula: "units_x_unit_rate", claimedQty: 14_200, claimedAmount: 99_400, unitRate: 7, plannedQty: 12_000, provenQty: 14_200 });
    expect(r).toMatchObject({ eligibleQty: 14_200, expectedAmount: 99_400, variance: 0, withinTolerance: true, state: "pass", working: "14,200 cases sold × AED 7" });
  });
  it("price-off: nets out cases already claimed, so a repeat earns nothing (DN-PG-2291-L5)", () => {
    const r = calculateClaim({ ...base, formula: "units_x_unit_rate", claimedQty: 3_800, claimedAmount: 22_800, unitRate: 6, plannedQty: 14_000, provenQty: 3_800, alreadyClaimedQty: 3_800 });
    expect(r).toMatchObject({ eligibleQty: 0, expectedAmount: 0, variance: 22_800, variancePct: null, state: "fail", working: "0 cases (3,800 sold − 3,800 already claimed) × AED 6" });
  });
  it("applies the tolerance as a boundary: 2% over passes, a dirham more fails", () => {
    const at = (claimedAmount: number) => calculateClaim({ ...base, formula: "units_x_unit_rate", claimedQty: 10_000, claimedAmount, unitRate: 10, plannedQty: 10_000, provenQty: 10_000 });
    expect(at(102_000)).toMatchObject({ toleranceAmount: 2_000, variance: 2_000, withinTolerance: true });
    expect(at(102_001).withinTolerance).toBe(false);
    expect(at(90_000)).toMatchObject({ variance: -10_000, state: "pass" });
  });
  it("free goods: free cases × unit cost, capped at the plan (SQ-DN-3290-L1)", () => {
    const r = calculateClaim({ ...base, formula: "free_units_x_unit_cost", claimedQty: 2_400, claimedAmount: 96_000, unitRate: 40, plannedQty: 2_250 });
    expect(r).toMatchObject({ eligibleQty: 2_250, expectedAmount: 90_000, variance: 6_000, variancePct: 0.0667, state: "fail", working: "2,250 free cases × AED 40 unit cost" });
  });
  it("volume rebate: invoiced cases above the threshold × rate", () => {
    const r = calculateClaim({ ...base, formula: "units_above_threshold_x_rate", claimedQty: 7_000, claimedAmount: 28_000, unitRate: 4, plannedQty: 7_500, provenQty: 9_650 });
    expect(r).toMatchObject({ eligibleQty: 7_000, expectedAmount: 28_000, state: "pass" });
    const t = calculateClaim({ ...base, formula: "units_above_threshold_x_rate", claimedQty: 7_000, claimedAmount: 28_000, unitRate: 4, plannedQty: 7_500, provenQty: 9_650, threshold: 5_000 });
    expect(t).toMatchObject({ eligibleQty: 4_650, expectedAmount: 18_600, state: "fail", working: "4,650 cases invoiced above the threshold × AED 4" });
  });
  it("display: fee × verified stores × weeks, zero tolerance (DN-PG-2291-L4)", () => {
    const r = calculateClaim({ ...base, formula: "fee_x_store_weeks", tolerancePct: 0, claimedQty: 112, claimedAmount: 168_000, unitRate: 1_500, plannedQty: 112, provenQty: 11, planStores: 14 });
    expect(r).toMatchObject({ eligibleQty: 88, expectedAmount: 132_000, variance: 36_000, state: "fail", working: "11 verified stores × 8 weeks × AED 1,500" });
  });
  it("listing, flyer and sampling are capped at the planned quantity", () => {
    expect(calculateClaim({ ...base, formula: "fee_x_sku_stores", tolerancePct: 0, claimedQty: 6, claimedAmount: 36_000, unitRate: 6_000, plannedQty: 5 })).toMatchObject({ expectedAmount: 30_000, state: "fail", working: "5 SKU-stores × AED 6,000" });
    expect(calculateClaim({ ...base, formula: "fixed_fee", tolerancePct: 0, claimedQty: 1, claimedAmount: 8_000, unitRate: 8_000, plannedQty: 1 })).toMatchObject({ expectedAmount: 8_000, state: "pass", working: "1 insertion × AED 8,000" });
    expect(calculateClaim({ ...base, formula: "sessions_x_cost", tolerancePct: 0.05, claimedQty: 30, claimedAmount: 33_000, unitRate: 1_100, plannedQty: 28 })).toMatchObject({ expectedAmount: 30_800, variance: 2_200, state: "fail", working: "28 sessions × AED 1,100" });
  });
  it("loyalty co-op: member spend × co-op rate, capped at the planned spend (DF-CLM-0590-L2)", () => {
    const r = calculateClaim({ ...base, formula: "spend_x_coop_rate", tolerancePct: 0.03, claimedQty: 267_200, claimedAmount: 33_400, unitRate: 0.125, plannedQty: 240_000 });
    expect(r).toMatchObject({ eligibleQty: 240_000, expectedAmount: 30_000, variance: 3_400, state: "fail", working: "AED 240,000 member spend × 12.5% co-op" });
  });
});

describe("planTotals", () => {
  it("gives the spend-weighted rate and the stores the lines cover", () => {
    const lines = Array.from({ length: 14 }, (_, i) => ({ plannedQty: 8, plannedSpend: 12_000, storeId: `s${i}` }));
    expect(planTotals(lines)).toEqual({ plannedQty: 112, plannedSpend: 168_000, unitRate: 1_500, planStores: 14 });
    expect(planTotals([])).toEqual({ plannedQty: 0, plannedSpend: 0, unitRate: 0, planStores: 0 });
  });
});
