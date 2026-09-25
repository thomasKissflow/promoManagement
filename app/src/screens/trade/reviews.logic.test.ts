import { describe, expect, it } from "vitest";
import { learnReturns, reviewablePromotionIds, upliftReview } from "@/domain/engines";
import type { World } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { chartCeiling, defaultReviewId, formatCases, reviewView, shortSkuName, signedPct } from "./reviews.logic";

const NOW = DEMO_DESIGN_NOW;

describe("review formatting", () => {
  it("shows cases as the engine returns them and shares with a sign", () => {
    expect([formatCases(2_551.27), formatCases(860.3), formatCases(7_610.96), formatCases(32_477.47), formatCases(21.35)]).toEqual(["2,551.27", "860.3", "7,610.96", "32,477.47", "21.35"]);
    expect([signedPct(0.3394), signedPct(-0.7265), signedPct(0)]).toEqual(["+33.94%", "−72.65%", "0.00%"]);
    expect([chartCeiling(5_100), chartCeiling(4_000), chartCeiling(0)]).toEqual([6_000, 4_000, 1]);
  });
  it("drops the brand from a SKU's name", () => {
    const w = buildSeedWorld();
    expect([shortSkuName(w, "sku-hc-or1"), shortSkuName(w, "sku-hc-mg1"), shortSkuName(w, "nope")]).toEqual(["Orange 1L", "Mango 1L", "nope"]);
  });
});

