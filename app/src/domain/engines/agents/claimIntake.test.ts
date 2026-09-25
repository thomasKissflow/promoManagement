import { describe, expect, it } from "vitest";
import type { AgentPolicy } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { claimIntakeDecision } from "./claimIntake";

const w = buildSeedWorld();
const policy = (patch: Partial<AgentPolicy> = {}): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "claim_intake");
  if (p === undefined) throw new Error("seed");
  return { ...p, ...patch };
};

describe("claimIntakeDecision", () => {
  it("creates every seeded claim alone: confidence at or above 0.85, promotion identified, totals agree", () => {
    for (const c of w.claims) {
      const d = claimIntakeDecision({ intakeConfidence: c.intakeConfidence, promotionId: c.promotionId, documentTotal: c.documentTotal, lineAmounts: w.claimLines.filter((l) => l.claimId === c.id).map((l) => l.claimedAmount), policy: policy() });
      expect(d.action, c.id).toBe("create");
    }
  });
  it("escalates at 0.84 (the boundary is inclusive at 0.85), without a promotion, or when the totals disagree", () => {
    const base = { promotionId: "PRM-2026-0142", documentTotal: 468_200, lineAmounts: [99_400, 78_000, 100_000, 168_000, 22_800], policy: policy() };
    expect(claimIntakeDecision({ ...base, intakeConfidence: 0.85 }).action).toBe("create");
    expect(claimIntakeDecision({ ...base, intakeConfidence: 0.84 })).toMatchObject({ action: "escalate", escalatedTo: "claims", reasons: ["Extraction confidence 0.84 is below 0.85."] });
    expect(claimIntakeDecision({ ...base, intakeConfidence: 0.94, promotionId: null }).reasons).toEqual(["No promotion could be identified from the reference and period."]);
    expect(claimIntakeDecision({ ...base, intakeConfidence: 0.94, documentTotal: 468_000 })).toMatchObject({ action: "escalate", totalsDifference: 200, reasons: ["The lines add up to AED 468,200; the document says AED 468,000."] });
  });
  it("carries the intake confidence for the Agent Run record", () => {
    const base = { promotionId: "PRM-2026-0142", documentTotal: 100, lineAmounts: [100], policy: policy() };
    expect(claimIntakeDecision({ ...base, intakeConfidence: 0.94 }).confidence).toBe(0.94);
    expect(claimIntakeDecision({ ...base, intakeConfidence: 0.8 })).toMatchObject({ confidence: 0.8, escalatedTo: "claims" });
    expect(claimIntakeDecision({ ...base, intakeConfidence: null }).confidence).toBeNull();
  });
  it("skips when switched off and trusts manual entry (no confidence)", () => {
    const base = { intakeConfidence: null, promotionId: "PRM-2026-0142", documentTotal: 100, lineAmounts: [100] };
    expect(claimIntakeDecision({ ...base, policy: policy() }).action).toBe("create");
    expect(claimIntakeDecision({ ...base, policy: policy({ enabled: false }) }).outcome).toBe("skipped");
  });
});
