// Change requests (design §2.6, §2.4 cancellation, §2.5): revise and cancel eligibility, the cancellation branch and the
// revise loop, on the seed with slice S4's requests.
import { describe, expect, it } from "vitest";
import type { ChangeRequest, PolicySetting, TradeActivity, World } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { applySliceS4 } from "@/seed/sliceS4";
import { buildSeedWorld } from "@/seed/world";
import { stageAfter } from "./activity";
import {
  actorsOfRecord, approveCancelStep, cancelApplyPatch, cancelApproverChain, cancelEligibility, cancelPhaseOf, changeRequestStatus, duringCampaignCancellers, reverseCancel,
  reviseEligibility, revisionPatch, revisionStages, stageAfterRevision, type ChangeCheckInput, type ReviseRequest
} from "./changeRequest";

const NOW = DEMO_DESIGN_NOW;
const act = (w: World, id: string) => w.promotions.find((p) => p.id === id) as TradeActivity;
function seeded(): { w: World; crs: ChangeRequest[] } {
  const w = buildSeedWorld();
  return { w, crs: applySliceS4(w) };
}
const input = (w: World, crs: ChangeRequest[], id: string, requesterId: string, extra: Partial<ChangeCheckInput> = {}): ChangeCheckInput => ({
  activity: act(w, id), activityLines: w.promotionLines.filter((l) => l.promotionId === id), requesterId, asOf: NOW, data: w, claims: w.claims, changeRequests: crs, ...extra
});
const dates = (newStart: string | null, newEnd: string | null): ReviseRequest => ({ newStart, newEnd, newSubTypeId: null, lineChanges: [], reasonToRevise: "Catalogue moved." });

describe("cancel eligibility", () => {
  const { w, crs } = seeded();
  it("times the cancel by Dubai day: New Year Juice Stack before the start, Crisps Bulk Rebate during, Bars Back to School after the end", () => {
    expect(["PRM-2026-0158", "PRM-2026-0150", "PRM-2026-0144"].map((id) => cancelPhaseOf(act(w, id), NOW))).toEqual(["before_start", "during", "after_end"]);
  });
  it("during the campaign only the level-2 person may cancel: the initiator is refused and the refusal names Khalid (directory level 2, none of record)", () => {
    const none: ChangeRequest[] = [];
    const omar = cancelEligibility(input(w, none, "PRM-2026-0150", "ps-omar"));
    expect(omar.eligible).toBe(false);
    expect(omar.summary).toContain("During the campaign only Khalid Nasser (level 2 from the directory: Sales Manager; none of record) may cancel.");
    expect(duringCampaignCancellers(act(w, "PRM-2026-0150"), w, NOW)).toMatchObject({ personIds: ["ps-khalid"], from: "directory" });
    const khalid = cancelEligibility(input(w, none, "PRM-2026-0150", "ps-khalid"));
    expect(khalid).toMatchObject({ eligible: true, phase: "during", applyMode: "m2" });
    expect(khalid.plan).toMatchObject({ stages: ["ACT.CXL_L3", "ACT.CANCELLED"], notifyCustomer: true, approver: { personIds: ["ps-salma"], from: "directory" } });
  });
  it("after the end any actor of record may cancel and the finance controller decides first; anyone else is refused with the actors named", () => {
    const grace = cancelEligibility(input(w, [], "PRM-2026-0144", "ps-grace"));
    expect(grace.plan?.stages).toEqual(["ACT.CXL_FIN", "ACT.CXL_L3", "ACT.CANCELLED"]);
    expect(actorsOfRecord(act(w, "PRM-2026-0144"))).toEqual(["ps-omar", "ps-grace"]);
    const farah = cancelEligibility(input(w, [], "PRM-2026-0144", "ps-farah"));
    expect(farah.reasons).toEqual(["Farah Mansour may not cancel now. After the end any actor of record may cancel: Omar Haddad or Grace Mathew."]);
  });
  it("with no agreement issued it goes straight to Cancelled, the person applying it is the final actor", () => {
    const ok = cancelEligibility(input(w, [], "PRM-2026-0163", "ps-omar"));
    expect(ok.plan).toMatchObject({ agreementIssued: false, stages: ["ACT.CANCELLED"], approver: null });
    const cr = crs[0];
    const applied = cancelApplyPatch(act(w, "PRM-2026-0163"), cr, ok.plan!, "ps-arjun");
    expect(applied.next).toBe("ACT.CANCELLED");
    expect(applied.cancellation).toMatchObject({ activityCancelled: true, cancelFinalActorId: "ps-arjun", cancelRaisedStage: "ACT.FUNDS", cancelApproverIds: [] });
  });
  it("refuses at a principal step, with proof or a deduction link, on a draft, and a second live cancel", () => {
    const atPrincipal = structuredClone(act(w, "PRM-2026-0161"));
    atPrincipal.tradeActivity.stageCode = "ACT.PRINCIPAL";
    expect(cancelEligibility({ ...input(w, [], "PRM-2026-0161", "ps-rania"), activity: atPrincipal }).reasons[0]).toContain("principal step (Pending principal approval)");
    expect(cancelEligibility(input(w, [], "PRM-2026-0145", "ps-omar")).reasons).toEqual(expect.arrayContaining(["Proof is attached on 1 line.", "Deduction SQ-DN-3290 is linked to the activity."]));
    expect(cancelEligibility(input(w, [], "PRM-2026-0174", "ps-rania")).reasons[0]).toBe("The activity is not submitted yet: there is nothing in progress to cancel.");
    // Soap Bulk Deal carries SQ-DN-3296's claimed link (applied at DED.DONE): it is linked.
    expect(cancelEligibility(input(w, crs, "PRM-2026-0151", "ps-omar")).reasons).toContain("Deduction SQ-DN-3296 is linked to the activity.");
    expect(cancelEligibility(input(w, crs, "PRM-2026-0150", "ps-khalid")).reasons).toEqual(["A cancellation is already raised (CHG-2026-0002, by Khalid Nasser)."]);
  });
  it("Cancel_Approver falls back to the Admin queue when the directory and the levels of record give nobody", () => {
    const bare = { ...w, approverDirectory: [] };
    expect(cancelApproverChain(act(w, "PRM-2026-0150"), bare, NOW)).toMatchObject({ from: "admin", personIds: ["ps-leena"] });
    expect(cancelApproverChain(act(w, "PRM-2026-0144"), bare, NOW)).toMatchObject({ from: "higher_level_of_record", personIds: ["ps-grace"] });
  });
});

