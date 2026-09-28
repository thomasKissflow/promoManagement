import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { mechanicRows } from "./mechanics.logic";

const NOW = DEMO_DESIGN_NOW;

describe("mechanicRows", () => {
  const w = buildSeedWorld();
  const rows = mechanicRows(w, NOW);

  it("lists every seed mechanic, alphabetically, with its calc rule in words", () => {
    expect(rows.map((r) => r.mechanic.name)).toEqual([...w.mechanics].map((m) => m.name).sort((a, b) => a.localeCompare(b)));
    const priceOff = rows.find((r) => r.mechanic.id === "mech-price-off");
    expect(priceOff?.rule).toBe("Cases sold in the claim period × agreed discount per case");
    expect(priceOff?.qtyUnit).toBe("cases");
    expect(priceOff?.evidenceLabel).toBe("Sell-out data");
  });

  it("counts where a mechanic is used across every promotion that lines it, any status", () => {
    for (const r of rows) {
      expect(r.usedIn).toBe(w.promotions.filter((p) => p.mechanicIds.includes(r.mechanic.id)).length);
    }
    expect(rows.some((r) => r.usedIn > 0)).toBe(true);
  });

  it("gives a measured return only where a reviewable promotion used the mechanic, and leaves the rest null", () => {
    const withReturn = rows.filter((r) => r.casesPerThousand !== null);
    expect(withReturn.length).toBeGreaterThan(0);
    expect(withReturn.length).toBeLessThan(rows.length);
    for (const r of withReturn) expect(r.roi).not.toBeNull();
    const priceOff = rows.find((r) => r.mechanic.id === "mech-price-off");
    expect(priceOff?.casesPerThousand).toBeGreaterThan(0);
  });
});
