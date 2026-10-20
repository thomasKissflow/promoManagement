import { describe, expect, it } from "vitest";
import type { PromotionLine, TradeActivity, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { activityLineAnomalies, claimAnomalies, deductionLineAnomalies, findDuplicateOf, lineAnomalies, overClaimOnDeduction } from "./anomalies";
import { settleOrEscalate } from "./agents/settler";
import { undecidedAmount } from "./common";
import { matchClaimLine } from "./matching";

describe("anomaly rules on the seed", () => {
  const w = buildSeedWorld();
  const line = (id: string) => {
    const l = w.claimLines.find((x) => x.id === id);
    if (l === undefined) throw new Error(id);
    return l;
  };

  it("finds the duplicate on DN-PG-2291: line 5 repeats DN-PG-2244-L1 (AED 22,800)", () => {
    expect(findDuplicateOf(w, line("DN-PG-2291-L5"))?.id).toBe("DN-PG-2244-L1");
    expect(findDuplicateOf(w, line("DN-PG-2244-L1"))).toBeNull();
    expect(claimAnomalies(w, "DN-PG-2291")).toEqual([
      { kind: "duplicate", claimLineId: "DN-PG-2291-L5", relatedLineId: "DN-PG-2244-L1", amount: 22_800, message: "Repeats DN-PG-2244-L1 (PG-PO-7731): the same SKU, quantity 3,800 and AED 22,800 were already claimed on DN-PG-2244." }
    ]);
  });
  it("flags claims above a plan-capped quantity, with the excess as the value at risk", () => {
    expect(lineAnomalies(w, "DN-PG-2263-L1")).toEqual([{ kind: "over_cap", claimLineId: "DN-PG-2263-L1", relatedLineId: null, amount: 2_200, message: "30 sessions claimed; the plan covers 28." }]);
    expect(lineAnomalies(w, "SQ-DN-3290-L1").map((a) => [a.kind, a.amount])).toEqual([["over_cap", 6_000]]);
    expect(lineAnomalies(w, "DF-CLM-0590-L2").map((a) => [a.kind, a.amount])).toEqual([["over_cap", 3_400]]);
  });
  it("finds nothing else across the 26 seed lines (S4's claim-loop deductions are typed by hand and unmatched: their own rules, D131)", () => {
    const loop = new Set(w.claims.filter((c) => c.deduction?.claimRoute != null).map((c) => c.id));
    const all = w.claimLines.filter((l) => !loop.has(l.claimId)).flatMap((l) => lineAnomalies(w, l.id)).map((a) => a.claimLineId);
    expect(all).toEqual(["DF-CLM-0590-L2", "DN-PG-2263-L1", "SQ-DN-3290-L1", "DN-PG-2291-L5"]);
  });
});

describe("anomaly rules on edited lines", () => {
  it("flags a claim period outside the promotion window", () => {
    const w = buildSeedWorld();
    const l = w.claimLines.find((x) => x.id === "DF-CLM-0612-L1");
    if (l === undefined) throw new Error("seed");
    l.periodEnd = "2026-09-20T00:00:00+04:00";
    expect(lineAnomalies(w, l.id).map((a) => a.kind)).toEqual(["off_period"]);
  });
  it("flags an unknown SKU and a line with no plan line", () => {
    const w = buildSeedWorld();
    const l = w.claimLines.find((x) => x.id === "DF-CLM-0613-L1");
    if (l === undefined) throw new Error("seed");
    l.skuId = "sku-missing";
    expect(lineAnomalies(w, l.id).map((a) => [a.kind, a.message])).toEqual([["unknown_sku", "SKU sku-missing is not in the catalogue."]]);
    l.skuId = "sku-hc-mg1";
    l.promotionLineIds = [];
    expect(lineAnomalies(w, l.id).map((a) => a.kind)).toEqual(["not_in_plan", "unknown_sku"]);
  });
  it("ignores a repeat whose earlier claim was voided", () => {
    const w = buildSeedWorld();
    const c = w.claims.find((x) => x.id === "DN-PG-2244");
    if (c === undefined) throw new Error("seed");
    c.status = "void";
    expect(claimAnomalies(w, "DN-PG-2291")).toEqual([]);
  });
});

describe("anomalies on the new spine (T3.2-08, design §4)", () => {
  const act = (w: World, id: string) => w.promotions.find((p) => p.id === id) as TradeActivity;
  const line = (w: World, id: string) => w.promotionLines.find((l) => l.id === id) as PromotionLine & { tradeLine: NonNullable<PromotionLine["tradeLine"]> };
  const claimOn = (w: World, id: string, claim: Partial<PromotionLine["tradeLine"] extends infer T ? T extends { claim: infer C } ? C : never : never>) => {
    const l = line(w, id);
    l.tradeLine.claim = { ...l.tradeLine.claim, ...claim };
  };
  const settler = (w: World) => w.agentPolicies.find((p) => p.agent === "straight_through_settler");

  it("one on the S3 seed: 0145's free-goods line claims 96,000 against 94,500 incl. tax (the over-claim DSP-2026-030 disputes); the overnight lines stay clean", () => {
    const w = buildSeedWorld();
    expect(w.promotions.flatMap((p) => (p.tradeActivity === undefined ? [] : activityLineAnomalies(p as TradeActivity, w.promotionLines, w))).map((a) => [a.kind, a.activityLineId, a.amount])).toEqual([
      ["claim_above_amount_incl_tax", "PRM-2026-0145-L3", 1_500]
    ]);
    const overnight = ["DF-CLM-0612-L1", "DF-CLM-0613-L1", "SQ-DN-3307-L1", "SQ-DN-3307-L2", "DF-CLM-0614-L1", "DF-CLM-0615-L1", "DN-PG-2291-L1", "DN-PG-2291-L2", "DN-PG-2291-L3"];
    expect(overnight.flatMap((id) => deductionLineAnomalies(w, id))).toEqual([]);
  });
  it("claim above the line's amount incl. tax: a display store at 13,000 against 12,600; never on sell-out-paid price-off (D56)", () => {
    const w = buildSeedWorld();
    claimOn(w, "PRM-2026-0142-L4", { claimAmountGross: 13_000 });
    claimOn(w, "PRM-2026-0142-L1", { claimAmountGross: 99_400 });
    expect(activityLineAnomalies(act(w, "PRM-2026-0142"), w.promotionLines, w).map((a) => [a.kind, a.activityLineId, a.amount])).toEqual([["claim_above_amount_incl_tax", "PRM-2026-0142-L4", 400]]);
    const sellOut = buildSeedWorld();
    claimOn(sellOut, "PRM-2026-0142-L4", { claimAmountGross: 13_000 });
    act(sellOut, "PRM-2026-0142").tradeActivity.isSellOut = true;
    expect(activityLineAnomalies(act(sellOut, "PRM-2026-0142"), sellOut.promotionLines, sellOut)).toEqual([]);
  });
  it("claim above amount incl. tax on a deduction line: 0144's display claimed at 40,000 against 5 × 7,245 = 36,225", () => {
    const w = buildSeedWorld();
    Object.assign(w.claimLines.find((l) => l.id === "DF-CLM-0614-L1") as object, { claimedAmount: 40_000 });
    const a = deductionLineAnomalies(w, "DF-CLM-0614-L1").find((x) => x.kind === "claim_above_amount_incl_tax");
    expect(a?.amount).toBe(3_775);
  });
  it("proof before start: a proof dated 30 Jun on Summer Chill (start 1 Jul); not on 1 Jul", () => {
    const w = buildSeedWorld();
    claimOn(w, "PRM-2026-0142-L4", { claimAmountGross: 12_000, proofAt: "2026-06-30T10:00:00+04:00" });
    expect(activityLineAnomalies(act(w, "PRM-2026-0142"), w.promotionLines, w).map((a) => a.kind)).toEqual(["proof_before_start"]);
    claimOn(w, "PRM-2026-0142-L4", { proofAt: "2026-07-01T10:00:00+04:00", invoiceDate: "2026-07-02T00:00:00+04:00" });
    expect(activityLineAnomalies(act(w, "PRM-2026-0142"), w.promotionLines, w)).toEqual([]);
  });
  it("duplicate proof: the same photo reference on two display stores of an execution claim", () => {
    const w = buildSeedWorld();
    claimOn(w, "PRM-2026-0142-L4", { claimAmountGross: 12_000, proofRef: "IMG-0142-001.jpg" });
    claimOn(w, "PRM-2026-0142-L5", { claimAmountGross: 12_000, proofRef: "IMG-0142-001.jpg" });
    const found = activityLineAnomalies(act(w, "PRM-2026-0142"), w.promotionLines, w);
    expect(found.map((a) => [a.kind, a.activityLineId, a.relatedId])).toEqual([["duplicate_proof", "PRM-2026-0142-L4", "PRM-2026-0142-L5"], ["duplicate_proof", "PRM-2026-0142-L5", "PRM-2026-0142-L4"]]);
    claimOn(w, "PRM-2026-0142-L5", { proofRef: "IMG-0142-002.jpg" });
    expect(activityLineAnomalies(act(w, "PRM-2026-0142"), w.promotionLines, w)).toEqual([]);
  });
  it("already claimed through execution blocks the Settler (decision 28); a deduction claim with the same invoice no. does not", () => {
    const w = buildSeedWorld();
    claimOn(w, "PRM-2026-0147-L1", { customerInvoiceNo: "DF-0612-1", claimAmountGross: 48_300 });
    const found = deductionLineAnomalies(w, "DF-CLM-0612-L1");
    expect(found.map((a) => [a.kind, a.relatedLineId, a.amount])).toEqual([["already_claimed_execution", "PRM-2026-0147-L1", 48_300]]);
    const l = w.claimLines.find((x) => x.id === "DF-CLM-0612-L1");
    if (l === undefined || settler(w) === undefined) throw new Error("seed");
    expect(settleOrEscalate({ match: matchClaimLine(w, l.id), anomalies: found, undecidedAmount: 48_300, policy: settler(w) as NonNullable<ReturnType<typeof settler>> }).action).toBe("escalate");
    act(w, "PRM-2026-0147").tradeActivity.deduction.claimSource = "deduction";
    expect(deductionLineAnomalies(w, "DF-CLM-0612-L1")).toEqual([]);
    expect(undecidedAmount(l)).toBe(0);
  });
  it("already claimed through execution with another invoice no.: any execution claim on the activity blocks (decision 28)", () => {
    const w = buildSeedWorld();
    claimOn(w, "PRM-2026-0147-L2", { customerInvoiceNo: "INV-OTHER-2", claimAmountGross: 7_000 });
    const found = deductionLineAnomalies(w, "DF-CLM-0612-L1").filter((a) => a.kind === "already_claimed_execution");
    expect(found.map((a) => [a.relatedLineId, a.amount])).toEqual([["PRM-2026-0147-L2", 48_300]]);
    expect(found[0].message).toMatch(/already claimed through execution \(PRM-2026-0147-L2 carries a claim\)/);
  });
  it("over-claim on a deduction: links above its statement amount", () => {
    expect(overClaimOnDeduction("PRM-2026-0142", "DN-PG-2291", 468_200, [445_400, 30_000])).toMatchObject({ kind: "over_claim_on_deduction", amount: 7_200 });
    expect(overClaimOnDeduction("PRM-2026-0142", "DN-PG-2291", 468_200, [445_400])).toBeNull();
  });
  it("over-claim on a deduction is computed on its matched lines: DF-CLM-0612 with its statement lowered to 40,000 (48,300 matched)", () => {
    const w = buildSeedWorld();
    const c = w.claims.find((x) => x.id === "DF-CLM-0612");
    if (c?.deduction === undefined) throw new Error("seed");
    expect(deductionLineAnomalies(w, "DF-CLM-0612-L1").some((a) => a.kind === "over_claim_on_deduction")).toBe(false);
    c.deduction.statementAmount = 40_000;
    expect(deductionLineAnomalies(w, "DF-CLM-0612-L1").filter((a) => a.kind === "over_claim_on_deduction").map((a) => a.amount)).toEqual([8_300]);
  });
});
