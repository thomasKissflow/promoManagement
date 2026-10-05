import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { promotionsPortfolioView } from "./promotions.logic";

describe("promotionsPortfolioView · Executive's Promotions on the seed", () => {
  const w = buildSeedWorld();
  const v = promotionsPortfolioView(w);

  it("groups every promotion, the groups' rows summing to the seed's total", () => {
    expect(v.stats.total).toBe(w.promotions.length);
    expect(v.groups.reduce((a, g) => a + g.rows.length, 0)).toBe(w.promotions.length);
    expect(v.stats.budget).toBe(w.promotions.reduce((a, p) => a + p.plannedSpend, 0));
  });

  it("computes the portfolio stats", () => {
    expect([v.stats.total, v.stats.budget, v.stats.inMarket, v.stats.awaitingDecision, v.stats.off]).toEqual([24, 6_130_000, 6, 8, 1]); // six activities in execution on the spine (D62)
  });

  it("keeps each group's rows sorted by start date, and its budget as the row sum", () => {
    for (const g of v.groups) {
      expect(g.rows.map((r) => r.start)).toEqual([...g.rows.map((r) => r.start)].sort());
      expect(g.budget).toBe(g.rows.reduce((a, r) => a + r.budget, 0));
    }
  });
});
