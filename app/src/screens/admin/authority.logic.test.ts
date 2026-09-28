import { describe, expect, it } from "vitest";
import { authorityForPromotion } from "@/domain/engines";
import { buildSeedWorld } from "@/seed/world";
import { authorityView } from "./authority.logic";

describe("authorityView", () => {
  const w = buildSeedWorld();
  const v = authorityView(w);

  it("has one row per authority rule in the seed, in order", () => {
    expect(v.rows.map((r) => r.rule.id)).toEqual(w.authorityRules.map((r) => r.id));
  });

  it("holds the below-150K band with Commercial Finance only, and the above-500K band with the General Manager", () => {
    const below = v.rows.find((r) => r.rule.id === "auth-1");
    expect(below?.holder.name).toBe("Arjun Menon");
    const above = v.rows.find((r) => r.rule.id === "auth-4");
    expect(above?.holder.name).toBe("Tariq Al Mansoori");
    const midStrategic = v.rows.find((r) => r.rule.id === "auth-3");
    expect(midStrategic?.holder.name).toBe("Tariq Al Mansoori");
    const midOther = v.rows.find((r) => r.rule.id === "auth-2");
    expect(midOther?.holder.name).toBe("Nadia Khoury");
  });

  it("every listed example actually routes to that rule, per the same engine", () => {
    for (const row of v.rows) {
      for (const ex of row.examples) {
        const p = w.promotions.find((x) => x.id === ex.promotionId);
        expect(p).toBeDefined();
        if (p !== undefined) expect(authorityForPromotion(p, w).matchedRuleIds).toContain(row.rule.id);
      }
    }
  });

  it("gives at least one real example for the below-150K band, the commonest one in the seed", () => {
    const below = v.rows.find((r) => r.rule.id === "auth-1");
    expect(below?.examples.length).toBeGreaterThan(0);
  });
});
