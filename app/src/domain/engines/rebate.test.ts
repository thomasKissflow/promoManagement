import { describe, expect, it } from "vitest";
import type { Agreement, AgreementTerm, RebateAccrual } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { periodsBetween } from "./agreement";
import { accrualKeyOf, accrueTerm, cofundingOf, fixedAccrual, rebateAccruerPlan, rebateSplit, salesFor, settlementFigures, slabAccrual, vatSplit } from "./rebate";

const D = (d: string) => `${d}T00:00:00+04:00`;
const term = (patch: Partial<AgreementTerm>): AgreementTerm => ({
  id: "T1", agreementId: "AGR-X", order: 1, title: "Gondola end visibility", elementId: "el-gondola", elementFamily: "visibility", isSalesBased: false, calcType: "fixed", slabFrom: null, slabTo: null, ratePct: null,
  fixedAnnualAmount: 120_000, fundedBy: "principal", sharedPrincipalPct: null, frequency: "monthly", nextAccrualDate: null, customerScopeNote: null, remarks: null, ...patch
});
const agreement = (terms: AgreementTerm[], patch: Partial<Agreement> = {}): Agreement => ({
  id: "AGR-X", title: "Test", kind: "new", legalEntityId: "le-main", principalId: "pr-halden", accountLevel: "chain", customerAccountId: "rp-palmgate", settlementAccount: "STA-2001", salesUnitIds: ["su-central"],
  routingSalesUnitId: "su-central", brandId: null, categoryId: null, start: D("2026-06-01"), end: D("2027-05-31"), rebateBase: "net_excl_excise", vatBasis: "excluding", comboKey: "k", supersedes: null,
  stageCode: "AGR.ACTIVE", stageEnteredAt: null, ownerId: "ps-arjun", createdAt: D("2026-05-20"), submittedAt: null, levels: [], principalApprovalRequired: false, principalDecision: null, sendBackCount: 0,
  routingNote: [], terminated: false, terminateDate: null, superseded: false, supersededBy: null, documentRef: null, remarks: null, terms, annexure: [], ...patch
});

describe("rebate engine (rebase Phase 5, design §2.9)", () => {
  it("fixed = annual ÷ 12 × months; sales = the whole amount at the band rate inside [From, To), else 0", () => {
    expect([fixedAccrual(120_000, 1), fixedAccrual(24_000, 3)]).toEqual([10_000, 6_000]);
    expect(slabAccrual(1_800_000, 1_800_000, 2_400_000, 1)).toEqual({ amount: 18_000, inBand: true });
    expect(slabAccrual(2_400_000, 1_800_000, 2_400_000, 1)).toEqual({ amount: 0, inBand: false });
    expect(slabAccrual(9_000_000, 2_400_000, null, 1.5)).toEqual({ amount: 135_000, inBand: true });
    expect([cofundingOf("principal", null), cofundingOf("distributor", null), cofundingOf("shared", 60)]).toEqual([100, 0, 60]);
  });
  it("splits per the VAT basis: Excluding taxes on top, Including takes the tax out", () => {
    expect(vatSplit(10_000, "excluding", 5)).toEqual({ gross: 10_500, base: 10_000, tax: 500 });
    expect(vatSplit(10_500, "including", 5)).toEqual({ gross: 10_500, base: 10_000, tax: 500 });
  });
  it("reads the period's sales from the simulated ERP invoices and keeps a zero row for a band the sales miss", () => {
    const w = buildSeedWorld();
    const a = agreement([]);
    const aug = periodsBetween("monthly", D("2026-08-01"), D("2026-08-31"))[0];
    const sales = salesFor(a, aug, w.erpInvoices);
    expect(sales).toBe(2_652_290);
    const miss = accrueTerm(a, term({ id: "T2", calcType: "slab", isSalesBased: true, slabFrom: 0, slabTo: 1_800_000, ratePct: 0.5 }), aug, sales, 5);
    expect([miss.amountGross, miss.salesAmount, miss.note]).toEqual([0, 2_652_290, "Sales AED 2,652,290 are outside [AED 0, AED 1,800,000): 0, kept for the audit trail."]);
    expect(miss.accrualKey).toBe(accrualKeyOf("AGR-X", "T2", "2026-08"));
  });
  it("the Accruer writes each due key once: one settlement per agreement × period, a key on record is never written again", () => {
    const w = buildSeedWorld();
    const a = agreement([term({}), term({ id: "T2", title: "Loyalty", calcType: "slab", isSalesBased: true, slabFrom: 0, slabTo: null, ratePct: 1, fundedBy: "shared", sharedPrincipalPct: 60 })]);
    const world = { ...w, agreements: [a], rebateAccruals: [] as RebateAccrual[], rebateSettlements: [] };
    const plan = rebateAccruerPlan(world, D("2026-09-24"));
    expect(plan.settlements.map((s) => [s.settlementKey, s.accruals.length])).toEqual([["AGR-X:2026-06", 2], ["AGR-X:2026-07", 2], ["AGR-X:2026-08", 2]]);
    const done = plan.settlements[0].accruals.map((x, i): RebateAccrual => ({ ...x, id: `ACR-${i}`, status: "in_settlement", settlementId: "REB-1", accruedAt: D("2026-07-01") }));
    const again = rebateAccruerPlan({ ...world, rebateAccruals: done }, D("2026-09-24"));
    expect(again.settlements.map((s) => s.periodKey)).toEqual(["2026-07", "2026-08"]);
  });
  it("splits a settlement per row with the row's co-funding and the principal's margin, conserving the base", () => {
    const w = buildSeedWorld();
    const rows = [
      { id: "R1", amountGross: 10_500, amountBase: 10_000, amountTax: 500, cofundingPct: 100, basis: "fixed" },
      { id: "R2", amountGross: 21_000, amountBase: 20_000, amountTax: 1_000, cofundingPct: 60, basis: "sales" },
      { id: "R3", amountGross: 0, amountBase: 0, amountTax: 0, cofundingPct: 0, basis: "sales" }
    ] as RebateAccrual[];
    const p = rebateSplit({ id: "REB-1", principalId: "pr-halden", legalEntityId: "le-main", customerAccountId: "rp-palmgate" }, rows, w);
    expect(p.status).toBe("ready");
    expect(p.totals.base).toBe(30_000);
    // Halden's margin row is 5%: recovery = Σ c(1 − m)B = 1 × 0.95 × 10,000 + 0.6 × 0.95 × 20,000.
    expect([p.totals.recovery, p.totals.marginAdjustment, p.totals.distributorShare]).toEqual([20_900, 1_100, 8_000]);
    expect(p.documents.find((d) => d.kind === "customer_credit_note")?.amount).toBe(31_500);
    expect(settlementFigures(rows)).toEqual({ totalGross: 31_500, totalBase: 30_000, totalTax: 1_500, principalShare: 22_000, distributorShare: 8_000 });
  });
});
