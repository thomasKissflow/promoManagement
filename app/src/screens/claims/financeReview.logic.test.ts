import { describe, expect, it } from "vitest";
import type { TradeActivity } from "@/domain/types";
import { act2, freshServices, link0144, mariam, SC } from "../shared/flows.testkit";
import { branchPreview, changeWhichOf, decisionFromOutcomes, financeQueue, financeReviewView, linkItems, openArms } from "./financeReview.logic";

const ME = "ps-mariam";
const act = (w: { promotions: unknown[] }, id: string) => (w.promotions as TradeActivity[]).find((p) => p.id === id) as TradeActivity;

describe("financeReviewView · the finance review desk on the seed", () => {
  it("queues 0145 at finance review (seeded) and the six proposed links, the largest first", () => {
    const w = freshServices().debugWorld();
    const v = financeReviewView(w, undefined, ME);
    expect(v.queue.atReview.map((i) => [i.id, i.claimed, i.accepted, i.disputed, i.settlerMay])).toEqual([["PRM-2026-0145", 96_000, 90_000, 6_000, false]]);
    expect(v.queue.inRework).toEqual([]);
    expect(v.queue.toLink.map((l) => [l.deductionId, l.activityId, l.matchedAmount, l.mode])).toEqual([
      ["DN-PG-2291", SC, 445_400, "proposed"], ["SQ-DN-3307", "PRM-2026-0145", 54_400, "proposed"], ["DF-CLM-0612", "PRM-2026-0147", 48_300, "proposed"], ["DF-CLM-0615", "PRM-2026-0147", 40_800, "proposed"],
      ["DF-CLM-0614", "PRM-2026-0144", 34_500, "proposed"], ["DF-CLM-0613", "PRM-2026-0144", 30_600, "proposed"]
    ]);
    expect(v.queue.toLink[0].channel).toBe("Statement deduction");
    const s = v.selected;
    expect(s?.activity.id).toBe("PRM-2026-0145");
    expect(s?.atReview).toBe(true);
    expect(s?.suggested).toEqual(["send_to_posting"]);
    // Everything accepted on SQ-DN-3290 posted in Round 1 (pre-rebase): nothing is open for a round yet.
    expect(s?.preview).toBeNull();
    expect(s?.settler.reasons).toEqual(["Line SQ-DN-3290-L1 has AED 6,000 in an open dispute.", "Line SQ-DN-3290-L1 has an anomaly.", "Line SQ-DN-3290-L1: confidence 0.80 is below 0.90."]);
    expect(s?.links.map((l) => l.deductionId)).toEqual(["SQ-DN-3307"]);
    expect(s?.acting).toMatchObject({ personId: "ps-mariam", self: true, holds: "Claims Analyst" });
  });

  it("story-04: after Act 2 the line decisions suggest Insufficient proof + Send to posting for Summer Chill: 36,000 of the 58,800 disputed is for missing proof (three stores)", async () => {
    const svc = freshServices();
    await act2(svc);
    const s = financeReviewView(svc.debugWorld(), SC, ME).selected;
    expect(s?.suggested).toEqual(["insufficient_proof", "send_to_posting"]);
    expect(s?.totals).toMatchObject({ held: 0, disputed: 58_800, proofDisputed: 36_000 });
  });

  it("0145 after SQ-DN-3307 links: a 54,400 round with all four documents (Halden, foreign, fund check Yes)", async () => {
    const svc = freshServices();
    await svc.claims.linkDeduction("SQ-DN-3307", { by: mariam, activityId: "PRM-2026-0145" });
    const s = financeReviewView(svc.debugWorld(), "PRM-2026-0145", ME).selected;
    expect(s?.totals).toMatchObject({ claimed: 150_400, accepted: 144_400, disputed: 6_000 });
    expect(s?.preview).toMatchObject({ gross: 54_400, lineCount: 2, fundCheck: "Yes", method: "Fund draw", origin: "Foreign", omitted: null });
    expect(s?.preview?.documents.map((d) => [d.kind, d.amount])).toEqual([
      ["customer_credit_note", 54_400], ["principal_fund_draw", 29_531.43], ["distributor_share", 20_723.81], ["margin_adjustment", 1_554.29]
    ]);
  });

  it("0144 after both links: two documents (65,100 each), the zero ones said out loud; the Settler may complete", async () => {
    const svc = freshServices();
    await link0144(svc);
    const v = financeReviewView(svc.debugWorld(), "PRM-2026-0144", ME);
    expect(v.stats).toMatchObject({ atReview: 2, settlerMay: 1, toLink: 4 });
    expect(v.selected?.preview?.documents.map((d) => [d.label, d.amount, d.tax])).toEqual([["Customer credit note", 65_100, 3_100], ["Principal debit note", 65_100, 3_100]]);
    expect(v.selected?.preview?.omitted).toBe("Distributor share and margin adjustment are zero: not posted.");
    expect(v.selected?.settler.mayComplete).toBe(true);
  });
});

