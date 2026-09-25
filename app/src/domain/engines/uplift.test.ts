import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { PRICE_OFF_ELASTICITY, upliftReview } from "./uplift";

describe("upliftReview on Summer Chill (PRM-2026-0142)", () => {
  const r = upliftReview(buildSeedWorld(), "PRM-2026-0142");
  it("uses 9 window weeks, 8 weeks before and 2 after, with Halden Spring at Palmgate as the seasonal control", () => {
    expect([r.windowWeeks.length, r.preWeeks.length, r.postWeeks.length]).toEqual([9, 8, 2]);
    expect(r.windowWeeks[0]).toBe("2026-07-06T00:00:00+04:00");
    expect(r.postWeeks).toEqual(["2026-09-07T00:00:00+04:00", "2026-09-14T00:00:00+04:00"]);
    expect(r.controlSkuIds).toEqual(["sku-hs-500", "sku-hs-15", "sku-hs-sp330"]);
    expect([r.seasonalIndex, r.postSeasonalIndex]).toEqual([1.0951, 0.8975]);
  });
  it("finds 11,022.53 incremental cases over a 32,477.47 baseline (+33.9%)", () => {
    expect([r.baselineUnits, r.actualUnits, r.grossIncrementalUnits, r.upliftPct]).toEqual([32_477.47, 43_500, 11_022.53, 0.3394]);
    expect(r.skus.map((s) => [s.skuId, s.actualUnits, s.upliftPct])).toEqual([["sku-hc-or15", 14_200, 0.3021], ["sku-hc-lm15", 16_800, 0.4402], ["sku-hc-ap15", 12_500, 0.2617]]);
  });
  it("nets out cannibalisation of the 1L range (2,551.27) and a post-promo dip (860.30): 7,610.96 net", () => {
    expect(r.cannibalisedSkuIds).toEqual(["sku-hc-or1", "sku-hc-mg1"]);
    expect([r.cannibalisedUnits, r.dipUnits, r.netIncrementalUnits, r.netUpliftPct]).toEqual([2_551.27, 860.3, 7_610.96, 0.2343]);
  });
  it("finds display returned more incremental cases per AED 1,000 than price-off at Palmgate", () => {
    const by = Object.fromEntries(r.byMechanic.map((m) => [m.mechanicId, m]));
    expect(by["mech-price-off"]).toMatchObject({ spend: 252_000, incrementalUnits: 4_023.96, casesPerThousand: 15.97, roi: -0.759 });
    expect(by["mech-display"]).toMatchObject({ spend: 168_000, incrementalUnits: 3_587, casesPerThousand: 21.35, roi: -0.6778 });
    expect(by["mech-display"].casesPerThousand).toBeGreaterThan(by["mech-price-off"].casesPerThousand);
    expect([r.spend, r.incrementalMargin, r.roi]).toEqual([420_000, 114_869.43, -0.7265]);
  });
});

describe("upliftReview attribution rules", () => {
  it("credits price-off with elasticity × depth and gives it everything when it is the only mechanic", () => {
    expect(PRICE_OFF_ELASTICITY).toBe(1.2);
    const w = buildSeedWorld();
    w.promotionLines = w.promotionLines.filter((l) => !(l.promotionId === "PRM-2026-0137" && l.mechanicId === "mech-sampling"));
    const r = upliftReview(w, "PRM-2026-0137");
    expect(r.byMechanic.map((m) => m.mechanicId)).toEqual(["mech-price-off"]);
    expect(r.byMechanic[0].incrementalUnits).toBe(r.netIncrementalUnits);
  });
  it("shares the lift by spend when there is no price-off (volume rebate and free goods at Souqline)", () => {
    const r = upliftReview(buildSeedWorld(), "PRM-2026-0145");
    expect(r.byMechanic.map((m) => [m.mechanicId, m.casesPerThousand])).toEqual([["mech-qps", 10.94], ["mech-foc", 10.94]]);
    expect(r.controlSkuIds).toEqual(["sku-hs-500", "sku-hs-15", "sku-hs-sp330"]);
  });
  it("says whether the partner's sell-out covers the whole window", () => {
    const w = buildSeedWorld();
    expect([upliftReview(w, "PRM-2026-0142").expectedWindowWeeks, upliftReview(w, "PRM-2026-0142").complete]).toEqual([9, true]);
    // Back to School Hair Care runs to 29 Sep; the series stops at the week of 14 Sep, so 2 of its 6 Mondays are missing.
    const hair = upliftReview(w, "PRM-2026-0149");
    expect([hair.windowWeeks.length, hair.expectedWindowWeeks, hair.complete]).toEqual([4, 6, false]);
  });
  it("credits price-off by its claim rule, not its id: a renamed price-off mechanic is attributed the same way", () => {
    const w = buildSeedWorld();
    for (const m of w.mechanics) if (m.id === "mech-price-off") m.id = "mech-discount";
    for (const l of w.promotionLines) if (l.mechanicId === "mech-price-off") l.mechanicId = "mech-discount";
    const per = Object.fromEntries(upliftReview(w, "PRM-2026-0142").byMechanic.map((m) => [m.mechanicId, m.casesPerThousand]));
    expect(per).toEqual({ "mech-discount": 15.97, "mech-display": 21.35 });
  });
  it("treats a zero list price as zero price depth: price-off gets no credit and every number stays finite", () => {
    const w = buildSeedWorld();
    for (const s of w.skus) if (["sku-hc-or15", "sku-hc-lm15", "sku-hc-ap15"].includes(s.id)) s.listPrice = 0;
    const plan = w.promotionLines.find((l) => l.id === "PRM-2026-0142-L3");
    if (plan === undefined) throw new Error("seed");
    Object.assign(plan, { unitRate: 0, plannedSpend: 0 });
    const r = upliftReview(w, "PRM-2026-0142");
    const numbers = [r.baselineUnits, r.netIncrementalUnits, r.incrementalMargin, r.roi, ...r.byMechanic.flatMap((m) => [m.incrementalUnits, m.incrementalMargin, m.roi, m.casesPerThousand])];
    expect(numbers.every(Number.isFinite)).toBe(true);
    const by = Object.fromEntries(r.byMechanic.map((m) => [m.mechanicId, m.incrementalUnits]));
    expect([by["mech-price-off"], by["mech-display"]]).toEqual([0, r.netIncrementalUnits]);
  });
  it("returns an empty review for a promotion with no sell-out yet", () => {
    const r = upliftReview(buildSeedWorld(), "PRM-2027-0007");
    expect([r.windowWeeks.length, r.baselineUnits, r.netIncrementalUnits, r.upliftPct]).toEqual([0, 0, 0, 0]);
  });
});
