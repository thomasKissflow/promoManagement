import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { disputeRate, FUNDS_RISK_WEIGHTS, fundsRiskForPromotion, fundsRiskScore, requestHistory, riskBand } from "./fundsRisk";

describe("fundsRiskScore", () => {
  it("weights inflation 0.4, headroom 0.4, disputes 0.2 and saturates each component", () => {
    expect(FUNDS_RISK_WEIGHTS.inflation + FUNDS_RISK_WEIGHTS.headroom + FUNDS_RISK_WEIGHTS.disputes).toBeCloseTo(1, 10);
    expect(fundsRiskScore({ requestInflation: 0, utilisationAfter: 0.8, disputeRate: 0 }).score).toBe(0);
    expect(fundsRiskScore({ requestInflation: 0.6, utilisationAfter: 1.2, disputeRate: 0.3 })).toMatchObject({ score: 100, band: "high", components: { inflation: 1, headroom: 1, disputes: 1 } });
    expect(fundsRiskScore({ requestInflation: 0.25, utilisationAfter: 0.9, disputeRate: 0.05 })).toMatchObject({ score: 50, components: { inflation: 0.5, headroom: 0.5, disputes: 0.5 } });
  });
  it("bands at 34 and 67", () => {
    expect([riskBand(33), riskBand(34), riskBand(66), riskBand(67)]).toEqual(["low", "medium", "medium", "high"]);
  });
});

describe("funds risk on the seed", () => {
  const w = buildSeedWorld();
  it("finds Palmgate requests ran 18% above approved (2,513,400 ÷ 2,130,000)", () => {
    const h = requestHistory(w, "rp-palmgate", "PRM-2027-0007");
    expect([h.requested, h.approved]).toEqual([2_513_400, 2_130_000]);
    expect(h.ratio).toBeCloseTo(1.18, 10);
  });
  it("finds Palmgate's line disputes are 1.2% of what it claimed (10,200 of 842,450)", () => {
    const d = disputeRate(w, "rp-palmgate");
    expect([d.disputed, d.claimed]).toEqual([10_200, 842_450]);
    expect(d.rate).toBeCloseTo(0.0121, 4);
  });
  it("reads no inflation for a partner with no request history", () => {
    expect(requestHistory(w, "rp-unknown")).toEqual({ requested: 0, approved: 0, ratio: 1, promotionIds: [] });
    const w2 = buildSeedWorld();
    for (const p of w2.promotions) if (p.partnerId === "rp-palmgate" && p.id !== "PRM-2027-0007") p.requestedSpend = null;
    expect(requestHistory(w2, "rp-palmgate", "PRM-2027-0007").promotionIds).toEqual([]);
    expect(fundsRiskForPromotion(w2, "PRM-2027-0007")).toMatchObject({ score: 37, band: "medium", components: { inflation: 0 }, facts: { requestInflationPct: 0 } });
  });
  it("scores Ramadan Hydration 51 of 100 (medium) with the facts the AI line quotes", () => {
    expect(fundsRiskForPromotion(w, "PRM-2027-0007")).toEqual({ score: 51, band: "medium", components: { inflation: 0.36, headroom: 0.8542, disputes: 0.1211 }, facts: { requestInflationPct: 18, utilisationAfterPct: 97, disputeRatePct: 1 } });
  });
});
