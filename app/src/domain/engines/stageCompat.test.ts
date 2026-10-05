import { describe, expect, it } from "vitest";
import { ACTIVITY_STAGE_CODES, STAGE_COMPAT, type World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import {
  activityStageCode, authorityForPromotion, caughtBeforePayment, claimCycle, envelopePosition, evidenceCoverage, executionStatus, legacyMatchesStage, legacyStageStatus,
  predictBounce, reviewedBeforeNext, stageCodeForLegacy
} from "./index";

const NOW = "2026-09-24T09:00:00+04:00";

/** The seed world as the legacy services would hold it: no trade-activity or activity-line fields at all. */
function legacyOnly(): World {
  const w = buildSeedWorld();
  for (const p of w.promotions) delete p.tradeActivity;
  for (const l of w.promotionLines) delete l.tradeLine;
  return w;
}

describe("the compatibility map: stage codes ↔ the legacy stage and status", () => {
  it("covers every activity stage code of the Phase 1 stage map, in graph order", () => {
    const w = buildSeedWorld();
    expect(w.stageMap.filter((s) => s.process === "activity").map((s) => s.stageCode)).toEqual([...ACTIVITY_STAGE_CODES]);
    expect(Object.keys(STAGE_COMPAT)).toEqual([...ACTIVITY_STAGE_CODES]);
  });

  it("keeps every seeded activity's legacy stage and status exactly as it was", () => {
    const w = buildSeedWorld();
    const before = legacyOnly();
    for (const p of w.promotions) {
      const code = p.tradeActivity?.stageCode;
      expect(code, p.id).toBeDefined();
      expect(legacyMatchesStage(p), `${p.id} at ${code}`).toBe(true);
      expect(legacyStageStatus(code ?? "ACT.REQ", p)).toEqual({ stage: p.stage, status: p.status });
      expect({ stage: p.stage, status: p.status }).toEqual((({ stage, status }) => ({ stage, status }))(before.promotions.find((x) => x.id === p.id) ?? p));
    }
  });

  it("gives each code its default legacy reading when the record holds none the code allows", () => {
    expect(legacyStageStatus("ACT.EXEC")).toEqual({ stage: "execute", status: "approved" });
    expect(legacyStageStatus("ACT.EXEC", { stage: "settle", status: "approved" })).toEqual({ stage: "settle", status: "approved" });
    expect(legacyStageStatus("ACT.L2_OD", { stage: "build", status: "draft" })).toEqual({ stage: "approve", status: "pending_authority" });
    expect(legacyStageStatus("ACT.FUNDS")).toEqual({ stage: "approve", status: "pending_funds" });
    expect(legacyStageStatus("ACT.PRINCIPAL")).toEqual({ stage: "approve", status: "pending_authority" });
    expect(legacyStageStatus("ACT.REQ")).toEqual({ stage: "proposal", status: "draft" });
    expect(legacyStageStatus("ACT.REQ", undefined, { sendBackCount: 1 })).toEqual({ stage: "build", status: "sent_back" });
    expect(legacyStageStatus("ACT.PRINCIPAL_RET")).toEqual({ stage: "build", status: "sent_back" });
    expect(legacyStageStatus("ACT.HOLD")).toEqual({ stage: "publish", status: "approved" });
    expect(legacyStageStatus("ACT.CANCELLED", { stage: "approve", status: "pending_funds" })).toEqual({ stage: "approve", status: "rejected" });
    expect(legacyStageStatus("ACT.DONE")).toEqual({ stage: "closed", status: "closed" });
  });

  it("reads a record with no trade-activity fields through its legacy stage and status, and round-trips every seeded pair", () => {
    const w = legacyOnly();
    expect(w.promotions.map((p) => [p.id, activityStageCode(p)]).filter(([id]) => ["PRM-2026-0142", "PRM-2026-0157", "PRM-2026-0163", "PRM-2026-0168", "PRM-2026-0156"].includes(id))).toEqual([
      ["PRM-2026-0142", "ACT.EXEC"], ["PRM-2026-0156", "ACT.REQ"], ["PRM-2026-0157", "ACT.L1"], ["PRM-2026-0163", "ACT.FUNDS"], ["PRM-2026-0168", "ACT.CANCELLED"]
    ]);
    for (const p of w.promotions) {
      expect(legacyMatchesStage(p), p.id).toBe(true);
      expect(legacyStageStatus(stageCodeForLegacy(p.stage, p.status), p)).toEqual({ stage: p.stage, status: p.status });
    }
  });

  it("leaves every legacy engine's numbers unchanged: envelopes, authority, bounce, execution and the cockpit read the same with or without the new fields", () => {
    const w = buildSeedWorld();
    const old = legacyOnly();
    for (const env of w.supportEnvelopes) expect(envelopePosition(env, w), env.id).toEqual(envelopePosition(env, old));
    for (const p of w.promotions) {
      const q = old.promotions.find((x) => x.id === p.id) ?? p;
      expect(authorityForPromotion(p, w), p.id).toEqual(authorityForPromotion(q, old));
      expect(predictBounce(w, p.id), p.id).toEqual(predictBounce(old, p.id));
      expect(executionStatus(p, w.evidence, w.storeVisits), p.id).toEqual(executionStatus(q, old.evidence, old.storeVisits));
    }
    expect([claimCycle(w), evidenceCoverage(w), caughtBeforePayment(w), reviewedBeforeNext(w, NOW)]).toEqual([claimCycle(old), evidenceCoverage(old), caughtBeforePayment(old), reviewedBeforeNext(old, NOW)]);
  });
});
