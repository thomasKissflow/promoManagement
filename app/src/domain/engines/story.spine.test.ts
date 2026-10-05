// Thread 1 on the new spine (rebase Phase 3, T3.2-03): the binding story numbers N1–N11 computed by the Phase 3 engines
// from the S3 world, Act 1 to Act 4. The legacy Thread 1 in story.test.ts stays until T3.4 rebuilds its screens; Thread 2
// (Acts 6–8) and N12 (Acts 5 and 9) are unchanged and asserted there.
import { describe, expect, it } from "vitest";
import type { Dispute, PostingSetFields, TradeActivity, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import {
  acceptanceAtErp, caughtBeforePayment, claimCycleFromDecisions, claimTotals, concededStoreIds, deductionLineAnomalies, deductionLinkPatch, linkedClaimPatch, exceptionQueue, financeDecisionFor, financeRouting, fundPosition, lineClaimFrom,
  matchClaimLine, matchDeduction, nextPostingRound, pilotMetrics, postedRoundFigures, postingSetFrom, previewRound, settleOrEscalate, settlerMayCompleteFinanceReview, undecidedAmount, type FinanceLineFacts
} from "./index";

const OVERNIGHT = ["DN-PG-2291", "DF-CLM-0612", "DF-CLM-0613", "SQ-DN-3307", "DF-CLM-0614", "DF-CLM-0615"];
const SC = "PRM-2026-0142";

function find<T extends { id: string }>(xs: T[], id: string): T {
  const x = xs.find((y) => y.id === id);
  if (x === undefined) throw new Error(`missing ${id}`);
  return x;
}
const settlerPolicy = (w: World) => {
  const p = w.agentPolicies.find((x) => x.agent === "straight_through_settler");
  if (p === undefined) throw new Error("no Settler policy");
  return p;
};

/** 22:00 the night before: the overnight deductions read, nothing cleared, the old overnight settlements not yet made. */
function beforeOvernight(): World {
  const w = buildSeedWorld();
  for (const l of w.claimLines.filter((x) => OVERNIGHT.includes(x.claimId))) {
    Object.assign(l, { acceptedAmount: 0, disputedAmount: 0, recoveredAmount: 0, writtenOffAmount: 0 });
    if (l.match !== undefined) Object.assign(l.match, { decidedBy: null, decidedAt: null });
  }
  w.settlements = w.settlements.filter((s) => s.claimId === null || !OVERNIGHT.includes(s.claimId));
  return w;
}

/** Act 2 live: the analyst links DN-PG-2291 to Summer Chill (M1 in the one-account demo); it moves to finance review. */
function afterLink(w: World): World {
  const sc = find(w.promotions, SC) as TradeActivity;
  const lines = w.promotionLines.filter((l) => l.promotionId === SC);
  const matched = w.claimLines.filter((l) => ["DN-PG-2244", "DN-PG-2291"].includes(l.claimId) && l.match?.matchStatus === "matched");
  const p = deductionLinkPatch({ activity: sc, activityLines: lines, deduction: { id: "DN-PG-2291", statementReference: "DN-PG-2291", statementAmount: 468_200, documentName: "DN-PG-2291.pdf" }, matchedLines: matched });
  for (const l of lines) if (l.tradeLine !== undefined && p.lineClaims[l.id] !== undefined) l.tradeLine.claim = p.lineClaims[l.id];
  sc.tradeActivity = { ...sc.tradeActivity, stageCode: "ACT.FIN", cofundingInitial: 60, deduction: p.deduction, finance: { ...sc.tradeActivity.finance, claimTotalGross: p.totals.gross, claimBase: p.totals.base, claimTax: p.totals.tax } };
  const d = find(w.claims, "DN-PG-2291").deduction;
  if (d !== undefined) Object.assign(d, { linkedActivityIds: [SC], linkedAt: "2026-09-24T09:40:00+04:00", classification: "matched", stageCode: "DED.CLOSE", closeOutcome: "dispute" });
  return w;
}

/** Act 3: Palmgate concedes Silicon Oasis, Al Qusais and the duplicate; Motor City is proven by the retailer's photo; 144,000 accepted. */
function afterAct3(): World {
  const w = afterLink(buildSeedWorld());
  const mariam = { kind: "human" as const, personId: "ps-mariam" };
  Object.assign(find(w.claimLines, "DN-PG-2291-L4"), { acceptedAmount: 144_000, recoveredAmount: 24_000 });
  Object.assign(find(w.claimLines, "DN-PG-2291-L5"), { recoveredAmount: 22_800 });
  for (const id of ["DN-PG-2291-L4", "DN-PG-2291-L5"]) Object.assign(find(w.claimLines, id).match ?? {}, { decidedBy: mariam, decidedAt: "2026-09-24T14:00:00+04:00" });
  const motorCity = find(w.stores, "st-pg-motor-city");
  w.evidence.push({ ...structuredClone(find(w.evidence, "EV-2026-0142-al-barsha")), id: "EV-N-0001", visitId: null, storeId: motorCity.id, capturedAt: "2026-08-12T10:00:00+04:00", capturedBy: { kind: "retailer", personId: "ps-faisal" }, lat: motorCity.lat, lng: motorCity.lng, geofence: "inside" });
  const faisal = { kind: "human" as const, personId: "ps-faisal" };
  const dispute = (id: string, claimLineId: string, amount: number, reason: Dispute["reason"], recovered: number, accepted: number, storeIds: string[], thread: Dispute["thread"]): Dispute => ({
    id, claimId: "DN-PG-2291", claimLineId, claimPackId: null, partnerId: "rp-palmgate", principalId: null, amount, storeIds, reason, status: "resolved",
    raisedBy: mariam, raisedAt: "2026-09-24T10:00:00+04:00", slaDueAt: "2026-10-04T10:00:00+04:00", letterId: null, thread, outcome: { recovered, accepted, writtenOff: 0 }, resolvedAt: "2026-09-24T14:00:00+04:00"
  });
  // Faisal answers Motor City with a photo and concedes the other two stores (Act 3).
  const answer = [{ at: "2026-09-24T12:00:00+04:00", actor: faisal, body: "Photo from our staff for Palmgate Motor City.", evidenceId: "EV-N-0001" }];
  w.disputes.push(
    dispute("DSP-2026-031", "DN-PG-2291-L4", 36_000, "missing_evidence", 24_000, 12_000, ["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"], answer),
    dispute("DSP-2026-032", "DN-PG-2291-L5", 22_800, "duplicate", 22_800, 0, [], [])
  );
  // The line claims follow the concessions through the function the services call when the dispute resolves (D88).
  const sc = find(w.promotions, SC) as TradeActivity;
  expect(concededStoreIds(w, "DN-PG-2291-L4")).toEqual(["st-pg-al-qusais", "st-pg-silicon-oasis"]);
  const p = linkedClaimPatch(w, sc, { id: "DN-PG-2291", statementReference: "DN-PG-2291", statementAmount: 468_200, documentName: "DN-PG-2291.pdf" });
  for (const l of w.promotionLines.filter((x) => x.promotionId === SC)) if (l.tradeLine !== undefined && p.lineClaims[l.id] !== undefined) l.tradeLine.claim = p.lineClaims[l.id];
  return w;
}

/** Round 2 posted at posting approval (a human Commercial Finance approver, D29). */
function postRound2(w: World): PostingSetFields {
  const sc = find(w.promotions, SC) as TradeActivity;
  const lines = w.promotionLines.filter((l) => l.promotionId === SC);
  const roundLines = ["DN-PG-2291-L1", "DN-PG-2291-L2", "DN-PG-2291-L3", "DN-PG-2291-L4"].map((id) => ({ lineId: id, gross: find(w.claimLines, id).acceptedAmount, activityLineIds: find(w.claimLines, id).promotionLineIds }));
  const next = nextPostingRound(w.settlements.map((s) => s.postingSet as PostingSetFields), SC);
  const preview = previewRound(sc, roundLines, lines, w, fundPosition(sc, w));
  const set = postingSetFrom(preview, { setId: "STL-2026-0324", activity: sc, ...next, parkStatus: "posted", creditNoteId: "CN-2026-0424", preRebase: false, parkedAt: "2026-09-24T15:00:00+04:00", postedAt: "2026-09-24T15:10:00+04:00", postedById: "ps-arjun", customerAccount: "STA-2001" });
  w.settlements.push({ id: "STL-2026-0324", claimId: "DN-PG-2291", allocations: roundLines.map((l) => ({ lineId: l.lineId, amount: l.gross })), amount: set.totalGross, approvedBy: { kind: "human", personId: "ps-arjun" }, approvedAt: "2026-09-24T15:10:00+04:00", status: "posted", erpPosting: "posted", creditNoteId: "CN-2026-0424", postingSet: set });
  return set;
}

describe("Thread 1 on the new spine · Summer Chill in the money half", () => {
  it("Act 1 (N9): Claim Intake read 6 deductions overnight; the Settler cleared 9 lines for AED 486,000; 2 lines went to the exception queue", () => {
    const w = beforeOvernight();
    const lines = w.claimLines.filter((l) => OVERNIGHT.includes(l.claimId));
    const decisions = lines.map((l) => settleOrEscalate({ match: matchClaimLine(w, l.id), anomalies: deductionLineAnomalies(w, l.id), undecidedAmount: undecidedAmount(l), policy: settlerPolicy(w) }));
    const cleared = decisions.filter((d) => d.action === "settle");
    expect([cleared.length, cleared.reduce((a, d) => a + d.amount, 0)]).toEqual([9, 486_000]);
    expect(decisions.filter((d) => d.action === "escalate").map((d) => d.claimLineId)).toEqual(["DN-PG-2291-L4", "DN-PG-2291-L5"]);
    const seeded = buildSeedWorld();
    expect(seeded.claims.filter((c) => OVERNIGHT.includes(c.id)).every((c) => c.deduction?.claimDocument.uploadedBy.kind === "agent")).toBe(true);
    expect(exceptionQueue(seeded).reduce((a, x) => a + x.valueAtRisk, 0)).toBe(58_800);
  });
  it("Act 2 (N1–N5): DN-PG-2291 states AED 468,200; L1–L3 match at 1.00 and clear 277,400; the gate holds 36,000 for 3 stores; 22,800 is the duplicate", () => {
    const w = beforeOvernight();
    const dn = find(w.claims, "DN-PG-2291");
    expect([dn.deduction?.channel, dn.deduction?.statementAmount, dn.documentTotal]).toEqual(["statement", 468_200, 468_200]);
    const m = matchDeduction(w, "DN-PG-2291");
    expect(m.lines.map((l) => l.status)).toEqual(["matched", "matched", "matched", "matched", "duplicate"]);
    expect(m.lines.slice(0, 3).map((l) => l.confidence)).toEqual([1, 1, 1]);
    const decisions = m.lines.map((l) => settleOrEscalate({ match: matchClaimLine(w, l.claimLineId), anomalies: deductionLineAnomalies(w, l.claimLineId), undecidedAmount: undecidedAmount(find(w.claimLines, l.claimLineId)), policy: settlerPolicy(w) }));
    expect(decisions.filter((d) => d.action === "settle").reduce((a, d) => a + d.amount, 0)).toBe(277_400);
    const gate = m.lines[3].match?.gate;
    expect([gate?.heldAmount, gate?.blockedStoreIds.map((s) => find(w.stores, s).name)]).toEqual([36_000, ["Palmgate Silicon Oasis", "Palmgate Motor City", "Palmgate Al Qusais"]]);
    expect([m.duplicateAmount, m.lines[4].duplicateOfLineId]).toEqual([22_800, "DN-PG-2244-L1"]);
    expect((gate?.heldAmount ?? 0) + m.duplicateAmount).toBe(58_800);
  });
  it("Act 2: the link moves Summer Chill to finance review with 468,200 claimed; the decision is Insufficient proof + Send to posting, and the Settler may not complete it", () => {
    const w = afterLink(buildSeedWorld());
    const sc = find(w.promotions, SC) as TradeActivity;
    expect([sc.tradeActivity.stageCode, sc.tradeActivity.deduction.claimSource, sc.tradeActivity.deduction.deductionClaimAmount, sc.tradeActivity.finance.claimTotalGross]).toEqual(["ACT.FIN", "deduction", 468_200, 468_200]);
    const facts: FinanceLineFacts[] = w.claimLines.filter((l) => l.claimId === "DN-PG-2291").map((l) => {
      const undecided = undecidedAmount(l);
      return { lineId: l.id, claimed: l.claimedAmount, accepted: l.acceptedAmount, held: undecided > 0 ? Math.min(undecided, matchClaimLine(w, l.id).gate.heldAmount) : 0, disputed: 0, duplicate: l.match?.matchStatus === "duplicate", claimChange: false, anomaly: false };
    });
    const decision = financeDecisionFor({ lines: facts });
    expect(decision).toEqual(["insufficient_proof", "send_to_posting"]);
    expect(financeRouting(decision)).toEqual({ arms: ["ACT.FIN_PROOF"], afterJoin: "ACT.POST_APPR" });
    expect(settlerMayCompleteFinanceReview({ stageCode: "ACT.FIN", lines: facts, confidences: [1, 1, 1, 0.65, 0], minConfidence: 0.9, valueLimit: 150_000, settings: w.policySettings }).mayComplete).toBe(false);
  });
  it("Act 3 (N6, N7, N10): 46,800 recovered, 12,000 accepted; caught before payment 19,600 → 78,400, recovered 54,800; DN-PG-2291 decided", () => {
    const w = afterAct3();
    const dsp = w.disputes.filter((d) => ["DSP-2026-031", "DSP-2026-032"].includes(d.id));
    expect([dsp.reduce((a, d) => a + (d.outcome?.recovered ?? 0), 0), dsp.reduce((a, d) => a + (d.outcome?.accepted ?? 0), 0)]).toEqual([46_800, 12_000]);
    expect([caughtBeforePayment(buildSeedWorld()).caught, caughtBeforePayment(w).caught, caughtBeforePayment(w).recovered]).toEqual([19_600, 78_400, 54_800]);
    expect(claimCycleFromDecisions(w).openClaimIds).toEqual([]);
    // The cockpit reads this cycle (fix-1): DN-PG-2291 decided in Act 3 joins the 11 claims of the seed.
    expect([claimCycleFromDecisions(buildSeedWorld()).averageDays, claimCycleFromDecisions(w).claims.length, pilotMetrics(w, "2026-09-24T15:00:00+04:00").claimCycleDays]).toEqual([4.2, 12, claimCycleFromDecisions(w).averageDays]);
  });
  it("Act 3 (N11): posting approval parks and posts Round 2 attempt 2, gross 421,400: credit note, fund draw 216,720, distributor share 160,533.34, margin 24,080", () => {
    const w = afterAct3();
    const set = postRound2(w);
    expect([set.round, set.attempt, set.totalGross, set.fundCheck, set.recoveryMethod, set.idempotencyKey]).toEqual([2, 2, 421_400, "yes", "fund_draw", "PRM-2026-0142:R2:A2:post"]);
    expect(set.lines.map((l) => [l.document, l.amountBase, l.taxAmount, l.amountGross])).toEqual([
      ["customer_credit_note", 401_333.34, 20_066.66, 421_400], ["principal_fund_draw", 216_720, 0, 216_720], ["distributor_share", 160_533.34, 0, 160_533.34], ["margin_adjustment", 24_080, 0, 24_080]
    ]);
    // The line claims: Orange 99,400; Lemon Mint 100,800 (22,800 + 78,000); Apple 100,000; 12 stores × 12,000; 2 conceded stores 0.
    const claims = w.promotionLines.filter((l) => l.promotionId === SC).map((l) => l.tradeLine?.claim ?? lineClaimFrom(0, 0));
    expect(claims.slice(0, 3).map((c) => c.claimAmountGross)).toEqual([99_400, 100_800, 100_000]);
    expect(claims.slice(3).map((c) => c.claimAmountGross).filter((g) => g === 12_000)).toHaveLength(12);
    expect(claimTotals(claims).gross).toBe(444_200);
  });
  it("Act 4 (N8): the claim pack sums the posted rounds: 22,800 + 421,400 = AED 444,200, price-off 300,200, display 144,000, 100% evidenced", () => {
    const w = afterAct3();
    postRound2(w);
    const f = postedRoundFigures(w, "CP-2026-014");
    expect([f.amount, f.evidenceCoverage, f.meetsCoveragePolicy]).toEqual([444_200, 1, true]);
    expect(f.byMechanic).toEqual([{ mechanicId: "mech-price-off", amount: 300_200 }, { mechanicId: "mech-display", amount: 144_000 }]);
  });
  it("Act 4: principal acceptance runs for Halden (60% co-funding, workspace), with the dispute approvers written at ERP", () => {
    const w = afterAct3();
    const a = acceptanceAtErp(find(w.promotions, SC) as TradeActivity, w, "2026-09-25T10:00:00+04:00");
    expect([a.required, a.disputeApproverIds, a.disputeExtraApproverIds]).toEqual([true, ["ps-nadia"], ["ps-tariq"]]);
  });
});
