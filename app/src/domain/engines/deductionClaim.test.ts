// The deduction claim loop (design §2.7 steps 3–6): claimers from the directory, the over-claim guard, the classes,
// the close outcomes and the retroactive draft, on slice S4's two deductions.
import { describe, expect, it } from "vitest";
import type { Claim, DeductionClaim, DeductionFields, PolicySetting, TradeActivity, World } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { applySliceS4 } from "@/seed/sliceS4";
import { buildSeedWorld } from "@/seed/world";
import {
  checkDeductionClaim, claimOutcome, claimRemainder, claimWindowLapsed, classifyClaimed, closePlan, deductionClaimers, retroactiveDraft, routeAfterMatch, stageAfterClaim, stageAfterWriteOff
} from "./deductionClaim";

const w: World = buildSeedWorld();
applySliceS4(w);
const ded = (id: string) => w.claims.find((c) => c.id === id) as Claim & { deduction: DeductionFields };
const act = (id: string) => w.promotions.find((p) => p.id === id) as TradeActivity;
const linesOf = (id: string) => w.promotionLines.filter((l) => l.promotionId === id);
/** DF-CLM-0607 as it waits at the sales unit claim. */
const unclaimed = ded("DF-CLM-0607");
const retro = (patch: Partial<DeductionClaim> = {}): DeductionClaim => ({
  kind: "retroactive", claimerId: "ps-meera", amount: 9_800, activityId: null, description: "Weekend tasting stand, Halden Spring, 15–20 Sep", principalId: "pr-halden", brandId: "br-halden-spring",
  activityTypeId: "at-in-store", cofundingPct: 60, at: DEMO_DESIGN_NOW, ...patch
});
const check = (claim: DeductionClaim, target: TradeActivity | null = null, world: World = w) =>
  checkDeductionClaim({ deduction: unclaimed, claim, target, targetLines: target === null ? [] : linesOf(target.id), world });

describe("claimers and the route after matching", () => {
  it("are the directory's claimer positions for the suspected units: North Yousef, Khalid, Salma; South Meera, Grace, Salma (Hamad has left; catch-all rows are not claimers)", () => {
    expect(deductionClaimers({ suspectedSalesUnitIds: ["su-north"] }, null, w, DEMO_DESIGN_NOW).personIds).toEqual(["ps-yousef", "ps-khalid", "ps-salma"]);
    expect(deductionClaimers({ suspectedSalesUnitIds: ["su-south"] }, "pr-halden", w, DEMO_DESIGN_NOW).personIds).toEqual(["ps-meera", "ps-grace", "ps-salma"]);
    // Yousef's South row is for Verdalia only.
    expect(deductionClaimers({ suspectedSalesUnitIds: ["su-south"] }, "pr-verdalia", w, DEMO_DESIGN_NOW).personIds).toEqual(["ps-meera", "ps-yousef", "ps-grace", "ps-salma"]);
    expect(deductionClaimers({ suspectedSalesUnitIds: [] }, null, w, DEMO_DESIGN_NOW)).toMatchObject({ personIds: [], note: "No suspected sales unit is set: the remainder goes to Close." });
  });
  it("sends an unmatched remainder with claimers to the sales unit claim, otherwise as in Phase 3", () => {
    expect(routeAfterMatch({ unmatchedAmount: 9_800, duplicateAmount: 0 }, ["ps-meera"])).toEqual({ claimRoute: "Sales unit", next: "DED.UNIT_CLAIM" });
    expect(routeAfterMatch({ unmatchedAmount: 9_800, duplicateAmount: 0 }, [])).toEqual({ claimRoute: null, next: "DED.CLOSE" });
    expect(routeAfterMatch({ unmatchedAmount: 0, duplicateAmount: 0 }, ["ps-meera"])).toEqual({ claimRoute: null, next: "DED.DONE" });
  });
  it("force-submits only after the claim window (deduction.claimWindowDays 14 from the step's entry)", () => {
    expect(unclaimed.deduction.claimDueAt).toBe("2026-10-02T10:05:00+04:00");
    expect([claimWindowLapsed(unclaimed.deduction, DEMO_DESIGN_NOW), claimWindowLapsed(unclaimed.deduction, "2026-10-02T10:06:00+04:00")]).toEqual([false, true]);
    expect(claimOutcome(unclaimed.deduction, null, { forced: true })).toMatchObject({ forceSubmitted: true, classification: "unclaimed", claimedAmount: 0, next: "DED.CLOSE" });
  });
});

