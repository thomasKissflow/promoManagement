import { describe, expect, it } from "vitest";
import { matchClaimLine } from "@/domain/engines";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { claimRecordView } from "./claimRecord.logic";

describe("claimRecordView", () => {
  const w = buildSeedWorld();
  const v = claimRecordView(w, "DN-PG-2291");
  if (v === null) throw new Error("DN-PG-2291 missing");

  it("reads Act 2's deduction: 5 lines, AED 468,200, totals agreeing with the document", () => {
    expect([v.lines.length, v.claim.documentTotal, v.linesTotal, v.totalsAgree]).toEqual([5, 468_200, 468_200, true]);
    expect(v.extraction?.id).toBe("AI-EXN-DN-PG-2291");
    expect(v.intakeRun?.confidence).toBe(v.claim.intakeConfidence);
  });
  it("computes every line's checks and confidence now, with the 2C matching engine", () => {
    for (const l of v.lines) expect([l.match.confidence, l.match.checks]).toEqual([matchClaimLine(w, l.line.id).confidence, matchClaimLine(w, l.line.id).checks]);
  });
  it("shows the three price-off lines settled straight through for AED 277,400, as stored agent records", () => {
    const priceOff = v.lines.slice(0, 3);
    expect(priceOff.map((l) => l.stored.decision)).toEqual(["straight_through", "straight_through", "straight_through"]);
    expect(priceOff.reduce((a, l) => a + l.amounts.settled, 0)).toBe(277_400);
    expect(v.agentSettlements.map((s) => [s.settlement.id, s.settlement.amount, s.undoable])).toEqual([["STL-2026-0318", 277_400, true]]);
  });
  it("shows what the gate saw on the display line: 11 verified, 3 blocked with missed visits and no photo, AED 36,000 held", () => {
    const display = v.lines[3];
    expect(display.match.gate.heldAmount).toBe(36_000);
    const blocked = display.stores?.filter((s) => !s.verified) ?? [];
    expect(display.stores?.filter((s) => s.verified)).toHaveLength(11);
    expect(blocked.map((s) => [s.storeName, s.evidence, s.visit?.status])).toEqual([["Palmgate Silicon Oasis", null, "missed"], ["Palmgate Motor City", null, "missed"], ["Palmgate Al Qusais", null, "missed"]]);
    expect(display.stored.explanation?.id).toBe("AI-MX-DN-PG-2291-L4");
  });
  it("flags line 5 as the 22,800 duplicate of DN-PG-2244-L1", () => {
    const dup = v.lines[4];
    expect([dup.line.claimedAmount, dup.match.duplicateOfLineId, dup.anomalies.map((a) => a.kind)]).toEqual([22_800, "DN-PG-2244-L1", ["duplicate"]]);
  });
  it("returns null for an unknown claim, and lists accepted-but-unsettled amounts once an analyst accepts", async () => {
    expect(claimRecordView(w, "DN/NOPE")).toBeNull();
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    await svc.claims.decideLine({ lineId: "DN-PG-2291-L4", action: "accept", amount: 132_000, by: { kind: "human", personId: "ps-mariam" } });
    expect(claimRecordView(svc.debugWorld(), "DN-PG-2291")?.settleable).toEqual([{ lineId: "DN-PG-2291-L4", amount: 132_000 }]);
  });
});
