// Seed slice S2 (rebase Phase 2): the 24 trade activities, their lines, and the Act 6–8 numbers on the new spine.
import { describe, expect, it } from "vitest";
import { PHASE_3_STAGE_CODES, type TradeActivity, type World } from "@/domain/types";
import {
  budgetGuardian, envelopeWithPlan, isTradeActivity, reallocationCandidates, reallocationEffect, stageAfter, taxLines
} from "@/domain/engines";
import { buildSeedWorld } from "./world";

const NOW = "2026-09-24T09:00:00+04:00";

function activity(w: World, id: string): TradeActivity {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined || !isTradeActivity(p)) throw new Error(`no trade activity ${id}`);
  return p;
}

describe("seed slice S2: the 24 promotions as trade activities", () => {
  const w = buildSeedWorld();

  // Slice S3 (rebase Phase 3) moves PRM-2026-0145 from execution to finance review: SQ-DN-3290 was decided and linked on
  // 22 Sep (checklist §2.1). Every other activity stands where S2 put it.
  it("puts every promotion on the new spine, spread across the Phase 2 stages", () => {
    expect(w.promotions.every(isTradeActivity)).toBe(true);
    expect(Object.fromEntries(w.promotions.map((p) => [p.id, p.tradeActivity?.stageCode]))).toEqual({
      "PRM-2026-0131": "ACT.DONE", "PRM-2026-0133": "ACT.DONE", "PRM-2026-0135": "ACT.DONE", "PRM-2026-0137": "ACT.REVIEW",
      "PRM-2026-0142": "ACT.EXEC", "PRM-2026-0144": "ACT.EXEC", "PRM-2026-0145": "ACT.FIN", "PRM-2026-0147": "ACT.EXEC", "PRM-2026-0149": "ACT.EXEC", "PRM-2026-0150": "ACT.EXEC", "PRM-2026-0151": "ACT.EXEC",
      "PRM-2026-0152": "ACT.ACCEPT", "PRM-2026-0153": "ACT.READY", "PRM-2026-0156": "ACT.REQ", "PRM-2026-0157": "ACT.L2", "PRM-2026-0158": "ACT.HOLD", "PRM-2026-0161": "ACT.APPROVED",
      "PRM-2026-0163": "ACT.FUNDS", "PRM-2026-0166": "ACT.L2_OD", "PRM-2026-0168": "ACT.CANCELLED", "PRM-2026-0170": "ACT.FUNDS", "PRM-2026-0172": "ACT.PRINCIPAL_RET",
      "PRM-2026-0174": "ACT.REQ", "PRM-2027-0007": "ACT.REQ"
    });
    const beforeFinance = new Set(w.promotions.map((p) => p.tradeActivity?.stageCode).filter((c) => c !== undefined && !PHASE_3_STAGE_CODES.includes(c) && c !== "ACT.CANCELLED"));
    expect(beforeFinance).toEqual(new Set(["ACT.REQ", "ACT.FUNDS", "ACT.L2", "ACT.L2_OD", "ACT.PRINCIPAL_RET", "ACT.APPROVED", "ACT.ACCEPT", "ACT.READY", "ACT.HOLD"]));
  });

  it("has one overdue twin, one principal return, one customer hold, one send-back and one cancellation, each with its facts", () => {
    const twin = activity(w, "PRM-2026-0166").tradeActivity;
    expect([twin.levels[1].slaBreached, twin.stageEnteredAt]).toEqual([true, "2026-09-22T06:00:00+04:00"]);
    expect(w.promotions.filter((p) => p.tradeActivity?.levels.some((l) => l.slaBreached))).toHaveLength(1);
    const ret = activity(w, "PRM-2026-0172").tradeActivity;
    expect(ret.principalDecision).toMatchObject({ outcome: "disputed", byId: "ps-claire", at: "2026-09-23T12:00:00+04:00" });
    expect(ret.levels.filter((l) => l.approvedById !== null).map((l) => [l.level, l.approvedById])).toEqual([[2, "ps-khalid"], [4, "ps-tariq"]]);
    const hold = activity(w, "PRM-2026-0158").tradeActivity;
    expect([hold.activityStatus, hold.holdReason]).toEqual(["on_hold_by_customer", "Dunefresh asked to hold the New Year stacks until its January planogram is confirmed."]);
    expect(activity(w, "PRM-2026-0156").tradeActivity).toMatchObject({ sendBackCount: 1, stageEnteredAt: "2026-09-10T10:30:00+04:00" });
    expect(activity(w, "PRM-2026-0168").tradeActivity.cancellation).toMatchObject({ activityCancelled: true, cancelPhase: "before_start", cancelRaisedById: "ps-arjun" });
  });

  it("routes activities submitted before the rebase under Lean (today's tiers: funds review, then the amount tier), from the directory", () => {
    const routed = w.promotions.filter((p) => p.tradeActivity?.routing != null);
    expect(routed).toHaveLength(22);
    expect(new Set(routed.map((p) => p.tradeActivity?.routing?.snapshot.preset))).toEqual(new Set(["lean"]));
    expect(routed.every((p) => p.tradeActivity?.routing?.fundsReview === true)).toBe(true);
    // Summer Chill: 420,000 at a strategic account → level 2 (150–500K) and level 4 (strategic), then Halden.
    const sc = activity(w, "PRM-2026-0142").tradeActivity;
    expect(sc.levels.map((l) => [l.approverIds, l.approvedById])).toEqual([[[], null], [["ps-khalid"], "ps-khalid"], [[], null], [["ps-tariq"], "ps-tariq"]]);
    expect(sc.principalDecision).toMatchObject({ outcome: "approved", byId: "ps-daniel" });
    // Who needed an authority approver before needs a level now, and the reverse.
    for (const p of routed.filter((x) => x.status === "approved" || x.status === "closed")) {
      const levels = p.tradeActivity?.levels.filter((l) => l.approverIds.length > 0).length ?? 0;
      expect(levels > 0, p.id).toBe(p.approvals.some((a) => a.step === "authority"));
    }
  });

  it("copies the scope, type and checkpoints from the masters", () => {
    const rh = activity(w, "PRM-2027-0007").tradeActivity;
    expect(rh).toMatchObject({
      legalEntityId: "le-main", salesUnitId: "su-central", accountLevel: "chain", customerGroup: "modern_trade", outletClass: "hypermarket", customerChain: "CH-PALMGATE",
      settlementAccount: "STA-2001", activityTypeId: "at-seasonal", activityTypeName: "Seasonal festival", postingClass: "service", cofundingPct: 60, currency: "AED",
      activityOrigin: "next_cycle_planner", principalCheckpoint: "post_approval", customerEngagement: "portal", readinessRequired: true, reviewRequired: true, routing: null
    });
    expect(activity(w, "PRM-2026-0170").tradeActivity).toMatchObject({ accountLevel: "account", settlementAccount: null, customerEngagement: "portal" });
    expect(activity(w, "PRM-2026-0150").tradeActivity).toMatchObject({ accountLevel: "account", customerGroup: "traditional_trade", customerEngagement: "notify_only" });
  });

  it("gives every line its brand, type and per-line tax; the header tax is the sum of the rounded lines", () => {
    expect(w.promotionLines.every((l) => l.tradeLine !== undefined && l.tradeLine.contributionAmount === l.plannedSpend)).toBe(true);
    const entity = w.legalEntities[0];
    for (const p of w.promotions) {
      const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
      const tax = taxLines(lines.map((l) => ({ id: l.id, amount: l.plannedSpend, classCode: l.tradeLine?.taxClass ?? null })), w.taxClasses, entity, "net");
      expect(lines.map((l) => [l.tradeLine?.taxAmount, l.tradeLine?.amountInclTax]), p.id).toEqual(tax.lines.map((t) => [t.tax, t.gross]));
      expect([p.tradeActivity?.plannedTax, p.tradeActivity?.plannedSpendInclTax], p.id).toEqual([tax.tax, tax.gross]);
    }
    expect([activity(w, "PRM-2027-0007").tradeActivity.plannedTax, activity(w, "PRM-2027-0007").tradeActivity.plannedSpendInclTax]).toEqual([30_500, 640_500]);
    const lumpSum = w.promotionLines.filter((l) => l.tradeLine?.lineType === "lump_sum");
    expect(lumpSum.map((l) => [l.id, l.plannedSpend])).toEqual([["PRM-2026-0133-L17", 8_000], ["PRM-2026-0158-L12", 64_000], ["PRM-2026-0170-L12", 12_000]]);
    expect(w.promotionLines.find((l) => l.id === "PRM-2026-0142-L1")?.tradeLine).toMatchObject({ brandId: "br-halden-chill", subCategoryId: "cat-juices", lineType: "quantity", taxRatePct: 5, lineKpi: "Incremental cases over baseline" });
  });
});

