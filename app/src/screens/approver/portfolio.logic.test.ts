import { describe, expect, it } from "vitest";
import { ROLE_PERSON } from "@/app/identity";
import { buildSeedWorld } from "@/seed/world";
import { portfolioView } from "./portfolio.logic";

const ME = ROLE_PERSON.approver;

describe("portfolioView · Approver's Portfolio on the seed", () => {
  const w = buildSeedWorld();
  const v = portfolioView(w, ME);

  it("is the General Manager's level, over every approved promotion, largest value first", () => {
    expect(v.level).toBe(2);
    expect(v.rows.length).toBe(w.promotions.filter((p) => p.status === "approved").length);
    expect(v.rows.map((r) => r.value)).toEqual([...v.rows.map((r) => r.value)].sort((a, b) => b - a));
  });

  it("splits the portfolio above and below the threshold, summing back to the total", () => {
    expect([v.stats.total, v.stats.above, v.stats.below]).toEqual([12, 5, 7]);
    expect(v.stats.above + v.stats.below).toBe(v.stats.total);
    expect(v.stats.aboveValue + v.stats.belowValue).toBe(v.stats.value);
  });
});
