import { describe, expect, it } from "vitest";
import type { AgentPolicy, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { envelopePosition, envelopeWithPlan } from "../envelope";
import { budgetGuardian, reallocationCandidates, reallocationEffect } from "./budgetGuardian";

const NOW = "2026-09-24T09:00:00+04:00";
const policy = (w: World, patch: Partial<AgentPolicy> = {}): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "budget_guardian");
  if (p === undefined) throw new Error("seed");
  return { ...p, ...patch };
};
const ramadan = (w: World) => {
  const p = w.promotions.find((x) => x.id === "PRM-2027-0007");
  if (p === undefined) throw new Error("seed");
  return envelopeWithPlan(p, w.supportEnvelopes, w);
};

describe("reallocation candidates for Ramadan Hydration", () => {
  const w = buildSeedWorld();
  it("ranks the New Year flyer at Dunefresh first: unspent, not started, never measured for Halden there, and the largest", () => {
    const c = reallocationCandidates(w, "PRM-2027-0007", NOW);
    expect(c.slice(0, 3).map((x) => [x.lineId, x.mechanicId, x.spend, x.casesPerThousand])).toEqual([
      ["PRM-2026-0158-L12", "mech-flyer", 64_000, null],
      ["PRM-2026-0170-L12", "mech-flyer", 12_000, null],
      ["PRM-2026-0166-L5", "mech-display", 11_200, null]
    ]);
    expect(c.some((x) => x.partnerId === "rp-palmgate")).toBe(false);
  });
  it("still offers a line that only a void claim names", () => {
    const w2 = buildSeedWorld();
    const claim = w2.claims.find((c) => c.id === "DF-CLM-0612");
    const line = w2.claimLines.find((l) => l.claimId === "DF-CLM-0612");
    if (claim === undefined || line === undefined) throw new Error("seed");
    w2.claims.push({ ...structuredClone(claim), id: "DF-VOID-1", status: "void" });
    w2.claimLines.push({ ...structuredClone(line), id: "DF-VOID-1-L1", claimId: "DF-VOID-1", promotionId: "PRM-2026-0158", promotionLineIds: ["PRM-2026-0158-L12"] });
    expect(reallocationCandidates(w2, "PRM-2027-0007", NOW)[0].lineId).toBe("PRM-2026-0158-L12");
  });
  it("puts measured mechanics after unproven ones, lowest return first", () => {
    const c = reallocationCandidates(w, "PRM-2027-0007", NOW);
    const measured = c.filter((x) => x.casesPerThousand !== null).map((x) => x.casesPerThousand as number);
    expect(measured.length).toBeGreaterThan(0);
    expect([...measured].sort((a, b) => a - b)).toEqual(measured);
  });
});

describe("budgetGuardian", () => {
  it("warns at 97% and proposes AED 40,000 from the flyer (at most 60% of the line, nearest AED 10,000), escalating to Commercial Finance", () => {
    const w = buildSeedWorld();
    const d = budgetGuardian({ position: ramadan(w), candidates: reallocationCandidates(w, "PRM-2027-0007", NOW), policy: policy(w) });
    expect(d).toMatchObject({ action: "warn", outcome: "escalated", escalatedTo: "finance", utilisationWithPlan: 0.9708, policyApplied: { warnPct: 0.9, holdPct: 1, maxLineCutShare: 0.6 } });
    expect(d.proposal).toEqual({ lineId: "PRM-2026-0158-L12", promotionId: "PRM-2026-0158", amount: 40_000, utilisationAfter: 0.9542 });
    expect(d.reasons).toEqual(["This plan takes the envelope to 97% of its cap.", "Moving AED 40,000 from PRM-2026-0158-L12 brings it to 95.4%."]);
  });
  it("matches the stored proposal: moving AED 40,000 leaves 2,290,000 (95.4%, below 96%)", () => {
    expect(reallocationEffect(ramadan(buildSeedWorld()), 40_000)).toEqual({ committedAfter: 2_290_000, utilisationAfter: 0.9542 });
  });
  it("caps the amount at what reaches the warn share, never above the line, and proposes nothing that rounds to 0", () => {
    const w = buildSeedWorld();
    const env = w.supportEnvelopes.find((e) => e.id === "env-hal-fy27h1");
    if (env === undefined) throw new Error("seed");
    const line = (lineId: string, spend: number) => ({ lineId, promotionId: "PRM-T", partnerId: "rp-dunefresh", mechanicId: "mech-flyer", spend, casesPerThousand: null });
    // 1,720,000 + 470,000 = 2,190,000: the 30,000 back to the 90% warn share is less than 60% of 64,000.
    expect(budgetGuardian({ position: envelopePosition(env, w, { preview: 470_000 }), candidates: [line("L-A", 64_000)], policy: policy(w) }).proposal).toEqual({ lineId: "L-A", promotionId: "PRM-T", amount: 30_000, utilisationAfter: 0.9 });
    // 60% of 9,000 = 5,400 rounds to 10,000, more than the line: capped at 9,000. 60% of 8,000 = 4,800 rounds to 0: no proposal.
    expect(budgetGuardian({ position: ramadan(w), candidates: [line("L-B", 9_000)], policy: policy(w) }).proposal?.amount).toBe(9_000);
    expect(budgetGuardian({ position: ramadan(w), candidates: [line("L-C", 8_000)], policy: policy(w) }).proposal).toBeNull();
    expect(budgetGuardian({ position: ramadan(w), candidates: [line("L-D", 64_000)], policy: policy(w, { values: {} }) }).policyApplied).toEqual({ warnPct: 0.9, holdPct: 1, maxLineCutShare: 0.6 });
  });
  it("holds above the cap, stays quiet below the warn share and is silent when switched off", () => {
    const w = buildSeedWorld();
    const env = w.supportEnvelopes.find((e) => e.id === "env-hal-fy27h1");
    if (env === undefined) throw new Error("seed");
    expect(budgetGuardian({ position: envelopePosition(env, w, { preview: 700_000 }), candidates: [], policy: policy(w) })).toMatchObject({ action: "hold", proposal: null, reasons: ["Held: this plan takes the envelope to 101% of its cap."] });
    expect(budgetGuardian({ position: envelopePosition(env, w, { preview: 439_999 }), candidates: [], policy: policy(w) })).toMatchObject({ action: "none", outcome: "skipped" });
    expect(budgetGuardian({ position: envelopePosition(env, w, { preview: 440_000 }), candidates: [], policy: policy(w) }).action).toBe("warn");
    expect(budgetGuardian({ position: ramadan(w), candidates: [], policy: policy(w, { enabled: false }) })).toMatchObject({ outcome: "skipped", reasons: ["Switched off in the Agent console."] });
  });
});