describe("the claim", () => {
  it("keeps the over-claim guard: never more than what is left to claim on the statement", () => {
    expect(check(retro({ amount: 12_000, activityTypeId: "at-in-store" }))).toEqual(
      expect.arrayContaining(["Over-claim: AED 12,000 is more than the AED 9,800 left to claim (statement AED 9,800, matched AED 0, duplicate AED 0)."])
    );
    expect(check(retro({ claimerId: "ps-khalid" }))).toEqual(["Khalid Nasser is not a claimer of DF-CLM-0607."]);
  });
  it("a link names an activity of the account, linkable and not claimed through execution", () => {
    const link = (activityId: string): DeductionClaim => ({ ...retro(), kind: "link", activityId, principalId: null, brandId: null, activityTypeId: null, cofundingPct: null, amount: 5_000 });
    expect(check(link("PRM-2026-0142"), act("PRM-2026-0142"))).toEqual(["Summer Chill is not an activity of this account."]);
    expect(check(link("PRM-2026-0158"), act("PRM-2026-0158"))).toEqual([]);
    expect(check(link("PRM-2026-0157"), act("PRM-2026-0157"))).toEqual(["Winter Hair Rituals cannot take the claim: activity not yet approved."]);
  });
  it("a retroactive claim needs the principal's brand, an active type, co-funding, and stays within retro.capPct of the deduction", () => {
    expect(check(retro())).toEqual([]);
    expect(check(retro({ brandId: "br-orchard-bars" }))).toEqual(["The brand is not one of the principal's brands."]);
    const capped = { ...w, policySettings: w.policySettings.map((s): PolicySetting => (s.key === "retro.capPct" ? { ...s, value: 50 } : s)) };
    expect(check(retro(), null, capped)).toEqual(["A retroactive activity is capped at 50% of the deduction (AED 4,900)."]);
  });
  it("classifies after the claim: nothing left → Matched, part → Partially claimed, nothing claimed → Unclaimed; a remainder goes to Close", () => {
    expect([
      classifyClaimed({ unmatchedAmount: 9_800, claimedAmount: 9_800 }), classifyClaimed({ unmatchedAmount: 18_600, claimedAmount: 12_000 }), classifyClaimed({ unmatchedAmount: 9_800, claimedAmount: 0 })
    ]).toEqual(["matched", "partially_claimed", "unclaimed"]);
    expect(claimRemainder(ded("SQ-DN-3296").deduction)).toBe(6_600);
    expect([stageAfterClaim({ unmatchedAmount: 9_800, claimedAmount: 9_800, duplicateAmount: 0 }), stageAfterClaim({ unmatchedAmount: 9_800, claimedAmount: 9_800, duplicateAmount: 100 })]).toEqual(["DED.DONE", "DED.CLOSE"]);
    expect(claimOutcome(unclaimed.deduction, retro(), { forced: false })).toMatchObject({ claimedAmount: 9_800, classification: "matched", next: "DED.DONE" });
  });
});

describe("close outcomes", () => {
  const partial = ded("SQ-DN-3296").deduction;
  it("charge-back and dispute complete; a write-off goes to Commercial Finance's approval; duplicates are always disputed", () => {
    expect(closePlan(partial, "charge_back")).toEqual({ outcomes: ["charge_back"], disputedAmount: 0, chargeBackAmount: 6_600, writeOffAmount: 0, next: "DED.DONE" });
    expect(closePlan(partial, "write_off")).toMatchObject({ outcomes: ["write_off"], writeOffAmount: 6_600, next: "DED.WRITEOFF" });
    expect(closePlan({ ...partial, duplicateAmount: 1_000 }, "charge_back")).toMatchObject({ outcomes: ["dispute", "charge_back"], disputedAmount: 1_000, chargeBackAmount: 6_600 });
    expect([stageAfterWriteOff("approve"), stageAfterWriteOff("send_back")]).toEqual(["DED.DONE", "DED.CLOSE"]);
  });
});

describe("the retroactive draft", () => {
  it("drafts a retroactive, deduction-sourced activity for the claimed amount: the account, the period, one lump-sum line, the principal's envelope", () => {
    const { draft, issues } = retroactiveDraft(unclaimed, w.claimLines, retro(), w);
    expect(issues).toEqual([]);
    expect(draft).toMatchObject({
      partnerId: "rp-dunefresh", principalId: "pr-halden", brandId: "br-halden-spring", envelopeId: "env-hal-fy26h2", ownerId: "ps-meera",
      start: "2026-09-15T00:00:00+04:00", end: "2026-09-20T00:00:00+04:00",
      line: { mechanicId: "mech-sampling", plannedQty: 1, unitRate: 9_800, lineType: "lump_sum" },
      activity: { activityTypeId: "at-in-store", activityOrigin: "retroactive", cofundingPct: 60, principalReference: null, supportingDocumentRef: "DF-CLM-0607.xlsx" },
      deduction: { claimSource: "deduction", deductionId: "DF-CLM-0607", deductionClaimAmount: 9_800, unrecognisedDescription: "Weekend tasting stand, Halden Spring, 15–20 Sep" }
    });
    expect(retroactiveDraft(unclaimed, w.claimLines, retro(), { ...w, supportEnvelopes: [] }).issues).toEqual(["No approved envelope of the principal covers the period and the brand."]);
  });
});
