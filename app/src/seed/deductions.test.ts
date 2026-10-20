// Seed slice S3: the 12 claims as PG Deductions, their line matches and decisions, the move of PRM-2026-0145 to finance
// review, the dispute routes and the portal claim (checklist §2.1, §2.2, §2.4, §2.5; D53, D55, D58, D63, D65).
import { describe, expect, it } from "vitest";
import { DEDUCTION_LIST_VALUES, PHASE_3_CLASSIFICATIONS, type TradeActivity } from "@/domain/types";
import {
  caughtBeforePayment, claimCycle, claimCycleFromDecisions, evidenceCoverage, evidenceCoverageInScope, inCockpitScope, LINKABLE_STAGES, matchDeduction, overClaimsByPartner, recordedMatchStatus
} from "@/domain/engines";
import { integrityErrors } from "./integrity";
import { applySliceS3, PORTAL_CLAIM_ID, S3_DEDUCTIONS, withPortalClaim } from "./sliceS3";
import { buildS3World as buildSeedWorld } from "./world";

// S3's own facts, on the S3 world (slice S4 adds two deductions in the Phase 4 claim loop on top, D124/D131).
const w = buildSeedWorld();
const OVERNIGHT = ["DN-PG-2291", "DF-CLM-0612", "DF-CLM-0613", "SQ-DN-3307", "DF-CLM-0614", "DF-CLM-0615"];

describe("seed slice S3: deductions", () => {
  it("is idempotent: applying the slice again to the S3 world changes nothing", () => {
    const again = buildSeedWorld();
    applySliceS3(again);
    expect(again).toEqual(w);
  });
  it("reads every claim as a deduction: six decided before the rebase at DED.DONE, the six overnight at DED.MATCH", () => {
    expect(w.claims.every((c) => c.deduction !== undefined)).toBe(true);
    expect(Object.fromEntries(w.claims.map((c) => [c.id, [c.deduction?.stageCode, c.deduction?.channel]]))).toEqual({
      "DF-CLM-0588": ["DED.DONE", "email"], "DN-PG-2187": ["DED.DONE", "email"], "DN-PG-2244": ["DED.DONE", "email"], "DF-CLM-0590": ["DED.DONE", "email"],
      "DN-PG-2263": ["DED.DONE", "email"], "SQ-DN-3290": ["DED.DONE", "whatsapp"], "DN-PG-2291": ["DED.MATCH", "statement"], "DF-CLM-0612": ["DED.MATCH", "email"],
      "DF-CLM-0613": ["DED.MATCH", "email"], "SQ-DN-3307": ["DED.MATCH", "whatsapp"], "DF-CLM-0614": ["DED.MATCH", "email"], "DF-CLM-0615": ["DED.MATCH", "email"]
    });
    expect(Object.keys(S3_DEDUCTIONS)).toEqual(w.claims.map((c) => c.id));
    expect(w.claims.every((c) => DEDUCTION_LIST_VALUES.channel[c.deduction?.channel ?? "manual"] !== undefined)).toBe(true);
  });
  it("DN-PG-2291 is Palmgate's statement deduction: 468,200 stated; 445,400 matched, 22,800 duplicate, nothing unmatched; not yet linked", () => {
    const d = w.claims.find((c) => c.id === "DN-PG-2291")?.deduction;
    expect(d).toMatchObject({
      statementReference: "DN-PG-2291", statementAmount: 468_200, settlementAccount: "STA-2001", matchedAmount: 445_400, duplicateAmount: 22_800, unmatchedAmount: 0,
      classification: null, linkedActivityIds: [], proposedActivityId: "PRM-2026-0142", preRebase: false, claimDocument: { id: "CD-DN-PG-2291", channel: "statement", documentName: "DN-PG-2291.pdf" }
    });
  });
  it("stores the amounts the matching engine computes, and the history's classification (Matched, D58)", () => {
    for (const id of OVERNIGHT) {
      const m = matchDeduction(w, id);
      const d = w.claims.find((c) => c.id === id)?.deduction;
      expect([d?.matchedAmount, d?.duplicateAmount, d?.unmatchedAmount], id).toEqual([m.matchedAmount, m.duplicateAmount, m.unmatchedAmount]);
    }
    expect(w.claims.filter((c) => c.deduction?.stageCode === "DED.DONE").map((c) => c.deduction?.classification)).toEqual(Array(6).fill("matched"));
    for (const c of w.claims) {
      const d = c.deduction;
      const lines = w.claimLines.filter((l) => l.claimId === c.id);
      expect((d?.matchedAmount ?? 0) + (d?.duplicateAmount ?? 0) + (d?.unmatchedAmount ?? 0), c.id).toBe(lines.reduce((a, l) => a + l.claimedAmount, 0));
    }
  });
  it("proposes each overnight link to an activity at a linkable stage, applies none (D55), and links the history to its activity", () => {
    for (const id of OVERNIGHT) {
      const d = w.claims.find((c) => c.id === id)?.deduction;
      const target = w.promotions.find((p) => p.id === d?.proposedActivityId)?.tradeActivity;
      expect(target !== undefined && LINKABLE_STAGES.includes(target.stageCode), id).toBe(true);
      expect(d?.linkedActivityIds, id).toEqual([]);
    }
    expect(w.claims.filter((c) => c.deduction?.stageCode === "DED.DONE").map((c) => [c.id, c.deduction?.linkedActivityIds])).toEqual([
      ["DF-CLM-0588", ["PRM-2026-0131"]], ["DN-PG-2187", ["PRM-2026-0133"]], ["DN-PG-2244", ["PRM-2026-0142"]], ["DF-CLM-0590", ["PRM-2026-0135"]], ["DN-PG-2263", ["PRM-2026-0137"]], ["SQ-DN-3290", ["PRM-2026-0145"]]
    ]);
  });
});

