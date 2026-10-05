import { describe, expect, it } from "vitest";
import { claimCycleFromDecisions, exceptionQueue } from "@/domain/engines";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { deskView } from "./desk.logic";

describe("deskView", () => {
  const w = buildSeedWorld();
  const v = deskView(w, DEMO_DESIGN_NOW, DEMO_DESIGN_NOW);

  it("ranks the exception queue by value at risk, straight from the engine", () => {
    expect(v.exceptions.map((x) => [x.claimLineId, x.valueAtRisk, x.confidence])).toEqual(exceptionQueue(w).map((x) => [x.claimLineId, x.valueAtRisk, x.confidence]));
    expect(v.exceptions.map((x) => x.valueAtRisk)).toEqual([36_000, 22_800]);
    expect(v.valueAtRisk).toBe(58_800);
  });
  it("keeps the Exception Queue Worker's escalation as a stored record on each line", () => {
    expect(v.exceptions.map((x) => x.escalation?.id)).toEqual(["AR-EXC-DN-PG-2291-L4", "AR-EXC-DN-PG-2291-L5"]);
    expect(v.exceptions[1].escalation?.outcome).toBe("escalated");
  });
  it("adds up the desk's figures on the new spine: deductions to work, finance review, the cycle and the Settler's share from line decisions", () => {
    // The six overnight deductions at matching (D55): 468,200 + 48,300 + 30,600 + 54,400 + 34,500 + 40,800.
    expect(v.openDeductions).toEqual({ count: 6, amount: 676_800, atIntake: 0 });
    expect(v.undecidedValue).toBe(36_000 + 132_000 + 22_800);
    expect(v.financeQueue.map((f) => [f.id, f.steps])).toEqual([["PRM-2026-0145", ["Finance review"]]]);
    expect(v.cycleDays).toBe(claimCycleFromDecisions(w).averageDays);
    expect(v.cycleDays).toBe(4.2);
    const decided = w.claimLines.filter((l) => l.match?.decidedBy !== null && l.match?.decidedBy !== undefined && l.acceptedAmount > 0);
    const byAgent = decided.filter((l) => l.match?.decidedBy?.kind === "agent").reduce((a, l) => a + l.acceptedAmount, 0);
    expect(byAgent).toBeGreaterThanOrEqual(486_000);
    expect([v.clearedAmount, v.clearedBySettler]).toEqual([byAgent, byAgent / decided.reduce((a, l) => a + l.acceptedAmount, 0)]);
    expect([v.openDisputes, v.slaPast]).toEqual([3, 1]);
    expect(v.disputesBySla.map((d) => [d.dispute.id, d.clock.tone])).toEqual([["DSP-2026-027", "critical"], ["DSP-2026-029", "neutral"], ["DSP-2026-030", "neutral"]]);
  });
  it("shows an all-clear once the analyst has decided both exceptions", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const by = { kind: "human" as const, personId: "ps-mariam" };
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 132_000, by });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "dispute", amount: 36_000, by, dispute: { reason: "missing_evidence", slaDays: 10 } });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L5", action: "dispute", amount: 22_800, by, dispute: { reason: "duplicate", slaDays: 10 } });
    const after = deskView(svc.debugWorld(), DEMO_DESIGN_NOW, DEMO_DESIGN_NOW);
    expect([after.exceptions, after.undecidedValue, after.openDisputes]).toEqual([[], 0, 5]);
    expect(after.openDisputedValue - v.openDisputedValue).toBe(58_800);
  });
});
