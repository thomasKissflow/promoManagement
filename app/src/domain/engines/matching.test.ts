import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { alreadyClaimedQty, CONFIDENCE_WEIGHTS, confidenceFrom, matchClaim, matchClaimLine, unitsInvoiced, unitsSold } from "./matching";

const w = buildSeedWorld();
const JUL = "2026-07-01T00:00:00+04:00";
const AUG_END = "2026-08-31T00:00:00+04:00";

describe("confidence", () => {
  it("weights plan 0.3, evidence 0.3, ERP 0.2, amount 0.2 with pass 1, warn 0.5, fail 0", () => {
    expect(CONFIDENCE_WEIGHTS.plan + CONFIDENCE_WEIGHTS.evidence + CONFIDENCE_WEIGHTS.erp + CONFIDENCE_WEIGHTS.amount).toBeCloseTo(1, 10);
    expect(confidenceFrom({ plan: "pass", evidence: "pass", erp: "pass", amount: "pass" })).toBe(1);
    expect(confidenceFrom({ plan: "pass", evidence: "warn", erp: "pass", amount: "fail" })).toBe(0.65);
    expect(confidenceFrom({ plan: "fail", evidence: "fail", erp: "fail", amount: "fail" })).toBe(0);
  });
});

describe("proof lookups", () => {
  it("reads sell-out by week start and ERP sell-in by invoice month", () => {
    expect(unitsSold(w, "sku-hc-or15", "rp-palmgate", JUL, AUG_END)).toBe(14_200);
    expect(unitsSold(w, "sku-hc-lm15", "rp-palmgate", JUL, "2026-07-14T00:00:00+04:00")).toBe(3_800);
    expect(unitsInvoiced(w, "sku-hc-or15", "rp-palmgate", JUL, AUG_END)).toBe(14_630);
  });
  it("counts cases already accepted on an earlier, overlapping line of the same partner", () => {
    const l5 = w.claimLines.find((l) => l.id === "DN-PG-2291-L5");
    const l2 = w.claimLines.find((l) => l.id === "DN-PG-2291-L2");
    if (l5 === undefined || l2 === undefined) throw new Error("seed");
    expect(alreadyClaimedQty(w, l5)).toBe(3_800);
    expect(alreadyClaimedQty(w, l2)).toBe(0);
  });
});

describe("matchClaimLine on DN-PG-2291", () => {
  const m = matchClaim(w, "DN-PG-2291");
  it("matches the three price-off lines on every check with confidence 1", () => {
    for (const x of m.slice(0, 3)) {
      expect(x.checks).toEqual({ plan: "pass", evidence: "pass", erp: "pass", amount: "pass" });
      expect(x.confidence).toBe(1);
      expect(x.reasons).toEqual([]);
    }
    expect(m.slice(0, 3).map((x) => x.calc.expectedAmount)).toEqual([99_400, 78_000, 100_000]);
  });
  it("blocks 3 display stores: evidence warn, AED 132,000 calculated, confidence 0.65", () => {
    const d = m[3];
    expect(d).toMatchObject({ checks: { plan: "pass", evidence: "warn", erp: "pass", amount: "fail" }, confidence: 0.65 });
    expect([d.gate.heldAmount, d.calc.expectedAmount, d.calc.variance]).toEqual([36_000, 132_000, 36_000]);
    expect(d.reasons).toEqual(["Evidence: 11 of 14 stores verified; 3 blocked (AED 36,000 held).", "Amount: AED 168,000 claimed; AED 132,000 calculated (11 verified stores × 8 weeks × AED 1,500)."]);
  });
  it("fails the duplicate on plan and amount: confidence 0.5", () => {
    expect(m[4]).toMatchObject({ checks: { plan: "fail", evidence: "pass", erp: "pass", amount: "fail" }, confidence: 0.5, duplicateOfLineId: "DN-PG-2244-L1", alreadyClaimedQty: 3_800 });
  });
});

describe("matchClaimLine on other seed lines", () => {
  it("passes a volume rebate on ERP sell-in and a display line whose stores are all proven", () => {
    expect(matchClaimLine(w, "SQ-DN-3307-L1")).toMatchObject({ confidence: 1, invoicedQty: 9_650 });
    expect(matchClaimLine(w, "DF-CLM-0614-L1")).toMatchObject({ confidence: 1, soldQty: null });
  });
  it("fails the ERP check on a non-SKU line when the partner bought nothing from the brand owner in the period", () => {
    const w2 = buildSeedWorld();
    w2.erpInvoices = w2.erpInvoices.filter((i) => i.partnerId !== "rp-dunefresh");
    expect(matchClaimLine(w2, "DF-CLM-0614-L1")).toMatchObject({ checks: { plan: "pass", evidence: "pass", erp: "fail", amount: "pass" }, confidence: 0.8, reasons: ["ERP: no sell-in invoice from this brand owner in the claim period."] });
  });
  it("marks a period outside the promotion window as a plan warning", () => {
    const w2 = buildSeedWorld();
    const l = w2.claimLines.find((x) => x.id === "DF-CLM-0614-L1");
    if (l === undefined) throw new Error("seed");
    l.periodEnd = "2026-09-15T00:00:00+04:00";
    expect(matchClaimLine(w2, l.id)).toMatchObject({ checks: { plan: "warn" }, confidence: 0.85 });
  });
});