describe("Acts 6–8 on the new spine keep their story numbers", () => {
  it("Act 6: Ramadan Hydration, 60% co-funded, takes Halden FY27 H1 to 97%; the Guardian's 40,000 brings it to 95.4%", () => {
    const w = buildSeedWorld();
    const rh = activity(w, "PRM-2027-0007");
    const env = envelopeWithPlan(rh, w.supportEnvelopes, w);
    expect([rh.tradeActivity.cofundingPct, rh.plannedSpend, env.committedWithPreview, Math.round(env.utilisationWithPreview * 100)]).toEqual([60, 610_000, 2_330_000, 97]);
    const policy = w.agentPolicies.find((p) => p.agent === "budget_guardian");
    if (policy === undefined) throw new Error("seed");
    const d = budgetGuardian({ position: env, candidates: reallocationCandidates(w, rh.id, NOW), policy });
    expect([d.proposal?.lineId, d.proposal?.amount, Math.round(reallocationEffect(env, d.proposal?.amount ?? 0).utilisationAfter * 1000) / 10]).toEqual(["PRM-2026-0158-L12", 40_000, 95.4]);
    expect(w.promotionLines.find((l) => l.id === "PRM-2027-0007-L1")?.tradeLine?.brandId).toBe("br-orchard-crisps");
  });

  it("Act 8: Autumn Crisps Display is approved, accepted on Palmgate's portal and in readiness because its type requires it; execution follows", () => {
    const w = buildSeedWorld();
    const a = activity(w, "PRM-2026-0153");
    expect(a.tradeActivity).toMatchObject({ stageCode: "ACT.READY", agreementIssued: true, activityStatus: "confirmed_in_progress", readinessRequired: true, customerEngagement: "portal" });
    expect(a.tradeActivity.principalDecision).toMatchObject({ outcome: "approved", byId: "ps-claire" });
    expect(w.tradeTerms.find((t) => t.promotionId === a.id)?.status).toBe("accepted");
    expect(stageAfter(a, "ACT.READY")).toBe("ACT.EXEC");
    expect(w.storeReadiness.filter((r) => r.promotionId === a.id)).toHaveLength(14);
  });
});
