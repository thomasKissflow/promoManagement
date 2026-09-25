import { describe, expect, it } from "vitest";
import { claimCycle, exceptionQueue } from "@/domain/engines";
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
  it("adds up the desk's figures from records", () => {
    expect(v.openClaimValue).toBe(36_000 + 132_000 + 22_800);
    expect(v.cycleDays).toBe(claimCycle(w).averageDays);
    const settled = w.settlements.filter((s) => s.status !== "reversed");
    expect(v.straightThrough).toBeCloseTo(settled.filter((s) => s.approvedBy.kind === "agent").reduce((a, s) => a + s.amount, 0) / settled.reduce((a, s) => a + s.amount, 0), 10);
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
    expect([after.exceptions, after.openClaimValue, after.openDisputes]).toEqual([[], 0, 5]);
    expect(after.openDisputedValue - v.openDisputedValue).toBe(58_800);
  });
});
