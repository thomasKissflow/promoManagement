import { describe, expect, it } from "vitest";
import type { AuthorityRule } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { authorityForPromotion, routeAuthority, ruleMatches } from "./authority";

const w = buildSeedWorld();
const rules: AuthorityRule[] = w.authorityRules;

describe("routeAuthority", () => {
  it("keeps small plans at the funds step only (Number 0 for the Kissflow condition)", () => {
    const d = routeAuthority({ amount: 149_999, mechanicIds: ["mech-price-off"], partnerTier: "key" }, rules);
    expect(d).toMatchObject({ requiredLevel: 0, steps: ["funds"], authorityRequired: 0, next: "none", approverTitle: null, matchedRuleIds: ["auth-1"], fallback: false });
  });
  it("routes AED 150,000–500,000 to the Head of Sales, or the General Manager at a strategic account", () => {
    expect(routeAuthority({ amount: 150_000, mechanicIds: [], partnerTier: "key" }, rules)).toMatchObject({ requiredLevel: 1, next: "authority", authorityRequired: 1, approverTitle: "Head of Sales" });
    expect(routeAuthority({ amount: 500_000, mechanicIds: [], partnerTier: "standard" }, rules).requiredLevel).toBe(1);
    expect(routeAuthority({ amount: 500_000, mechanicIds: [], partnerTier: "strategic" }, rules)).toMatchObject({ requiredLevel: 2, approverTitle: "General Manager", matchedRuleIds: ["auth-3"] });
  });
  it("routes above AED 500,000 to the General Manager at any tier", () => {
    expect(routeAuthority({ amount: 500_001, mechanicIds: [], partnerTier: "standard" }, rules)).toMatchObject({ requiredLevel: 2, matchedRuleIds: ["auth-4"] });
  });
  it("applies the most demanding matching row: a small listing fee still needs the Head of Sales", () => {
    const d = routeAuthority({ amount: 60_000, mechanicIds: ["mech-listing"], partnerTier: "standard" }, rules);
    expect(d).toMatchObject({ requiredLevel: 1, steps: ["funds", "authority"], matchedRuleIds: ["auth-1", "auth-5"], label: "Listing fees and loyalty co-op: at least Head of Sales" });
    expect(ruleMatches(rules[4], { amount: 1, mechanicIds: ["mech-loyalty"], partnerTier: "key" })).toBe(true);
  });
  it("fails safe to the General Manager when no row matches (a gap between bands)", () => {
    expect(routeAuthority({ amount: 149_999.5, mechanicIds: [], partnerTier: "key" }, rules)).toMatchObject({ requiredLevel: 2, next: "authority", fallback: true, matchedRuleIds: [] });
  });
  it("agrees with every authority approval in the seed's history", () => {
    for (const p of w.promotions.filter((x) => x.status === "approved" || x.status === "closed")) {
      const step = p.approvals.find((a) => a.step === "authority");
      const level = step === undefined ? 0 : (w.people.find((x) => x.id === step.byId)?.approverLevel ?? -1);
      expect(authorityForPromotion(p, w).requiredLevel, p.id).toBe(level);
    }
  });
});
