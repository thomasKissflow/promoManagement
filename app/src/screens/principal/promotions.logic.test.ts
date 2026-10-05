import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/time";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { principalPromotionsView } from "./promotions.logic";

const NOW = DEMO_DESIGN_NOW;

describe("principalPromotionsView", () => {
  const w = buildSeedWorld();
  const v = principalPromotionsView(w, NOW, "pr-halden");

  it("lists only Halden's own promotions, most recent window first", () => {
    expect(v.rows.every((r) => r.promotion.principalId === "pr-halden")).toBe(true);
    expect(v.rows.length).toBe(w.promotions.filter((p) => p.principalId === "pr-halden").length);
    const starts = v.rows.map((r) => r.promotion.start);
    expect(starts).toEqual([...starts].sort().reverse());
  });

  it("names the retailer and brand on each row, and labels the status", () => {
    const row = v.rows.find((r) => r.promotion.id === "PRM-2026-0142");
    expect(row?.partnerName).toBe("Palmgate Hypermarkets");
    expect(row?.brandName).toBe("Halden Chill");
    expect(row?.statusLabel).toBeTruthy();
  });

  it("sums the total budget to the plannedSpend of Halden's own promotions", () => {
    const mine = w.promotions.filter((p) => p.principalId === "pr-halden");
    expect(v.totalBudget).toBeCloseTo(mine.reduce((a, p) => a + p.plannedSpend, 0), 6);
  });

  it("counts in market (execution, window open) and upcoming (approved to on hold, not started) by stage code (D62)", () => {
    const mine = w.promotions.filter((p) => p.principalId === "pr-halden");
    const code = (p: (typeof mine)[number]) => p.tradeActivity?.stageCode ?? "";
    expect(v.inMarket).toBe(mine.filter((p) => ["ACT.EXEC", "ACT.EXEC_LATE"].includes(code(p)) && p.start <= NOW && NOW < addDays(p.end, 1)).length);
    expect(v.upcoming).toBe(mine.filter((p) => ["ACT.APPROVED", "ACT.ACCEPT", "ACT.READY", "ACT.HOLD"].includes(code(p)) && p.start > NOW).length);
    expect(v.upcoming).toBeGreaterThan(0);
    expect(v.rows.find((r) => r.promotion.id === "PRM-2026-0142")).toMatchObject({ statusLabel: "In execution", group: "in_market" });
    expect(v.rows.find((r) => r.promotion.id === "PRM-2026-0145")).toMatchObject({ statusLabel: "Finance review", group: "finance" });
  });

  it("never sees another principal's promotions", () => {
    expect(v.rows.some((r) => r.promotion.principalId === "pr-orchardline")).toBe(false);
    const orchard = principalPromotionsView(w, NOW, "pr-orchardline");
    expect(orchard.rows.some((r) => r.promotion.principalId === "pr-halden")).toBe(false);
  });
});
