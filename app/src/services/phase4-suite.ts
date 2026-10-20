// Phase 4 services (rebase T4.2; design §2.6, §2.7 steps 3–6; D119–D132), shared by both stores: the demo store, and
// the Kissflow services over the simulated Kissflow (which enforces the step rights of the blueprint). One case per new
// write, walking the guided side trips on the seed: the cancel during the campaign and after the end, the dates-only
// revise, and the claim loop with the retroactive fast lane and the close outcomes. A fresh read must agree.
import { describe, expect, it } from "vitest";
import { changeRequestStatus } from "@/domain/engines";
import type { TradeActivity } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { ServiceError } from "./contracts";
import type { ServicesFactory, TestServices } from "./factories";

async function refused(p: Promise<unknown>, text?: RegExp): Promise<void> {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e, "expected a refusal").toBeInstanceOf(ServiceError);
  if (text !== undefined) expect((e as Error).message).toMatch(text);
}
const act = async (svc: TestServices, id: string) => (await svc.tradeActivities.get(id)) as TradeActivity;
const statusOf = async (svc: TestServices, crId: string) => {
  const all = await svc.tradeActivities.changeRequests();
  const cr = all.find((r) => r.id === crId);
  if (cr === undefined) throw new Error(`no ${crId}`);
  return changeRequestStatus(cr, await act(svc, cr.targetActivityId), all);
};

