import { describe, expect, it } from "vitest";
import { pooledReturns, reviewablePromotionIds, upliftReview } from "@/domain/engines";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { mechanicReturns, returnsHeadline } from "./returns.logic";

describe("mechanicReturns", () => {
  const w = buildSeedWorld();
  it("pools the uplift engine's returns, best incremental cases per AED 1,000 first, ROI margin-based and allowed below zero", () => {
    const ids = reviewablePromotionIds(w, DEMO_DESIGN_NOW);
    const rows = mechanicReturns(w, ids);
    const pooled = pooledReturns(ids.map((id) => upliftReview(w, id)));
    for (const r of rows) expect(r.casesPerThousand).toBe(pooled.get(r.mechanicId)?.casesPerThousand);
    expect(rows.map((r) => r.casesPerThousand)).toEqual([...rows.map((r) => r.casesPerThousand)].sort((a, b) => b - a));
    expect(rows.some((r) => r.roi < 0)).toBe(true);
  });
  it("headlines Summer Chill on its own: display beat price-off per dirham", () => {
    const rows = mechanicReturns(w, ["PRM-2026-0142"]);
    const review = upliftReview(w, "PRM-2026-0142");
    const per = (m: string) => review.byMechanic.find((x) => x.mechanicId === m)?.casesPerThousand ?? 0;
    expect(rows.map((r) => r.mechanicId)).toEqual(["mech-display", "mech-price-off"]);
    expect(returnsHeadline(rows)).toBe(`Display returned ${per("mech-display").toFixed(1)} incremental cases per AED 1,000; price-off ${per("mech-price-off").toFixed(1)}.`);
    expect(returnsHeadline([])).toBeNull();
  });
});
