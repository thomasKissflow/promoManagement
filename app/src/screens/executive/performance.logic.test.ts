import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { performanceView } from "./performance.logic";

const NOW = DEMO_DESIGN_NOW;

describe("performanceView · Executive's Performance on the seed", () => {
  const w = buildSeedWorld();
  const v = performanceView(w, NOW);

  it("lists every reviewable promotion, most recently ended first", () => {
    expect(v.rows.length).toBe(8);
    expect(v.rows.map((r) => r.end)).toEqual([...v.rows.map((r) => r.end)].sort().reverse());
    expect(v.stats.reviewed).toBe(8);
  });

  it("computes performance stats from the reviewed set", () => {
    expect(v.stats).toEqual({ reviewed: 8, avgNetUpliftPct: 0.3, totalNetIncrementalUnits: 27353.03, totalSpend: 1_620_000, positiveRoi: 0 });
  });

  it("returns by mechanic across the same reviewable set, flyers ranked first", () => {
    expect(v.mechanics.length).toBeGreaterThan(0);
    expect(v.mechanics[0]).toMatchObject({ mechanicId: "mech-flyer" });
    expect(v.mechanics[0].casesPerThousand).toBeGreaterThan(0);
    expect([...v.mechanics].sort((a, b) => b.casesPerThousand - a.casesPerThousand)).toEqual(v.mechanics);
  });
});
