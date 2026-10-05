// After posting: ERP, principal acceptance and the routed disputes (design §2.4 ACT.ERP … ACT.P_DISPUTE_EXTRA, D59).
import { describe, expect, it } from "vitest";
import type { DisputeRoute, TradeActivity, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import {
  acceptanceAtErp, checkAcceptanceDecision, customerDisputeRouting, disputeApproverChain, disputeRouteFor, principalAcceptanceRequired, principalDisputePlan, stageAfterAcceptance, stageAfterDisputeStep,
  stageAfterErp
} from "./principalAcceptance";

const ASOF = "2026-09-25T10:00:00+04:00";
const activity = (w: World, id: string) => w.promotions.find((p) => p.id === id) as TradeActivity;
const route = (w: World, reason: DisputeRoute["reason"]) => disputeRouteFor(w.disputeRoutes, reason) as DisputeRoute;

describe("ERP posting → principal acceptance", () => {
  const w = buildSeedWorld();
  const sc = activity(w, "PRM-2026-0142");
  it("Summer Chill needs principal acceptance (60% co-funding, workspace); Orchardline's 100% with a workspace too; review follows when required", () => {
    expect(principalAcceptanceRequired(sc.tradeActivity)).toBe(true);
    expect(stageAfterErp(sc.tradeActivity)).toBe("ACT.P_ACCEPT");
    expect(stageAfterErp({ cofundingPct: 0, principalWorkspace: true, reviewRequired: true })).toBe("ACT.REVIEW");
    expect(stageAfterErp({ cofundingPct: 60, principalWorkspace: false, reviewRequired: false })).toBe("ACT.DONE");
    expect([stageAfterAcceptance(sc.tradeActivity), stageAfterAcceptance({ reviewRequired: false })]).toEqual(["ACT.REVIEW", "ACT.DONE"]);
  });
  it("writes the dispute approvers at ERP: no level 3 of record, so the directory's level 3 for the scope; the extra approver is Tariq (level 4 of record)", () => {
    const a = acceptanceAtErp(sc, w, ASOF);
    expect([a.required, a.disputeApproverIds, a.disputeExtraApproverIds]).toEqual([true, ["ps-nadia"], ["ps-tariq"]]);
    expect(disputeApproverChain(sc, 3, w, ASOF)).toMatchObject({ from: "directory" });
    expect(disputeApproverChain(sc, 4, w, ASOF)).toMatchObject({ from: "record", personIds: ["ps-tariq"] });
  });
  it("falls back to the highest level of record, then the fallback position, then nobody", () => {
    const empty = { ...w, approverDirectory: [] };
    expect(disputeApproverChain(sc, 3, empty, ASOF)).toMatchObject({ from: "higher_level_of_record", personIds: ["ps-tariq"] });
    const bare = structuredClone(sc);
    bare.tradeActivity.levels.forEach((l) => (l.approverIds = []));
    expect(disputeApproverChain(bare, 3, empty, ASOF)).toMatchObject({ from: "none", personIds: [] });
  });
});

describe("principal disputes follow the route on the graph (D59)", () => {
  const w = buildSeedWorld();
  const acceptance = { disputeApproverIds: ["ps-nadia"] };
  it("Missing Evidence → Level 3; Pricing Issue → Initiator; Over-claim → Finance + extra approval; Duplicate and the rest → Finance", () => {
    expect(principalDisputePlan(route(w, "missing_evidence"), acceptance)).toMatchObject({ stages: ["ACT.P_DISPUTE_L3"], routeTo: "level_3", redirected: null });
    expect(principalDisputePlan(route(w, "price_mismatch"), acceptance)).toMatchObject({ stages: ["ACT.P_DISPUTE_INIT"], routeTo: "initiator" });
    expect(principalDisputePlan(route(w, "over_claim"), acceptance)).toMatchObject({ stages: ["ACT.P_DISPUTE", "ACT.P_DISPUTE_EXTRA"], routeTo: "finance", requiresExtraApproval: true, slaDays: 10 });
    for (const r of ["duplicate", "rate_mismatch", "quantity_mismatch", "outside_window", "not_in_plan"] as const) expect(principalDisputePlan(route(w, r), acceptance).stages, r).toEqual(["ACT.P_DISPUTE"]);
  });
  it("sends a Level 3 route that resolves nobody to Finance, saying so", () => {
    expect(principalDisputePlan(route(w, "missing_evidence"), { disputeApproverIds: [] })).toMatchObject({ stages: ["ACT.P_DISPUTE"], routeTo: "finance", redirected: "No level 3 approver resolves for this activity: the dispute goes to Finance." });
  });
  it("returns each dispute step to principal acceptance, after the extra approval when the route asks for it", () => {
    const plan = principalDisputePlan(route(w, "over_claim"), acceptance);
    expect([stageAfterDisputeStep("ACT.P_DISPUTE", plan), stageAfterDisputeStep("ACT.P_DISPUTE_EXTRA", plan)]).toEqual(["ACT.P_DISPUTE_EXTRA", "ACT.P_ACCEPT"]);
  });
  it("needs a reason on a dispute", () => {
    expect([checkAcceptanceDecision("disputed", " "), checkAcceptanceDecision("disputed", "Two stores without photos"), checkAcceptanceDecision("accepted", null)]).toEqual([["A dispute needs a reason."], [], []]);
  });
});

describe("customer disputes take the route's owner and SLA (D59)", () => {
  const w = buildSeedWorld();
  it("routes the seeded disputes: Level 3 for the missing evidence, the initiator for the pricing issue, the Finance queue for over-claims", () => {
    expect(Object.fromEntries(w.disputes.map((d) => [d.id, [d.route?.routeTo, d.route?.ownerIds, d.route?.ownerRole, d.route?.requiresExtraApproval]]))).toEqual({
      "DSP-2026-024": ["level_3", ["ps-nadia"], null, false],
      "DSP-2026-027": ["finance", [], "finance", true],
      "DSP-2026-028": ["initiator", ["ps-omar"], null, false],
      "DSP-2026-029": ["level_3", ["ps-salma"], null, false],
      "DSP-2026-030": ["finance", [], "finance", true]
    });
    expect(w.disputes.every((d) => d.route?.slaDays === 10)).toBe(true);
  });
  it("Act 2's missing-evidence dispute on Summer Chill would be owned by the directory's level 3 while the analyst resolves it", () => {
    const r = customerDisputeRouting({ reason: "missing_evidence" }, w.disputeRoutes, activity(w, "PRM-2026-0142"), w, ASOF);
    expect([r?.routeTo, r?.ownerIds, r?.ownerNote]).toEqual(["level_3", ["ps-nadia"], "No level 3 of record: the directory's level 3 for the scope."]);
  });
});
