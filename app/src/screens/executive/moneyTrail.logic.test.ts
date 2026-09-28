import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { moneyTrailHeadline, moneyTrailView } from "./moneyTrail.logic";

describe("moneyTrailView · Executive's Money trail on the seed", () => {
  const w = buildSeedWorld();
  const v = moneyTrailView(w);

  it("computes the five stages from committed to settled", () => {
    expect(v.stages.map((s) => s.key)).toEqual(["committed", "claimed", "validated", "caught", "settled"]);
    expect(v.totals).toEqual({ committed: 4_770_000, claimed: 1_431_050, validated: 1_220_650, caught: 19_600, settled: 1_220_650 });
  });

  it("writes a headline from the totals", () => {
    expect(moneyTrailHeadline(v)).toBe("AED 4.8M committed, AED 1.4M claimed back, AED 19.6K disputed or caught before payment.");
  });

  it("lists claims sorted by claimed value, largest first, with retailer, promotion and status", () => {
    expect(v.claims.length).toBeGreaterThan(0);
    expect(v.claims[0].id).toBe("DN-PG-2291");
    expect([...v.claims].sort((a, b) => b.claimed - a.claimed)).toEqual(v.claims);
    expect(v.claims.every((c) => c.claimed >= c.validated)).toBe(true);
  });
});
