import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { budgetsView } from "./budgets.logic";

describe("budgetsView · Commercial Finance's Budgets on the seed", () => {
  const w = buildSeedWorld();
  const v = budgetsView(w);

  it("totals only the approved envelopes, matching FundsControl's totals", () => {
    expect([v.totals.cap, v.totals.committed, v.totals.utilisationPct]).toEqual([8_700_000, 4_770_000, "55%"]);
  });

  it("groups by brand owner, each row's committed at or below its cap-derived figures", () => {
    expect(v.byPrincipal.map((r) => r.name)).toEqual(["Halden Beverages", "Orchardline Snacks", "Verdalia Personal Care"]);
    expect(v.byPrincipal.reduce((a, r) => a + r.cap, 0)).toBe(v.totals.cap);
    expect(v.byPrincipal.reduce((a, r) => a + r.committed, 0)).toBe(v.totals.committed);
  });

  it("groups by period, each row's envelopes summing to the total count", () => {
    expect(v.byPeriod.reduce((a, r) => a + r.envelopes, 0)).toBe(6);
    expect(v.byPeriod.reduce((a, r) => a + r.cap, 0)).toBe(v.totals.cap);
  });
});
