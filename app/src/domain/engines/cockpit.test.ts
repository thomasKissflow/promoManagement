import { describe, expect, it } from "vitest";
import type { World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { caughtBeforePayment, claimCycle, claimCycleFromDecisions, evidenceCoverage, exceptionQueue, overClaimsByPartner, pilotMetrics, PILOT_TARGETS, reviewedBeforeNext, valueAtRisk } from "./cockpit";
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
  it("the cockpit's claim cycle reads the line decisions of record (T3.2-09): 4.2 days on the seed, the same claims as the legacy cycle", () => {
    const c = claimCycleFromDecisions(w);
    expect([c.averageDays, c.openClaimIds]).toEqual([4.2, ["DN-PG-2291"]]);
    expect(c.claims.map((x) => x.claimId).sort()).toEqual(claimCycle(w).claims.map((x) => x.claimId).sort());
  });
  it("a live clearing counts in the cockpit at once (no settlement is made since D98); the legacy cycle would leave the claim open", () => {
    const live = buildSeedWorld();
    for (const l of live.claimLines.filter((x) => x.claimId === "DN-PG-2291")) if (l.match !== undefined) l.match.decidedAt = "2026-09-24T12:00:00+04:00";
    expect(claimCycleFromDecisions(live).openClaimIds).toEqual([]);
    expect(claimCycle(live).openClaimIds).toEqual(["DN-PG-2291"]);
    expect(pilotMetrics(live, NOW).claimCycleDays).toBe(claimCycleFromDecisions(live).averageDays);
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
    // D113: the next cycle's approval is its last approval-phase decision of record, the principal's approval (until fix-B
    // the legacy authority time, 20 hours earlier). The share does not move: every review was final days before either.
    expect(r.due.map((d) => [d.nextId, d.nextApprovedAt])).toEqual([
      ["PRM-2026-0158", "2026-09-07T12:00:00+04:00"], ["PRM-2026-0152", "2026-08-23T12:00:00+04:00"], ["PRM-2026-0158", "2026-09-07T12:00:00+04:00"], ["PRM-2026-0161", "2026-09-08T12:00:00+04:00"]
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
  it("agrees with the Settler: a clean line above its value limit is an exception, with the Settler's reason", () => {
    const w2 = buildSeedWorld();
    // DN-PG-2291-L3 re-planned at AED 12.80 a case (10,500 planned cases): its 12,500 cases sold make AED 160,000, claimed in full and not yet decided.
    const plan = w2.promotionLines.find((l) => l.id === "PRM-2026-0142-L3");
    const line = w2.claimLines.find((l) => l.id === "DN-PG-2291-L3");
    if (plan === undefined || line === undefined) throw new Error("seed");
    Object.assign(plan, { unitRate: 12.8, plannedSpend: 134_400 });
    Object.assign(line, { claimedAmount: 160_000, acceptedAmount: 0 });
    expect(matchClaimLine(w2, line.id).checks).toEqual({ plan: "pass", evidence: "pass", erp: "pass", amount: "pass" });
    const queue = exceptionQueue(w2);
    expect(queue.map((x) => [x.claimLineId, x.valueAtRisk, x.confidence])).toEqual([["DN-PG-2291-L4", 36_000, 0.65], ["DN-PG-2291-L5", 22_800, 0.5], ["DN-PG-2291-L3", 0, 1]]);
    expect(queue[2]).toMatchObject({ reasons: ["AED 160,000 is above the AED 150,000 limit."], settlerReasons: ["AED 160,000 is above the AED 150,000 limit."] });
    expect(queue[0].settlerReasons).toEqual(["Confidence 0.65 is below 0.90.", "The evidence gate holds AED 36,000.", "AED 168,000 is above the AED 150,000 limit.", "The claimed amount is outside tolerance."]);
    const settler = w2.agentPolicies.find((p) => p.agent === "straight_through_settler");
    if (settler === undefined) throw new Error("seed");
    const roomier = { ...settler, values: { ...settler.values, valueLimit: 200_000 } };
    expect(exceptionQueue(w2, { settlerPolicy: roomier }).map((x) => x.claimLineId)).toEqual(["DN-PG-2291-L4", "DN-PG-2291-L5"]);
    expect(overClaimsByPartner(w2, {}, { settlerPolicy: roomier })[0]).toEqual({ partnerId: "rp-palmgate", amount: 69_000 });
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

describe("cockpit edges", () => {
  it("ignores a void claim's line disputes and conceded amounts in caught before payment", () => {
    const w = buildSeedWorld();
    const claim = w.claims.find((c) => c.id === "DN-PG-2291");
    const line = w.claimLines.find((l) => l.id === "DN-PG-2291-L5");
    const dispute = w.disputes.find((d) => d.id === "DSP-2026-030");
    if (claim === undefined || line === undefined || dispute === undefined) throw new Error("seed");
    w.claims.push({ ...structuredClone(claim), id: "PG-VOID-1", status: "void" });
    w.claimLines.push({ ...structuredClone(line), id: "PG-VOID-1-L1", claimId: "PG-VOID-1", recoveredAmount: 5_000, writtenOffAmount: 1_000 });
    w.disputes.push({ ...structuredClone(dispute), id: "DSP-VOID-1", claimId: "PG-VOID-1", claimLineId: "PG-VOID-1-L1", partnerId: "rp-palmgate", amount: 6_000 });
    expect(caughtBeforePayment(w)).toEqual({ caught: 19_600, recovered: 8_000, writtenOff: 3_400, disputeIds: ["DSP-2026-024", "DSP-2026-027", "DSP-2026-028", "DSP-2026-030"] });
  });
  it("does not count a proposal created on a promotion's last day as its next cycle (the last day is inside the window)", () => {
    const w = buildSeedWorld();
    const next = w.promotions.find((p) => p.id === "PRM-2026-0161");
    if (next === undefined) throw new Error("seed");
    next.createdAt = "2026-08-10T10:00:00+04:00";
    const r = reviewedBeforeNext(w, NOW);
    expect(r.due.map((d) => d.promotionId)).toEqual(["PRM-2026-0131", "PRM-2026-0133", "PRM-2026-0135"]);
    expect(r.share).toBe(1);
  });
  it("on an empty world: no claim cycle, evidence coverage 1 (nothing claimed, nothing held), nothing caught, nothing due", () => {
    // Current behaviour, documented: coverage reads 1 with nothing claimed. M13 (plan 2D) decides whether it becomes null.
    const w = buildSeedWorld() as unknown as Record<string, unknown>;
    for (const k of Object.keys(w)) if (Array.isArray(w[k])) w[k] = [];
    const empty = w as unknown as World;
    expect(pilotMetrics(empty, NOW)).toEqual({ claimCycleDays: null, evidenceCoverage: 1, caughtBeforePayment: 0, reviewedBeforeNext: null, recovered: 0 });
    expect([exceptionQueue(empty), overClaimsByPartner(empty), claimCycle(empty).openClaimIds]).toEqual([[], [], []]);
  });
});