describe("seed slice S3: Phase 4 parts stay unused (checklist §4)", () => {
  it("writes no claim route, claimers, force-submit or claimed amount, and only Phase 3 classifications", () => {
    for (const c of w.claims) {
      expect([c.deduction?.claimRoute, c.deduction?.claimerIds, c.deduction?.forceSubmitted, c.deduction?.claimedAmount, c.deduction?.suspectedSalesUnitIds], c.id).toEqual([null, [], false, 0, []]);
      const k = c.deduction?.classification;
      expect(k === null || (k !== undefined && PHASE_3_CLASSIFICATIONS.includes(k)), c.id).toBe(true);
    }
  });
});

describe("seed slice S3: line matches and decisions of record", () => {
  it("marks every line Matched except DN-PG-2291-L5, the duplicate of DN-PG-2244-L1; invoice no. is the retailer's reference", () => {
    expect(w.claimLines.filter((l) => l.match?.matchStatus !== "matched").map((l) => [l.id, l.match?.matchStatus, l.match?.duplicateOfLineId])).toEqual([["DN-PG-2291-L5", "duplicate", "DN-PG-2244-L1"]]);
    expect(w.claimLines.every((l) => l.match?.invoiceNo === l.retailerRef)).toBe(true);
    expect(w.claimLines.every((l) => recordedMatchStatus(w, l) === l.match?.matchStatus)).toBe(true);
  });
  it("states the brand on every line, and every matched line's activity lines belong to its deduction's activity", () => {
    expect(w.claimLines.every((l) => l.match?.brandId !== null)).toBe(true);
    for (const l of w.claimLines) expect(w.promotionLines.filter((pl) => l.promotionLineIds.includes(pl.id)).every((pl) => pl.promotionId === l.promotionId), l.id).toBe(true);
  });
  it("records the Settler clearing 9 overnight lines for AED 486,000 at the old settlement times 02:05–02:13 (D55); L4 and L5 await a decision", () => {
    const cleared = w.claimLines.filter((l) => OVERNIGHT.includes(l.claimId) && l.match?.decidedBy?.kind === "agent");
    expect(cleared).toHaveLength(9);
    expect(cleared.reduce((a, l) => a + l.acceptedAmount, 0)).toBe(486_000);
    expect(new Set(cleared.map((l) => (l.match?.decidedBy?.kind === "agent" ? l.match.decidedBy.agent : null)))).toEqual(new Set(["straight_through_settler"]));
    expect([...new Set(cleared.map((l) => l.match?.decidedAt?.slice(11, 16)))].sort()).toEqual(["02:05", "02:07", "02:08", "02:10", "02:12", "02:13"]);
    expect(w.claimLines.filter((l) => l.match?.decidedAt === null).map((l) => l.id)).toEqual(["DN-PG-2291-L4", "DN-PG-2291-L5"]);
  });
});