describe("the cancellation branch", () => {
  it("after the end: finance controller → level 3 (the approver becomes the final actor) → cancelled; a reversal goes back to execution", () => {
    const { w, crs } = seeded();
    const a = act(w, "PRM-2026-0144");
    const cr = crs.find((r) => r.id === "CHG-2026-0003") as ChangeRequest;
    expect(changeRequestStatus(cr, a, crs)).toBe("awaiting_apply");
    const ok = cancelEligibility(input(w, crs, "PRM-2026-0144", "ps-grace", { selfId: cr.id }));
    const applied = cancelApplyPatch(a, cr, ok.plan!, "ps-omar");
    a.tradeActivity.cancellation = applied.cancellation;
    a.tradeActivity.stageCode = applied.next;
    expect([a.tradeActivity.stageCode, changeRequestStatus(cr, a, crs)]).toEqual(["ACT.CXL_FIN", "in_approval"]);
    const fin = approveCancelStep(a, "ps-hessa");
    a.tradeActivity.stageCode = fin.next;
    expect(fin.next).toBe("ACT.CXL_L3");
    const reversed = reverseCancel(a);
    expect([reversed.backTo, reversed.cancellation.activityCancelled]).toEqual(["ACT.EXEC", false]);
    const l3 = approveCancelStep(a, "ps-salma");
    a.tradeActivity.cancellation = l3.cancellation;
    a.tradeActivity.stageCode = l3.next;
    expect([l3.next, l3.cancellation.cancelFinalActorId, changeRequestStatus(cr, a, crs)]).toEqual(["ACT.CANCELLED", "ps-salma", "done"]);
  });
});

