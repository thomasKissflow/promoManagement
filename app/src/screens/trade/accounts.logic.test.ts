import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { accountRows } from "./accounts.logic";

describe("accountRows", () => {
  const w = buildSeedWorld();
  const rows = accountRows(w);

  it("lists every retail partner, alphabetically, with its stores", () => {
    expect(rows.map((r) => r.name)).toEqual(["Dunefresh Supermarkets", "Palmgate Hypermarkets", "Souqline Cash & Carry"]);
    const palmgate = rows.find((r) => r.id === "rp-palmgate");
    expect(palmgate?.stores.length).toBe(14);
    expect(palmgate?.formatLabel).toBe("Hypermarket");
    expect(palmgate?.tierLabel).toBe("Strategic");
  });

  it("sums committed spend to the plannedSpend of the account's committing promotions", () => {
    for (const r of rows) {
      const committing = w.promotions.filter((p) => p.partnerId === r.id && ["pending_funds", "pending_authority", "approved", "closed"].includes(p.status));
      expect(r.activePromotions).toBe(committing.length);
      expect(r.committedSpend).toBeCloseTo(committing.reduce((a, p) => a + p.plannedSpend, 0), 6);
    }
  });

  it("counts only open claims and open disputes for the account", () => {
    const palmgate = rows.find((r) => r.id === "rp-palmgate");
    const openClaims = w.claims.filter((c) => c.partnerId === "rp-palmgate" && c.status === "open").length;
    const openDisputes = w.disputes.filter((d) => d.partnerId === "rp-palmgate" && ["raised", "with_retailer", "responded"].includes(d.status)).length;
    expect(palmgate?.openClaims).toBe(openClaims);
    expect(palmgate?.openDisputes).toBe(openDisputes);
    expect(palmgate?.openClaims).toBeGreaterThan(0);
  });

  it("counts an activity as in market only at execution or proof overdue, by stage code (D62)", () => {
    const total = rows.reduce((a, r) => a + r.inMarket, 0);
    expect(total).toBe(w.promotions.filter((p) => p.tradeActivity?.stageCode === "ACT.EXEC" || p.tradeActivity?.stageCode === "ACT.EXEC_LATE").length);
    expect(total).toBe(6);
  });
});
