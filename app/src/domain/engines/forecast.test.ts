import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { FORECAST_RANGE, forecastPromotion, learnReturns, pooledReturns, reviewablePromotionIds } from "./forecast";
import { upliftReview } from "./uplift";

const NOW = "2026-09-24T09:00:00+04:00";

describe("learned returns", () => {
  it("pools incremental cases per AED 1,000 over reviews (Σ incremental ÷ Σ spend)", () => {
    const m = (mechanicId: string, spend: number, incrementalUnits: number) => ({ mechanicId, spend, incrementalUnits, incrementalMargin: 0, roi: 0, casesPerThousand: 0 });
    const pooled = pooledReturns([
      { promotionId: "A", byMechanic: [m("mech-display", 100_000, 2_000), m("mech-flyer", 10_000, 100)] },
      { promotionId: "B", byMechanic: [m("mech-display", 50_000, 400)] }
    ]);
    expect(pooled.get("mech-display")).toEqual({ casesPerThousand: 16, promotionIds: ["A", "B"] });
    expect(pooled.get("mech-flyer")).toEqual({ casesPerThousand: 10, promotionIds: ["A"] });
  });
  it("reviews only promotions that ran and ended before the forecast date", () => {
    expect(reviewablePromotionIds(buildSeedWorld(), NOW)).toEqual(["PRM-2026-0131", "PRM-2026-0133", "PRM-2026-0135", "PRM-2026-0137", "PRM-2026-0142", "PRM-2026-0144", "PRM-2026-0145", "PRM-2026-0147"]);
  });
  it("reviews only promotions whose partner sell-out covers every Monday of the window, so a later date adds no half-reviewed ones", () => {
    const w = buildSeedWorld();
    const later = "2027-02-20T09:00:00+04:00";
    expect(reviewablePromotionIds(w, later)).toEqual(reviewablePromotionIds(w, NOW));
    const pooled = (asOf: string) => pooledReturns(reviewablePromotionIds(w, asOf).map((id) => upliftReview(w, id)));
    expect(pooled(later)).toEqual(pooled(NOW));
  });
  it("learns Ramadan Hydration's returns from Summer Chill, and free goods from the brand owner's Souqline bulk deal", () => {
    expect(learnReturns(buildSeedWorld(), "PRM-2027-0007", NOW)).toEqual([
      { mechanicId: "mech-display", casesPerThousand: 21.35, source: "comparable", promotionIds: ["PRM-2026-0142"] },
      { mechanicId: "mech-price-off", casesPerThousand: 15.97, source: "comparable", promotionIds: ["PRM-2026-0142"] },
      { mechanicId: "mech-foc", casesPerThousand: 10.94, source: "principal", promotionIds: ["PRM-2026-0145"] }
    ]);
  });
  it("learns nothing (source none, no promotions) when no review exists yet", () => {
    const early = "2026-07-01T00:00:00+04:00";
    expect(reviewablePromotionIds(buildSeedWorld(), early)).toEqual([]);
    expect(learnReturns(buildSeedWorld(), "PRM-2027-0007", early)).toEqual([
      { mechanicId: "mech-display", casesPerThousand: 0, source: "none", promotionIds: [] },
      { mechanicId: "mech-price-off", casesPerThousand: 0, source: "none", promotionIds: [] },
      { mechanicId: "mech-foc", casesPerThousand: 0, source: "none", promotionIds: [] }
    ]);
  });
  it("falls back from comparable to the brand owner, then to the whole portfolio", () => {
    const r = learnReturns(buildSeedWorld(), "PRM-2026-0174", NOW);
    expect(r.map((x) => [x.mechanicId, x.source, x.promotionIds])).toEqual([
      ["mech-price-off", "principal", ["PRM-2026-0135"]],
      ["mech-sampling", "portfolio", ["PRM-2026-0137", "PRM-2026-0147"]],
      ["mech-loyalty", "principal", ["PRM-2026-0135"]]
    ]);
    expect(FORECAST_RANGE).toEqual({ comparable: 0.2, principal: 0.3, portfolio: 0.4, none: 0 });
  });
});

describe("forecastPromotion for Ramadan Hydration 2027", () => {
  const f = forecastPromotion(buildSeedWorld(), "PRM-2027-0007", { asOf: NOW });
  it("builds the baseline from the same 5 weeks last year (22,191 cases); the season adds 14.7% over the clean run-rate", () => {
    expect([f.windowWeeks, f.baselineSource, f.baselineUnits]).toEqual([5, "last_year", 22_191]);
    expect(f.drivers).toEqual({ season: 0.1469, weather: 1, lastCycle: 0.4638 });
  });
  it("forecasts 8,059–12,526 incremental cases (point 10,293): display 5,380, price-off 3,162, free goods 1,750", () => {
    expect(f.byMechanic.map((m) => [m.mechanicId, m.spend, m.incremental.point])).toEqual([["mech-display", 252_000, 5_380.2], ["mech-price-off", 198_000, 3_162.06], ["mech-foc", 160_000, 1_750.4]]);
    expect(f.incrementalUnits).toEqual({ low: 8_059.09, point: 10_292.66, high: 12_526.23 });
    expect(f.volume.point).toBe(32_483.66);
    expect(f.upliftPct).toEqual({ low: 0.3632, point: 0.4638, high: 0.5645 });
  });
  it("gives the pre-event P&L on AED 610,000 of spend", () => {
    expect(f.spend).toBe(610_000);
    expect(f.incrementalRevenue.point).toBe(504_949.52);
    expect(f.incrementalMargin).toEqual({ low: 131_790.8, point: 168_316.51, high: 204_842.22 });
    expect(f.roi).toEqual({ low: -0.7839, point: -0.7241, high: -0.6642 });
  });
  it("scales the baseline by the weather factor", () => {
    const hot = forecastPromotion(buildSeedWorld(), "PRM-2027-0007", { asOf: NOW, weatherFactor: 1.1 });
    expect([hot.baselineUnits, hot.drivers.weather, hot.upliftPct.point]).toEqual([24_410.1, 1.1, 0.4217]);
  });
  it("uses the clean run-rate when last year's window is not in the sell-out history", () => {
    const w = buildSeedWorld();
    const p = w.promotions.find((x) => x.id === "PRM-2026-0172");
    if (p === undefined) throw new Error("seed");
    p.start = "2026-09-01T00:00:00+04:00";
    p.end = "2026-09-14T00:00:00+04:00";
    const r = forecastPromotion(w, p.id, { asOf: NOW });
    expect([r.baselineSource, r.windowWeeks, r.baselineUnits, r.drivers.season]).toEqual(["recent", 2, 2_799.45, 0]);
  });
});