describe("reviewView · Act 5, Summer Chill", () => {
  const w = buildSeedWorld();
  const v = reviewView(w, "PRM-2026-0142", NOW);
  if (v === null) throw new Error("Summer Chill is not reviewable");
  const engine = upliftReview(w, "PRM-2026-0142");

  it("lands on Summer Chill: the review opened most recently", () => {
    expect(defaultReviewId(w, NOW)).toBe("PRM-2026-0142");
  });
  it("tells the lift story in the storyline's numbers: +33.94% gross, 2,551.27 cannibalised (Orange 1L, Mango 1L), dip 860.3, net 7,610.96", () => {
    expect(v.figures).toMatchObject({ grossPct: "+33.94%", cannibalised: "2,551.27", cannibalisedNames: ["Orange 1L", "Mango 1L"], dip: "860.3", net: "7,610.96", baseline: "32,477.47" });
    expect(v.review).toEqual(engine);
    expect([v.promotion.name, v.brandName, v.partnerName, v.principalName, v.scorecardState]).toEqual(["Summer Chill", "Halden Chill", "Palmgate Hypermarkets", "Halden Beverages", "draft"]);
  });
  it("puts display ahead of price-off per dirham: 21.35 vs 15.97 incremental cases per AED 1,000, with ROI from the same engine (negative, shown as it is)", () => {
    expect(v.mechanics.map((m) => [m.mechanicId, m.casesPerThousand])).toEqual([["mech-display", 21.35], ["mech-price-off", 15.97]]);
    expect(v.headline).toBe("Display returned 21.35 incremental cases per AED 1,000; price-off 15.97.");
    for (const m of v.mechanics) expect(m.roi).toBe(engine.byMechanic.find((x) => x.mechanicId === m.mechanicId)?.roi);
    expect(v.mechanics.every((m) => m.roi < 0)).toBe(true);
    expect(v.figures.roi).toBe(signedPct(engine.roi));
  });
  it("decomposes the lift: base, incremental, cannibalisation and dip, ending at the net", () => {
    expect(v.decomposition.map((s) => [s.key, s.display])).toEqual([["base", "32,477.47"], ["incremental", "+11,022.53"], ["cannibalised", "−2,551.27"], ["dip", "−860.3"], ["net", "7,610.96"]]);
    const [base, inc, can, dip, net] = v.decomposition;
    expect([base.to, inc.to, can.from, dip.from]).toEqual([engine.baselineUnits, engine.actualUnits, 40_948.73, 40_088.43]);
    expect(net.to - net.from).toBeCloseTo(engine.netIncrementalUnits, 6);
    expect(v.decompositionMax).toBe(50_000);
  });
  it("draws baseline vs actual weekly: 8 baseline weeks, 9 window weeks at the engine's seasonal baseline, 2 weeks after", () => {
    expect(v.weeks.map((x) => x.phase).join(",")).toBe([...Array(8).fill("pre"), ...Array(9).fill("window"), ...Array(2).fill("post")].join(","));
    const inWindow = v.weeks.filter((x) => x.phase === "window");
    expect(inWindow.reduce((a, x) => a + x.actual, 0)).toBe(engine.actualUnits);
    expect(inWindow[0].baseline).toBeCloseTo(engine.skus.reduce((a, s) => a + s.baselinePerWeek, 0), 2);
    expect(v.weeks.filter((x) => x.phase === "pre").every((x) => x.baseline === null)).toBe(true);
    // The dip: after the window, sales run below the post-window baseline.
    expect(v.weeks.filter((x) => x.phase === "post").every((x) => x.actual < (x.baseline ?? 0))).toBe(true);
    expect(v.skus.map((s) => s.name)).toEqual(["Orange 1.5L", "Lemon Mint 1.5L", "Apple 1.5L"]);
    expect([v.weeks[0].label, v.weeks[8].label, v.weeks.filter((x) => x.month !== undefined).map((x) => x.month)]).toEqual(["11 May", "6 Jul", ["May", "Jun", "Jul", "Aug", "Sep"]]);
  });
  it("links the Next-Cycle Planner's draft, PRM-2027-0007, with what it learned now (learnReturns) and its stored run", () => {
    expect(v.next?.draft.id).toBe("PRM-2027-0007");
    expect(v.next?.run).toMatchObject({ id: "AR-NCP-PRM-2026-0142", confidence: 0.81 });
    expect(v.next?.learned.map((l) => [l.mechanicId, l.casesPerThousand, l.sourceLabel])).toEqual(learnReturns(w, "PRM-2027-0007", NOW).map((l) => [l.mechanicId, l.casesPerThousand, l.source === "comparable" ? "Same brand owner and retailer" : "Same brand owner"]));
    expect(v.next?.learned.slice(0, 2).map((l) => [l.casesPerThousand, l.fromNames])).toEqual([[21.35, ["Summer Chill"]], [15.97, ["Summer Chill"]]]);
    expect(v.next?.mix.map((m) => m.name)).toEqual(["Display", "Price-off", "Free goods"]);
    expect(v.verdict?.id).toBe("AI-RV-SC-PRM-2026-0142");
  });
  it("lists the other complete reviews only, newest first, each from the engine", () => {
    const ids = reviewablePromotionIds(w, NOW).filter((id) => id !== "PRM-2026-0142");
    expect(v.others.map((o) => o.promotionId).sort()).toEqual([...ids].sort());
    expect(v.others.map((o) => o.promotionId)).not.toContain("PRM-2026-0149");
    for (const o of v.others) expect(o.upliftPct).toBe(upliftReview(w, o.promotionId).upliftPct);
    expect(v.others[0].end >= v.others[v.others.length - 1].end).toBe(true);
    expect(v.others.find((o) => o.promotionId === "PRM-2026-0131")?.scorecard).toBe("final");
    expect(v.others.find((o) => o.promotionId === "PRM-2026-0147")?.scorecard).toBe("none");
  });
});

describe("reviewView edges", () => {
  const w = buildSeedWorld();
  it("returns null for a promotion still running or unknown, and has no next cycle without a recommendation", () => {
    expect(reviewView(w, "PRM-2026-0149", NOW)).toBeNull();
    expect(reviewView(w, "PRM-0000-0000", NOW)).toBeNull();
    const other = reviewView(w, "PRM-2026-0133", NOW);
    expect(other?.next).toBeNull();
    expect(other?.verdict).toBeNull();
  });
  it("falls back to the promotion that ended last when no review has a scorecard", () => {
    const bare: World = { ...structuredClone(w), scorecards: [] };
    expect(defaultReviewId(bare, NOW)).toBe("PRM-2026-0147");
  });
});