describe("the decision · four outcomes, five values, the branches and the comments rule (D57)", () => {
  it("maps the outcomes to Finance_Decision values and back", () => {
    expect(decisionFromOutcomes(["insufficient_proof", "send_to_posting"], "claim")).toEqual(["insufficient_proof", "send_to_posting"]);
    expect(decisionFromOutcomes(["claim_or_cofunding_change"], "both")).toEqual(["claim_change", "cofunding_change"]);
    expect(decisionFromOutcomes(["claim_or_cofunding_change", "master_data_correction"], "cofunding")).toEqual(["cofunding_change", "master_data_correction"]);
    expect(changeWhichOf(["cofunding_change"])).toBe("cofunding");
    expect(changeWhichOf(["claim_change", "cofunding_change"])).toBe("both");
  });

  it("previews Summer Chill's Act 2 decision: the proof arm with Rania, then straight to posting approval; comments required", async () => {
    const svc = freshServices();
    await act2(svc);
    const w = svc.debugWorld();
    const p = act(w, SC);
    const b = branchPreview(w, p, ["insufficient_proof", "send_to_posting"], "");
    expect(b.arms.map((a) => [a.code, a.who])).toEqual([["ACT.FIN_PROOF", "Rania Aziz"]]);
    expect(b.then).toBe("When every arm has closed, on to posting approval (the round is parked then).");
    expect(b.commentsRequired).toBe(true);
    expect(b.issues).toEqual(["Comments are required unless the decision is Send to posting alone."]);
    expect(branchPreview(w, p, ["insufficient_proof", "send_to_posting"], "Motor City has no photo yet.").issues).toEqual([]);
  });

  it("previews master data + co-funding change on 0145: two arms in parallel, re-approval by level 2 of record, back to finance review", () => {
    const w = freshServices().debugWorld();
    const p = act(w, "PRM-2026-0145");
    const b = branchPreview(w, p, ["master_data_correction", "cofunding_change"], "Co-funding should be 50%", 50);
    expect(b.arms.map((a) => a.code)).toEqual(["ACT.FIN_MD", "ACT.FIN_RET"]);
    expect(b.reapprovals.map((r) => [r.code, r.who])).toEqual([["ACT.R2", "Khalid Nasser"]]);
    expect(b.then).toBe("When every arm has closed, back to finance review.");
    // Send to posting alone with nothing cleared: no round to park.
    expect(branchPreview(w, p, ["send_to_posting"], "").issues).toEqual(["Nothing is cleared for posting yet: accept lines or link a deduction first, or choose an outcome that returns it."]);
  });

  it("after the decision, the activity is in the rework with the proof arm shown; the link list no longer offers DN-PG-2291", async () => {
    const svc = freshServices();
    await act2(svc);
    await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["insufficient_proof", "send_to_posting"], comments: "Motor City has no photo yet." });
    const w = svc.debugWorld();
    const q = financeQueue(w, ME);
    expect(q.inRework.map((i) => [i.id, i.arms.map((a) => a.label)])).toEqual([[SC, ["Proof rework"]]]);
    expect(openArms(act(w, SC))).toEqual(["ACT.FIN_PROOF"]);
    expect(linkItems(w).some((l) => l.deductionId === "DN-PG-2291")).toBe(false);
    const s = financeReviewView(w, SC, ME).selected;
    expect(s?.atReview).toBe(false);
    expect(s?.lastDecision).toEqual({ outcomes: "Insufficient proof + Send to posting", comments: "Motor City has no photo yet." });
  });

  it("says M1 or M2 before the link (ui-8): M1 in the one-account demo, M2 once the analyst has her own user; a recorded M2 request is marked pending", async () => {
    const w = freshServices().debugWorld();
    expect(linkItems(w).find((l) => l.deductionId === "DF-CLM-0613")?.modeNote).toBe("M1 · applied now because you are also the current assignee (one-account demo, D30).");
    const { demoFactory } = await import("@/services/factories");
    const svc = demoFactory().makeWith((x) => {
      for (const p of x.people) if (p.id === "ps-mariam") p.kissflowUserId = "UsMariamOwn";
    });
    const before = linkItems(svc.debugWorld()).find((l) => l.deductionId === "DF-CLM-0613");
    expect(before?.modeNote).toMatch(/^M2 · recorded for Omar Haddad/);
    await svc.claims.linkDeduction("DF-CLM-0613", { by: mariam, activityId: "PRM-2026-0144" });
    expect(linkItems(svc.debugWorld()).find((l) => l.deductionId === "DF-CLM-0613")).toMatchObject({ mode: "pending", note: expect.stringMatching(/\(M2, D30\)/) });
  });

  it("marks re-approval arms in the rework (0145 has no level 1 of record: the master data arm is the initiator's)", async () => {
    const svc = freshServices();
    await svc.tradeActivities.financeDecide("PRM-2026-0145", { by: mariam, decision: ["master_data_correction", "cofunding_change"], comments: "Co-funding should be 50%" });
    await svc.tradeActivities.financeReturn("PRM-2026-0145", { byPersonId: "ps-omar", cofundingPct: 50 });
    const s = financeReviewView(svc.debugWorld(), "PRM-2026-0145", ME).selected;
    expect(s?.arms.map((a) => [a.code, a.reapproval, a.who])).toEqual([["ACT.FIN_MD", false, "Omar Haddad"], ["ACT.R2", true, "Khalid Nasser"]]);
  });
});
