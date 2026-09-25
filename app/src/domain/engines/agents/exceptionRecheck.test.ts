import { describe, expect, it } from "vitest";
import type { AgentPolicy, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { alternatePlanLines, exceptionRecheck } from "./exceptionRecheck";

const policy = (w: World, patch: Partial<AgentPolicy> = {}): AgentPolicy => {
  const p = w.agentPolicies.find((x) => x.agent === "exception_worker");
  if (p === undefined) throw new Error("seed");
  return { ...p, ...patch };
};
const recheck = (w: World, lineId: string, pol = policy(w)) => exceptionRecheck(w, lineId, pol);

describe("exceptionRecheck on DN-PG-2291", () => {
  const w = buildSeedWorld();
  it("escalates the duplicate with the earlier line flagged", () => {
    expect(recheck(w, "DN-PG-2291-L5")).toMatchObject({ outcome: "escalated", duplicateOfLineId: "DN-PG-2244-L1", resolution: null, escalatedTo: "claims" });
  });
  it("cannot resolve the display line: 3 stores lack proof and 27% over is far beyond the widened 3%", () => {
    const d = recheck(w, "DN-PG-2291-L4");
    expect(d).toMatchObject({ outcome: "escalated", resolution: null, confidence: 0.65, policyApplied: { widenedTolerancePct: 0.03 } });
    expect(d.reasons[0]).toBe("Evidence: 11 of 14 stores verified; 3 blocked (AED 36,000 held).");
  });
});

describe("exceptionRecheck resolutions", () => {
  it("resolves a price-off line 2.5% over by the widened tolerance", () => {
    const w = buildSeedWorld();
    const l = w.claimLines.find((x) => x.id === "DN-PG-2291-L3");
    if (l === undefined) throw new Error("seed");
    l.claimedAmount = 102_500;
    expect(recheck(w, l.id)).toMatchObject({ outcome: "done", resolution: "widened_tolerance", confidence: 1, reasons: ["AED 2,500 over is within the widened 3% tolerance."] });
  });
  it("resolves a line with no plan link by alternate key (same SKU on the promotion)", () => {
    const w = buildSeedWorld();
    const l = w.claimLines.find((x) => x.id === "DN-PG-2291-L1");
    if (l === undefined) throw new Error("seed");
    l.promotionLineIds = [];
    expect(alternatePlanLines(w, l)).toEqual(["PRM-2026-0142-L1"]);
    expect(recheck(w, l.id)).toMatchObject({ outcome: "done", resolution: "alternate_key", promotionLineIds: ["PRM-2026-0142-L1"], reasons: ["Matched to PRM-2026-0142-L1 by SKU or store."] });
  });
  it("does nothing when switched off", () => {
    const w = buildSeedWorld();
    expect(recheck(w, "DN-PG-2291-L4", policy(w, { enabled: false }))).toMatchObject({ outcome: "skipped", reasons: ["Switched off in the Agent console."] });
  });
});
