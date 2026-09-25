import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { caughtBeforePayment, claimCycle, evidenceCoverage, exceptionQueue, overClaimsByPartner, pilotMetrics, PILOT_TARGETS, reviewedBeforeNext, valueAtRisk } from "./cockpit";
import { matchClaimLine } from "./matching";

const NOW = "2026-09-24T09:00:00+04:00";

describe("pilot metrics on the design-instant seed", () => {
  const w = buildSeedWorld();
  it("claim cycle: 4.2 days on average over the 11 fully decided claims; DN-PG-2291 is still open", () => {
    const c = claimCycle(w);
    expect(c.averageDays).toBe(4.2);
    expect(c.openClaimIds).toEqual(["DN-PG-2291"]);
    expect(c.claims.find((x) => x.claimId === "DN-PG-2187")?.days).toBe(14.04);
    expect(c.claims.find((x) => x.claimId === "DF-CLM-0615")?.days).toBe(0.08);
  });
  it("spend with evidence: 96.93% of AED 1,431,050 claimed, AED 44,000 held by the gate", () => {
    expect(evidenceCoverage(w)).toEqual({ share: 0.9693, claimed: 1_431_050, proven: 1_387_050, held: 44_000 });
  });
  it("disputed value caught before payment: AED 19,600 across four line disputes; AED 8,000 recovered", () => {
    expect(caughtBeforePayment(w)).toEqual({ caught: 19_600, recovered: 8_000, writtenOff: 3_400, disputeIds: ["DSP-2026-024", "DSP-2026-027", "DSP-2026-028", "DSP-2026-030"] });
  });
  it("reviewed before the next cycle: 3 of 4 due (75%); only Summer Bars Sampling's review was not final in time", () => {
    const r = reviewedBeforeNext(w, NOW);
    expect(r.share).toBe(0.75);
    expect(r.due.map((d) => [d.promotionId, d.nextId, d.inTime])).toEqual([
      ["PRM-2026-0131", "PRM-2026-0158", true],
      ["PRM-2026-0133", "PRM-2026-0152", true],
      ["PRM-2026-0135", "PRM-2026-0158", true],
      ["PRM-2026-0137", "PRM-2026-0161", false]
    ]);
  });
  it("puts the four numbers together with their targets", () => {
    expect(pilotMetrics(w, NOW)).toEqual({ claimCycleDays: 4.2, evidenceCoverage: 0.9693, caughtBeforePayment: 19_600, reviewedBeforeNext: 0.75, recovered: 8_000 });
    expect(PILOT_TARGETS).toEqual({ claimCycleDays: 5, evidenceCoverage: 1, reviewedBeforeNext: 0.8 });
  });
});

describe("exceptions and over-claims", () => {
  const w = buildSeedWorld();
  it("ranks the exception queue by value at risk: display AED 36,000, duplicate AED 22,800", () => {
    expect(exceptionQueue(w).map((x) => [x.claimLineId, x.valueAtRisk, x.confidence])).toEqual([["DN-PG-2291-L4", 36_000, 0.65], ["DN-PG-2291-L5", 22_800, 0.5]]);
  });
  it("caps value at risk at what is still undecided", () => {
    const m = matchClaimLine(w, "DN-PG-2291-L4");
    expect(valueAtRisk(m, [], 168_000)).toBe(36_000);
    expect(valueAtRisk(m, [50_000], 40_000)).toBe(40_000);
  });
  it("shows Palmgate over-claimed most: AED 69,000 caught or at risk", () => {
    expect(overClaimsByPartner(w)).toEqual([{ partnerId: "rp-palmgate", amount: 69_000 }, { partnerId: "rp-souqline", amount: 6_000 }, { partnerId: "rp-dunefresh", amount: 3_400 }]);
    expect(overClaimsByPartner(w, { from: "2026-09-01T00:00:00+04:00" })).toEqual([{ partnerId: "rp-palmgate", amount: 58_800 }, { partnerId: "rp-souqline", amount: 6_000 }, { partnerId: "rp-dunefresh", amount: 0 }]);
  });
});
