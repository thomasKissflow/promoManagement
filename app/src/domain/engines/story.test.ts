// Story reproduction: the 2C engines, run over the 2B seed world, give the numbers STORYLINE.md promises.
// Every value is what the engines compute; 2B Task 8b reconciled the seed with them (DECISIONS D18).
import { describe, expect, it } from "vitest";
import type { ClaimLine, Dispute, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import {
  authorityForPromotion, budgetGuardian, caughtBeforePayment, claimCycle, claimIntakeDecision, claimPackFigures, deadlineShepherd, envelopeWithPlan, evidenceChaser,
  evidenceCoverage, exceptionQueue, exceptionRecheck, executionStatus, forecastPromotion, fundsRiskForPromotion, geofenceCheck, learnReturns,
  lineAnomalies, matchClaim, matchClaimLine, overClaimsByPartner, predictBounce, readinessPosition, reallocationCandidates, reallocationEffect, reviewedBeforeNext,
  rulesVerdict, settleOrEscalate, upliftReview
} from "./index";

const NOW = "2026-09-24T09:00:00+04:00";
const OVERNIGHT = ["DN-PG-2291", "DF-CLM-0612", "DF-CLM-0613", "SQ-DN-3307", "DF-CLM-0614", "DF-CLM-0615"];

function find<T extends { id: string }>(xs: T[], id: string): T {
  const x = xs.find((y) => y.id === id);
  if (x === undefined) throw new Error(`missing ${id}`);
  return x;
}
const agentPolicy = (w: World, agent: string) => {
  const p = w.agentPolicies.find((x) => x.agent === agent);
  if (p === undefined) throw new Error(agent);
  return p;
};
const undecided = (l: ClaimLine) => l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount;

/** The world as the agents saw it at 22:00 the night before: the overnight claims read, nothing decided or settled. */
function beforeOvernight(): World {
  const w = buildSeedWorld();
  for (const l of w.claimLines.filter((x) => OVERNIGHT.includes(x.claimId))) Object.assign(l, { acceptedAmount: 0, disputedAmount: 0, recoveredAmount: 0, writtenOffAmount: 0 });
  w.settlements = w.settlements.filter((s) => !OVERNIGHT.includes(s.claimId));
  return w;
}

/** Acts 2–3 applied to the seed: 58,800 disputed; Palmgate concedes the duplicate and 2 stores; Motor City proven by Faisal's photo; 144,000 settled. */
function afterAct3(): World {
  const w = buildSeedWorld();
  Object.assign(find(w.claimLines, "DN-PG-2291-L4"), { acceptedAmount: 144_000, recoveredAmount: 24_000 });
  Object.assign(find(w.claimLines, "DN-PG-2291-L5"), { recoveredAmount: 22_800 });
  const mariam = { kind: "human" as const, personId: "ps-mariam" };
  const dispute = (id: string, claimLineId: string, amount: number, reason: Dispute["reason"], recovered: number, accepted: number): Dispute => ({
    id, claimId: "DN-PG-2291", claimLineId, claimPackId: null, partnerId: "rp-palmgate", principalId: null, amount, storeIds: [], reason, status: "resolved",
    raisedBy: mariam, raisedAt: "2026-09-24T10:00:00+04:00", slaDueAt: "2026-10-04T10:00:00+04:00", letterId: null, thread: [], outcome: { recovered, accepted, writtenOff: 0 }, resolvedAt: "2026-09-24T14:00:00+04:00"
  });
  w.disputes.push(dispute("DSP-2026-031", "DN-PG-2291-L4", 36_000, "missing_evidence", 24_000, 12_000), dispute("DSP-2026-032", "DN-PG-2291-L5", 22_800, "duplicate", 22_800, 0));
  const motorCity = find(w.stores, "st-pg-motor-city");
  const template = find(w.evidence, "EV-2026-0142-al-barsha");
  w.evidence.push({ ...structuredClone(template), id: "EV-N-0001", visitId: null, storeId: motorCity.id, capturedAt: "2026-08-12T10:00:00+04:00", capturedBy: { kind: "retailer", personId: "ps-faisal" }, lat: motorCity.lat, lng: motorCity.lng, geofence: "inside" });
  w.settlements.push({ id: "STL-2026-0324", claimId: "DN-PG-2291", allocations: [{ lineId: "DN-PG-2291-L4", amount: 144_000 }], amount: 144_000, approvedBy: mariam, approvedAt: "2026-09-24T15:00:00+04:00", status: "approved", erpPosting: "queued", creditNoteId: "CN-2026-0424" });
  return w;
}

describe("Thread 1 · Summer Chill in the money half", () => {
  it("Act 2: Claim Intake creates DN-PG-2291 alone; its 3 price-off lines settle straight through for AED 277,400", () => {
    const w = beforeOvernight();
    const dn = find(w.claims, "DN-PG-2291");
    const read = w.claimLines.filter((l) => l.claimId === dn.id).map((l) => l.claimedAmount);
    expect(claimIntakeDecision({ intakeConfidence: dn.intakeConfidence, promotionId: dn.promotionId, documentTotal: dn.documentTotal, lineAmounts: read, policy: agentPolicy(w, "claim_intake") })).toMatchObject({ action: "create", totalsDifference: 0 });
    expect([read.length, dn.documentTotal]).toEqual([5, 468_200]);
    const matches = matchClaim(w, "DN-PG-2291");
    const decisions = matches.map((m) => settleOrEscalate({ match: m, anomalies: lineAnomalies(w, m.claimLineId), undecidedAmount: undecided(find(w.claimLines, m.claimLineId)), policy: agentPolicy(w, "straight_through_settler") }));
    expect(decisions.map((d) => d.action)).toEqual(["settle", "settle", "settle", "escalate", "escalate"]);
    for (const m of matches.slice(0, 3)) expect(m.confidence).toBeGreaterThanOrEqual(0.9);
    expect(decisions.reduce((a, d) => a + d.amount, 0)).toBe(277_400);
  });
  it("Act 2: the evidence gate holds AED 36,000 for 3 stores and the duplicate of DN-PG-2244 is caught: AED 58,800 at risk", () => {
    const w = buildSeedWorld();
    const [, , , display, dup] = matchClaim(w, "DN-PG-2291");
    expect(display.gate.verifiedStoreIds).toHaveLength(11);
    expect(display.gate.blockedStoreIds.map((s) => find(w.stores, s).name)).toEqual(["Palmgate Silicon Oasis", "Palmgate Motor City", "Palmgate Al Qusais"]);
    expect([display.gate.heldAmount, display.calc.expectedAmount]).toEqual([36_000, 132_000]);
    expect(dup.duplicateOfLineId).toBe("DN-PG-2244-L1");
    expect(exceptionRecheck(w, "DN-PG-2291-L5", agentPolicy(w, "exception_worker"))).toMatchObject({ outcome: "escalated", duplicateOfLineId: "DN-PG-2244-L1" });
    const queue = exceptionQueue(w);
    expect(queue.map((x) => x.claimLineId)).toEqual(["DN-PG-2291-L4", "DN-PG-2291-L5"]);
    expect(queue.reduce((a, x) => a + x.valueAtRisk, 0)).toBe(58_800);
  });
  it("Act 1: the cockpit's four pilot metrics, computed from records (not the gallery's sample values)", () => {
    const w = buildSeedWorld();
    expect(claimCycle(w).averageDays).toBe(4.2);
    expect(evidenceCoverage(w).share).toBe(0.9693);
    expect(caughtBeforePayment(w).caught).toBe(19_600);
    expect(reviewedBeforeNext(w, NOW).share).toBe(0.75);
    expect(overClaimsByPartner(w)[0]).toEqual({ partnerId: "rp-palmgate", amount: 69_000 });
  });
  it("Act 1: overnight the Settler policy settles 9 lines for AED 486,000", () => {
    const w = beforeOvernight();
    const lines = w.claimLines.filter((l) => OVERNIGHT.includes(l.claimId) && !["DN-PG-2291-L4", "DN-PG-2291-L5"].includes(l.id));
    const decide = (l: ClaimLine) => settleOrEscalate({ match: matchClaimLine(w, l.id), anomalies: lineAnomalies(w, l.id), undecidedAmount: undecided(l), policy: agentPolicy(w, "straight_through_settler") });
    const settled = lines.filter((l) => decide(l).action === "settle");
    expect(lines).toHaveLength(9);
    expect(settled.map((l) => l.id)).toEqual(lines.map((l) => l.id));
    expect(settled.reduce((a, l) => a + l.claimedAmount, 0)).toBe(486_000);
  });
  it("Act 1: every seeded Settler run stores the confidence code computes: the lowest match confidence over the lines it settled", () => {
    const w = buildSeedWorld();
    const runs = w.agentRuns.filter((r) => r.agent === "straight_through_settler");
    expect(runs).toHaveLength(10);
    for (const r of runs) {
      const settled = new Set(r.recordsTouched.filter((t) => t.kind === "claimLine").map((t) => t.id));
      const claimIds = [...new Set(w.claimLines.filter((l) => settled.has(l.id)).map((l) => l.claimId))];
      expect(claimIds, r.id).toHaveLength(1);
      const confidences = matchClaim(w, claimIds[0]).filter((m) => settled.has(m.claimLineId)).map((m) => m.confidence);
      expect(confidences, r.id).toHaveLength(settled.size);
      expect(r.confidence, r.id).toBe(Math.min(...confidences));
    }
  });
  it("Act 3: once Palmgate concedes, caught before payment moves from 19,600 to 78,400 and recovered to 54,800", () => {
    const w = afterAct3();
    expect(caughtBeforePayment(w)).toMatchObject({ caught: 78_400, recovered: 54_800 });
    expect(claimCycle(w).openClaimIds).toEqual([]);
  });
  it("Act 4: the Summer Chill claim pack is AED 444,200 with 100% of settled spend evidenced", () => {
    const f = claimPackFigures(afterAct3(), "CP-2026-014");
    expect([f.amount, f.evidenceCoverage, f.meetsCoveragePolicy]).toEqual([444_200, 1, true]);
    expect(f.byMechanic).toEqual([{ mechanicId: "mech-price-off", amount: 300_200 }, { mechanicId: "mech-display", amount: 144_000 }]);
  });
  it("Act 5: the lift was real but uneven: +33.9% over a seasonal baseline, net of the 1L range and a dip; display beat price-off per dirham", () => {
    const r = upliftReview(buildSeedWorld(), "PRM-2026-0142");
    expect([r.upliftPct, r.cannibalisedSkuIds, r.cannibalisedUnits > 0, r.dipUnits > 0, r.netIncrementalUnits]).toEqual([0.3394, ["sku-hc-or1", "sku-hc-mg1"], true, true, 7_610.96]);
    const per = Object.fromEntries(r.byMechanic.map((m) => [m.mechanicId, m.casesPerThousand]));
    expect(per).toEqual({ "mech-price-off": 15.97, "mech-display": 21.35 });
  });
});

describe("Thread 2 · Ramadan Hydration 2027 in the front half", () => {
  const w = buildSeedWorld();
  const rh = find(w.promotions, "PRM-2027-0007");
  const env = envelopeWithPlan(rh, w.supportEnvelopes, w);

  it("Act 6: the plan takes Halden FY27 H1 from 1,720,000 to 2,330,000 of 2,400,000: 97%", () => {
    expect([env.committed, env.committedWithPreview, env.cap, Math.round(env.utilisationWithPreview * 100), env.tone]).toEqual([1_720_000, 2_330_000, 2_400_000, 97, "attention"]);
  });
  it("Act 6: the Budget Guardian warns and proposes moving 40K from the New Year flyer at Dunefresh, which keeps the envelope below 96%", () => {
    const d = budgetGuardian({ position: env, candidates: reallocationCandidates(w, rh.id, NOW), policy: agentPolicy(w, "budget_guardian") });
    expect([d.action, d.escalatedTo, d.proposal?.lineId, d.proposal?.amount]).toEqual(["warn", "finance", "PRM-2026-0158-L12", 40_000]);
    const moved = reallocationEffect(env, d.proposal?.amount ?? 0);
    expect(moved.committedAfter).toBe(2_290_000);
    expect(moved.utilisationAfter).toBeLessThan(0.96);
  });
  it("Act 6: the bounce predictor flags the 2 stores without targets; the forecast gives a range, its drivers and a pre-event P&L", () => {
    expect(predictBounce(w, rh.id).storesWithoutTargets).toEqual(["st-pg-al-ain", "st-pg-rak"]);
    const f = forecastPromotion(w, rh.id, { asOf: NOW });
    expect([f.baselineSource, f.drivers.season, f.drivers.lastCycle, f.incrementalUnits.low, f.incrementalUnits.high, f.roi.point]).toEqual(["last_year", 0.1469, 0.4638, 8_059.09, 12_526.23, -0.7241]);
    expect(learnReturns(w, rh.id, NOW).map((r) => [r.mechanicId, r.source])).toEqual([["mech-display", "comparable"], ["mech-price-off", "comparable"], ["mech-foc", "principal"]]);
  });
  it("Act 7: 610K at a strategic account needs the General Manager; Palmgate ran 18% above approved; the rules verdict is Approve with note", () => {
    const authority = authorityForPromotion(rh, w);
    expect([authority.requiredLevel, authority.approverTitle, authority.authorityRequired, authority.next]).toEqual([2, "General Manager", 1, "authority"]);
    const risk = fundsRiskForPromotion(w, rh.id);
    expect([risk.facts.requestInflationPct, risk.band]).toEqual([18, "medium"]);
    const fixed = structuredClone(w);
    const p = find(fixed.promotions, rh.id);
    Object.assign(p, { partnerCommitment: "14 gondola ends", proposalAgreedAt: "2026-09-24T11:00:00+04:00" });
    for (const l of fixed.promotionLines) if (l.promotionId === rh.id && l.mechanicId === "mech-display" && l.targetQty === null) l.targetQty = 600;
    expect(rulesVerdict({ envelope: env, risk, bounce: predictBounce(fixed, rh.id), authority, partnerName: "Palmgate" }).label).toBe("Approve with note");
  });
  it("Act 8: the Deadline Shepherd lists, reminds at T−1h and locks the window; 2 stores are short of ERP stock", () => {
    const pol = agentPolicy(w, "deadline_shepherd");
    expect(["2026-09-24T06:02:00+04:00", "2026-09-27T17:00:00+04:00", "2026-09-27T18:00:00+04:00"].map((t) => deadlineShepherd("PRM-2026-0153", w, t, pol).action)).toEqual(["list", "remind", "lock"]);
    expect(w.storeReadiness.filter((r) => r.promotionId === "PRM-2026-0153").map(readinessPosition).filter((r) => r.stockShortfall > 0)).toHaveLength(2);
  });
  it("Act 9: 12 of 14 stores verified, 1 price issue, 1 not yet visited; the Al Barsha photo is inside the geofence; Mirdif was nudged", () => {
    const hair = find(w.promotions, "PRM-2026-0149");
    expect(executionStatus(hair, w.evidence, w.storeVisits).text).toBe("12 of 14 stores verified; 1 price issue; 1 store not yet visited");
    expect(geofenceCheck(find(w.evidence, "EV-2026-0142-al-barsha"), find(w.stores, "st-pg-al-barsha"), w.policies[0].geofenceRadiusM).verdict).toBe("inside");
    expect(evidenceChaser(hair, w, "2026-09-24T06:00:00+04:00", agentPolicy(w, "evidence_chaser")).stores.map((s) => [s.storeId, s.action])).toEqual([["st-pg-mirdif", "nudge"]]);
  });
});
