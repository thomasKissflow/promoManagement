// The trade activity on the move, with the seed's real values (seed slice S2).
import { describe, expect, it } from "vitest";
import type { Promotion, TradeActivity } from "@/domain/types";
import { addDays } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { activityNotices, buildTradeActivity, buildTradeLine, enterStage, myActivityTasks, stageAssignees, syncLegacyStage } from "./activityFlow";

const w = buildSeedWorld();
const get = (id: string) => structuredClone(w.promotions.find((p) => p.id === id)) as TradeActivity;

describe("who holds the current step (no REST my-tasks list, P7)", () => {
  it("names the level's approvers of record, the escalation on the twin, the role queue in scope, or the initiator", () => {
    expect(stageAssignees(get("PRM-2026-0157"), w)).toMatchObject({ personIds: ["ps-grace"], roles: [] });
    expect(stageAssignees(get("PRM-2026-0166"), w).personIds).toEqual(["ps-khalid", "ps-nadia"]);
    expect(stageAssignees(get("PRM-2026-0163"), w)).toMatchObject({ personIds: ["ps-arjun"], roles: ["finance"] });
    // Customer steps are filtered to the account's own people; readiness adds the initiator.
    expect(stageAssignees(get("PRM-2026-0152"), w).personIds).toEqual(["ps-faisal"]);
    expect(stageAssignees(get("PRM-2026-0153"), w).personIds).toEqual(["ps-faisal", "ps-rania"]);
    expect(stageAssignees(get("PRM-2026-0172"), w).personIds).toEqual(["ps-rania"]);
    expect(stageAssignees(get("PRM-2026-0168"), w).personIds).toEqual([]);
  });

  it("lists a person's open activities by those fields", () => {
    expect(myActivityTasks(w, "ps-faisal").map((p) => p.id)).toEqual(["PRM-2026-0152", "PRM-2026-0153"]);
    expect(myActivityTasks(w, "ps-nadia").map((p) => p.id)).toEqual(["PRM-2026-0166"]);
  });
});

describe("entering a stage and keeping legacy writes in step", () => {
  it("sets the code, the entry time and the legacy stage and status the compatibility map gives", () => {
    const p = get("PRM-2026-0157");
    enterStage(p, "ACT.REQ", DEMO_DESIGN_NOW);
    expect([p.tradeActivity.stageCode, p.tradeActivity.stageEnteredAt, p.stage, p.status]).toEqual(["ACT.REQ", DEMO_DESIGN_NOW, "proposal", "draft"]);
    const exec = get("PRM-2026-0161");
    enterStage(exec, "ACT.EXEC", DEMO_DESIGN_NOW, 5);
    expect([exec.stage, exec.tradeActivity.proofDueAt]).toEqual(["execute", addDays(exec.end, 5)]);
  });

  it("moves the stage code when a legacy write moved the legacy status: pending authority is the first level that runs", () => {
    const p = get("PRM-2026-0163") as Promotion;
    p.status = "pending_authority";
    expect(syncLegacyStage(p, DEMO_DESIGN_NOW)).toBe("ACT.L2");
    const q = get("PRM-2026-0161") as Promotion;
    q.stage = "review";
    expect([syncLegacyStage(q, DEMO_DESIGN_NOW), q.tradeActivity?.reviewRequired]).toEqual(["ACT.REVIEW", true]);
    expect(syncLegacyStage(get("PRM-2026-0142"), DEMO_DESIGN_NOW)).toBeNull();
  });
});

describe("a new activity's fields", () => {
  it("derives scope from the account, the type from the first line's mechanic, tax per line from the brand's class", () => {
    const base = get("PRM-2027-0007");
    const lines = w.promotionLines.filter((l) => l.promotionId === base.id).map((l) => ({ ...l, tradeLine: buildTradeLine(l, base, w, base.tradeActivity.legalEntityId) }));
    const ta = buildTradeActivity(base, lines, w, {}, DEMO_DESIGN_NOW);
    expect(ta).toMatchObject({ stageCode: "ACT.REQ", stageEnteredAt: DEMO_DESIGN_NOW, legalEntityId: base.tradeActivity.legalEntityId, salesUnitId: base.tradeActivity.salesUnitId, cofundingPct: null, routing: null });
    expect(ta.plannedTax).toBe(base.tradeActivity.plannedTax);
    expect(buildTradeActivity(base, lines, w, { activityTypeId: "at-flyer", cofundingPct: 60 }, DEMO_DESIGN_NOW)).toMatchObject({ activityTypeId: "at-flyer", activityTypeName: "Flyer promotion", readinessRequired: false, reviewRequired: true, cofundingPct: 60 });
  });
});

describe("notices from the notification rules", () => {
  it("addresses the current level's approvers, the escalation, and the principal's trade contact, with the template filled", () => {
    const p = get("PRM-2026-0157");
    const pending = activityNotices(w, "level_pending", p, { at: DEMO_DESIGN_NOW });
    expect(pending.map((n) => [n.recipientPersonId, n.subject, n.channel, n.record])).toEqual([["ps-grace", `${p.name} (${p.id}): level 2 approval pending`, "in_app", { flow: "promotions", id: p.id }]]);
    expect(activityNotices(w, "escalated", p, { at: DEMO_DESIGN_NOW }).map((n) => n.recipientPersonId)).toEqual(["ps-nadia", "ps-grace"]);
    const principal = activityNotices(w, "principal_approval_needed", get("PRM-2027-0007"), { at: DEMO_DESIGN_NOW, amountText: "AED 610,000" });
    expect(principal.map((n) => [n.recipientPersonId, n.channel])).toEqual([["ps-daniel", "email"]]);
    expect(principal[0]?.body).toContain("(AED 610,000, co-funded at 60%)");
  });
});