describe("revise eligibility and the revise loop", () => {
  const { w, crs } = seeded();
  it("the S4 draft: the initiator moves Spring Water Multipack a week later, dates only, re-approved by the first level of record (level 4)", () => {
    const draft = crs.find((r) => r.id === "CHG-2026-0004") as ChangeRequest;
    expect(changeRequestStatus(draft, act(w, "PRM-2026-0161"), crs)).toBe("draft");
    const ok = reviseEligibility({ ...input(w, crs, "PRM-2026-0161", "ps-rania", { selfId: draft.id }), request: draft });
    expect(ok).toMatchObject({ eligible: true, scope: "dates_only", reapprovalLevels: [4], stages: ["ACT.L4"] });
    const patch = revisionPatch(act(w, "PRM-2026-0161"), w.promotionLines, draft, ok, w.activityTypes);
    expect(patch).toMatchObject({ start: "2027-04-08T00:00:00+04:00", end: "2027-05-07T00:00:00+04:00", revisionRound: 1, reviseRequested: true, next: "ACT.L4", plannedSpend: 520_000 });
    expect(stageAfterRevision({ ...act(w, "PRM-2026-0161").tradeActivity, revisionScope: "dates_only" }, "ACT.L4")).toBe("ACT.APPROVED");
  });
  it("keeps each date within ±15 days (the policy default when the row is missing), not in the past, end ≥ start", () => {
    const noPolicy = { ...w, policySettings: [] as PolicySetting[] };
    const r = reviseEligibility({ ...input(w, [], "PRM-2026-0161", "ps-rania", { data: noPolicy }), request: dates("2027-04-17T00:00:00+04:00", "2027-03-01T00:00:00+04:00") });
    expect(r.reasons).toEqual(["The new start date moves 16 days: at most 15 days either way.", "The new end date moves 60 days: at most 15 days either way.", "The end date is before the start date."]);
    const past = reviseEligibility({ ...input(w, [], "PRM-2026-0161", "ps-rania"), asOf: "2027-03-30T09:00:00+04:00", request: dates("2027-03-20T00:00:00+04:00", null) });
    expect(past.reasons).toContain("The new start date is in the past.");
  });
  it("only the initiator or level 1 of record, exactly at Approved, with no other live request", () => {
    expect(reviseEligibility({ ...input(w, [], "PRM-2026-0161", "ps-tariq"), request: dates("2027-04-08T00:00:00+04:00", null) }).reasons).toEqual(["Only the initiator (Rania Aziz) may revise."]);
    expect(reviseEligibility({ ...input(w, [], "PRM-2026-0158", "ps-omar"), request: dates("2027-01-10T00:00:00+04:00", null) }).reasons).toEqual(["A revise is raised at Approved only: the activity is at On hold."]);
    expect(reviseEligibility({ ...input(w, crs, "PRM-2026-0161", "ps-rania"), request: dates("2027-04-08T00:00:00+04:00", null) }).reasons).toEqual(["Another request is live on the activity (CHG-2026-0004, by Rania Aziz)."]);
  });
  it("lines change quantity, rate or amount only; a sub-type keeps the posting class; anything but dates re-approves every level of record", () => {
    const lines = w.promotionLines.filter((l) => l.promotionId === "PRM-2026-0161");
    const qtyLine = lines.find((l) => l.tradeLine?.lineType === "quantity") as (typeof lines)[number];
    const other = reviseEligibility({ ...input(w, [], "PRM-2026-0161", "ps-rania"), request: { ...dates(null, null), newSubTypeId: "at-sell-in" } });
    expect(other.reasons).toEqual(["Sell-in compensation posts as discount, the activity as service: changing the posting class needs a cancel and a new activity."]);
    const bad = reviseEligibility({ ...input(w, [], "PRM-2026-0161", "ps-rania"), request: { ...dates(null, null), lineChanges: [{ lineId: qtyLine.id, plannedQty: null, unitRate: null, amount: 5_000 }, { lineId: "PRM-2026-0158-L1", plannedQty: 2, unitRate: null, amount: null }] } });
    expect(bad.reasons).toEqual([`Line ${qtyLine.id} is a quantity line: change its quantity or rate.`, "Line PRM-2026-0158-L1 is not an active line of the activity: lines cannot be added or removed."]);
    const ok = reviseEligibility({ ...input(w, [], "PRM-2026-0161", "ps-rania"), request: { ...dates(null, null), newSubTypeId: "at-off-shelf", lineChanges: [{ lineId: qtyLine.id, plannedQty: qtyLine.plannedQty - 1, unitRate: null, amount: null }] } });
    expect(ok).toMatchObject({ eligible: true, scope: "amount", reapprovalLevels: [4] });
    expect(revisionStages(act(w, "PRM-2026-0161").tradeActivity, "amount")).toEqual(act(w, "PRM-2026-0161").tradeActivity.routing?.principalStep ? ["ACT.L4", "ACT.PRINCIPAL"] : ["ACT.L4"]);
  });
});

describe("the retroactive fast lane on the existing graph", () => {
  it("a retroactive, deduction-sourced activity with no levels goes from the request straight to finance review", () => {
    const w = buildSeedWorld();
    const a = structuredClone(act(w, "PRM-2026-0174"));
    a.tradeActivity = { ...a.tradeActivity, activityOrigin: "retroactive", routing: null, deduction: { ...a.tradeActivity.deduction, claimSource: "deduction" }, principalCheckpoint: "none" };
    expect(stageAfter(a, "ACT.REQ")).toBe("ACT.FIN");
  });
});