export function phase4Contract(f: ServicesFactory): void {
  describe(`Phase 4 services (T4.2), ${f.name}`, () => {
    it("cancel during the campaign: the refusal names who may cancel; Omar applies Khalid's M2 request; level 3 cancels it; a fresh read agrees", async () => {
      const svc = f.make();
      await refused(svc.tradeActivities.raiseChange({ changeType: "cancel", activityId: "PRM-2026-0149", byPersonId: "ps-rania", reason: "Refit" }), /During the campaign only Khalid Nasser/);
      await refused(svc.tradeActivities.applyChange("CHG-2026-0002", { byPersonId: "ps-mariam" }), /does not hold .* Omar Haddad does/);
      const r = await svc.tradeActivities.applyChange("CHG-2026-0002", { byPersonId: "ps-omar" });
      expect([r.mode, r.activity.tradeActivity.stageCode, r.activity.tradeActivity.cancellation.cancelApproverIds, r.activity.tradeActivity.cancellation.cancelPhase]).toEqual(["applied", "ACT.CXL_L3", ["ps-salma"], "during"]);
      expect(await statusOf(svc, "CHG-2026-0002")).toBe("in_approval");
      await refused(svc.tradeActivities.cancelDecide("PRM-2026-0150", { byPersonId: "ps-tariq", decision: "approve" }), /Salma Rashed does/);
      const done = await svc.tradeActivities.cancelDecide("PRM-2026-0150", { byPersonId: "ps-salma", decision: "approve" });
      expect([done.tradeActivity.stageCode, done.tradeActivity.cancellation.cancelFinalActorId]).toEqual(["ACT.CANCELLED", "ps-salma"]);
      expect(svc.debugWorld().notificationLog.some((n) => n.event === "cancelled_during_campaign" && n.record.id === "PRM-2026-0150")).toBe(true);
      const again = await f.reopen(svc, DEMO_DESIGN_NOW);
      const a = await act(again, "PRM-2026-0150");
      expect([a.tradeActivity.stageCode, a.tradeActivity.cancellation.activityCancelled, a.tradeActivity.cancellation.cancelRequestId, await statusOf(again, "CHG-2026-0002")]).toEqual(["ACT.CANCELLED", true, "CHG-2026-0002", "done"]);
    });

    it("cancel after the end: the finance controller decides first, then level 3; a reversal at level 3 puts it back in execution with the flag off", async () => {
      const svc = f.make();
      await svc.tradeActivities.applyChange("CHG-2026-0003", { byPersonId: "ps-omar" });
      expect((await act(svc, "PRM-2026-0144")).tradeActivity.stageCode).toBe("ACT.CXL_FIN");
      await svc.tradeActivities.cancelDecide("PRM-2026-0144", { byPersonId: "ps-hessa", decision: "approve" });
      expect((await act(svc, "PRM-2026-0144")).tradeActivity.stageCode).toBe("ACT.CXL_L3");
      await refused(svc.tradeActivities.cancelDecide("PRM-2026-0144", { byPersonId: "ps-salma", decision: "reverse" }), /Say why/);
      const back = await svc.tradeActivities.cancelDecide("PRM-2026-0144", { byPersonId: "ps-salma", decision: "reverse", note: "The second wave will run after all" });
      expect([back.tradeActivity.stageCode, back.tradeActivity.cancellation.activityCancelled]).toEqual(["ACT.EXEC", false]);
      expect(await statusOf(svc, "CHG-2026-0003")).toBe("reversed");
    });

    it("revise within the window: dates only, re-approved by the first level of record (level 4) alone, then Approved with the flag back; the dates hold after a fresh read", async () => {
      const svc = f.make();
      await refused(svc.tradeActivities.submitChange("CHG-2026-0004", { byPersonId: "ps-omar" }), /Rania Aziz's request/);
      const r = await svc.tradeActivities.submitChange("CHG-2026-0004", { byPersonId: "ps-rania" });
      expect([r.mode, r.activity.tradeActivity.stageCode, r.activity.tradeActivity.revisionScope, r.activity.tradeActivity.reviseRequested, r.activity.start.slice(0, 10)]).toEqual(["M1", "ACT.L4", "dates_only", true, "2027-04-08"]);
      expect(await statusOf(svc, "CHG-2026-0004")).toBe("in_reapproval");
      const p = await svc.tradeActivities.approve("PRM-2026-0161", { byPersonId: "ps-tariq" });
      expect([p.tradeActivity.stageCode, p.tradeActivity.reviseRequested, p.tradeActivity.revisionRound]).toEqual(["ACT.APPROVED", false, 1]);
      expect(await statusOf(svc, "CHG-2026-0004")).toBe("done");
      const again = await f.reopen(svc, DEMO_DESIGN_NOW);
      const a = await act(again, "PRM-2026-0161");
      expect([a.tradeActivity.stageCode, a.start.slice(0, 10), a.end.slice(0, 10), a.tradeActivity.revisionRound]).toEqual(["ACT.APPROVED", "2027-04-08", "2027-05-07", 1]);
    });

    it("unclaimed → claim → retroactive: the over-claim guard refuses; Meera's retroactive claim creates the activity straight at finance review; the deduction completes Matched", async () => {
      const svc = f.make();
      const claim = { kind: "retroactive" as const, amount: 9_900, description: "Weekend tasting stand, Halden Spring, 15–20 Sep", principalId: "pr-halden", brandId: "br-halden-spring", activityTypeId: "at-in-store", cofundingPct: 60 };
      await refused(svc.claims.claimDeduction("DF-CLM-0607", { byPersonId: "ps-meera", claim }), /Over-claim: AED 9,900 is more than the AED 9,800 left to claim/);
      const r = await svc.claims.claimDeduction("DF-CLM-0607", { byPersonId: "ps-meera", claim: { ...claim, amount: 9_800 } });
      const a = r.activity as TradeActivity;
      expect([a.tradeActivity.stageCode, a.tradeActivity.activityOrigin, a.tradeActivity.deduction.claimSource, a.tradeActivity.deduction.deductionId, a.plannedSpend, a.ownerId]).toEqual(["ACT.FIN", "retroactive", "deduction", "DF-CLM-0607", 9_800, "ps-meera"]);
      expect([r.claim.deduction?.stageCode, r.claim.deduction?.classification, r.claim.deduction?.claimedAmount]).toEqual(["DED.DONE", "matched", 9_800]);
      const again = await f.reopen(svc, DEMO_DESIGN_NOW);
      const d = (await again.claims.get("DF-CLM-0607"))?.deduction;
      expect([d?.stageCode, d?.claim?.kind, d?.claim?.activityId, d?.claim?.claimerId, (await act(again, a.id)).tradeActivity.stageCode]).toEqual(["DED.DONE", "retroactive", a.id, "ps-meera", "ACT.FIN"]);
    });

    it("close outcomes: SQ-DN-3296's AED 6,600 written off waits for Commercial Finance; a charge-back completes at once", async () => {
      const svc = f.make();
      const w = await svc.claims.closeDeduction("SQ-DN-3296", { byPersonId: "ps-mariam", outcome: "write_off", note: "Pallet rental below the dispute threshold" });
      expect([w.claim.deduction?.stageCode, w.claim.deduction?.writeOffAmount, w.claim.deduction?.classification, w.disputes.length]).toEqual(["DED.WRITEOFF", 6_600, "partially_claimed", 0]);
      await refused(svc.claims.decideWriteOff("SQ-DN-3296", { byPersonId: "ps-mariam", note: "ok" }), /Commercial Finance/);
      const done = await svc.claims.decideWriteOff("SQ-DN-3296", { byPersonId: "ps-arjun", note: "Agreed: below the dispute threshold" });
      expect([done.deduction?.stageCode, done.deduction?.writeOffDecisionNote]).toEqual(["DED.DONE", "Agreed: below the dispute threshold"]);
      const other = f.make();
      const cb = await other.claims.closeDeduction("SQ-DN-3296", { byPersonId: "ps-mariam", outcome: "charge_back" });
      expect([cb.claim.deduction?.stageCode, cb.claim.deduction?.chargeBackAmount]).toEqual(["DED.DONE", 6_600]);
    });

    it("an unmatched remainder goes to the sales unit claim with the directory's claimers", async () => {
      const svc = f.make();
      const mariam = { kind: "human" as const, personId: "ps-mariam" };
      await svc.claims.intakeDeduction({
        documentNumber: "DF-CLM-0702", channel: "email", partnerId: "rp-dunefresh", principalId: "pr-halden", statementAmount: 4_200, format: "excel_claim", language: "en", documentName: "DF-CLM-0702.xlsx", uploadedBy: mariam,
        intakeConfidence: null, intakeSource: "manual", lines: [{ promotionLineIds: [], mechanicId: "mech-sampling", skuId: null, storeIds: [], description: "Tasting stand", retailerRef: "DF-0702-1", periodStart: "2026-09-15T00:00:00+04:00", periodEnd: "2026-09-20T00:00:00+04:00", claimedQty: 2, claimedAmount: 4_200 }]
      }, mariam);
      await svc.claims.matchDeduction("DF-CLM-0702", { by: mariam, lines: [{ lineId: "DF-CLM-0702-L1", status: "unmatched", reason: "No activity covers it" }] });
      const r = await svc.claims.routeToClaim("DF-CLM-0702", { byPersonId: "ps-mariam" });
      expect([r.deduction?.stageCode, r.deduction?.claimRoute, r.deduction?.claimerIds, r.deduction?.classification]).toEqual(["DED.UNIT_CLAIM", "Sales unit", ["ps-meera", "ps-grace", "ps-salma"], "unclaimed"]);
    });
  });
}