describe("seed slice S3: PRM-2026-0145 at finance review", () => {
  const a = w.promotions.find((p) => p.id === "PRM-2026-0145") as TradeActivity;
  it("links SQ-DN-3290 (decided 22 Sep) and opens finance review at 12:05 with co-funding 60 snapshotted", () => {
    expect(a.tradeActivity).toMatchObject({ stageCode: "ACT.FIN", stageEnteredAt: "2026-09-22T12:05:00+04:00", cofundingInitial: 60 });
    expect(a.tradeActivity.deduction).toMatchObject({ claimSource: "deduction", deductionId: "SQ-DN-3290", statementAmount: 96_000, deductionClaimAmount: 96_000, deductionInvoiceNo: "SQ-3290-1" });
    expect(a.tradeActivity.finance).toMatchObject({ claimTotalGross: 96_000, claimBase: 91_428.57, claimTax: 4_571.43, principalOrigin: "foreign", financeDecision: [] });
    // The legacy pair agrees with ACT.FIN (services/legacyStage.ts); no screen reads it (D62/D95).
    expect([a.stage, a.status]).toEqual(["settle", "approved"]);
  });
  it("carries the deduction claim on its free-goods line; the open over-claim dispute (DSP-2026-030) keeps the review with the analyst", () => {
    const l3 = w.promotionLines.find((l) => l.id === "PRM-2026-0145-L3");
    expect(l3?.tradeLine?.claim).toMatchObject({ customerInvoiceNo: "SQ-3290-1", claimAmountGross: 96_000, proofRef: "SQ-DN-3290.jpg", proofStatus: "submitted" });
    expect(w.disputes.find((d) => d.id === "DSP-2026-030")).toMatchObject({ status: "raised", amount: 6_000 });
  });
});

describe("seed slice S3: the cockpit on deductions (N10, T3.2-09)", () => {
  it("keeps every pilot metric: claim cycle 4.2 days from the decisions of record, evidence 96.93%, caught 19,600", () => {
    expect([claimCycleFromDecisions(w).averageDays, claimCycle(w).averageDays]).toEqual([4.2, 4.2]);
    expect(claimCycleFromDecisions(w).openClaimIds).toEqual(["DN-PG-2291"]);
    expect([evidenceCoverageInScope(w).share, evidenceCoverage(w).share, caughtBeforePayment(w).caught]).toEqual([0.9693, 0.9693, 19_600]);
    expect(overClaimsByPartner(w)).toEqual([{ partnerId: "rp-palmgate", amount: 69_000 }, { partnerId: "rp-souqline", amount: 6_000 }, { partnerId: "rp-dunefresh", amount: 3_400 }]);
  });
});

describe("seed slice S3: the Palmgate portal claim (D65)", () => {
  const withPortal = withPortalClaim(w);
  const portal = withPortal.claims.find((c) => c.id === PORTAL_CLAIM_ID);
  it("arrives after the overnight window as a portal claim and waits at intake against no activity yet", () => {
    expect(portal?.receivedAt).toBe("2026-09-24T08:40:00+04:00");
    expect(portal?.deduction).toMatchObject({ stageCode: "DED.INTAKE", channel: "portal_claim", statementAmount: 51_800, linkedActivityIds: [], classification: null });
    expect(portal?.deduction?.claimDocument.uploadedBy).toEqual({ kind: "human", personId: "ps-faisal" });
    expect(integrityErrors(withPortal)).toEqual([]);
  });
  it("moves no cockpit metric: deductions at intake are out of cockpit scope", () => {
    expect(portal !== undefined && inCockpitScope(portal)).toBe(false);
    expect([claimCycleFromDecisions(withPortal).averageDays, evidenceCoverageInScope(withPortal).share]).toEqual([4.2, 0.9693]);
  });
  it("is kept out of the seed world until the deduction screens land (T3.4): the claim count stays 12", () => {
    expect(w.claims).toHaveLength(12);
  });
});
