import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { mastersView } from "./masters.logic";

describe("mastersView", () => {
  const w = buildSeedWorld();
  const v = mastersView(w);

  it("carries every master record, one row each, A to Z", () => {
    expect(v.principals).toHaveLength(w.principals.length);
    expect(v.retailers).toHaveLength(w.retailPartners.length);
    expect(v.stores).toHaveLength(w.stores.length);
    expect(v.brands).toHaveLength(w.brands.length);
    expect(v.skus).toHaveLength(w.skus.length);
    expect(v.mechanics).toHaveLength(w.mechanics.length);
    expect(v.people).toHaveLength(w.people.length);
    expect(v.principals.map((r) => r.principal.name)).toEqual([...v.principals.map((r) => r.principal.name)].sort((a, b) => a.localeCompare(b)));
  });

  it("joins Halden Beverages to its contact and its brand count", () => {
    const halden = v.principals.find((r) => r.principal.id === "pr-halden");
    expect(halden).toMatchObject({ contactName: "Daniel Brooks", brandCount: w.brands.filter((b) => b.principalId === "pr-halden").length });
  });

  it("joins Palmgate Hypermarkets to its contact and store count", () => {
    const palmgate = v.retailers.find((r) => r.partner.id === "rp-palmgate");
    expect(palmgate).toMatchObject({ contactName: "Faisal Qureshi", storeCount: w.stores.filter((s) => s.partnerId === "rp-palmgate").length });
  });

  it("names each SKU's brand and category, and each person's organisation", () => {
    const sku = v.skus.find((r) => r.sku.id === "sku-hc-or15");
    expect(sku).toMatchObject({ brandName: "Halden Chill", categoryName: "Juices" });
    const daniel = v.people.find((r) => r.person.id === "ps-daniel");
    expect(daniel?.org).toBe("Halden Beverages");
    const leena = v.people.find((r) => r.person.id === "ps-leena");
    expect(leena?.org).toBe("Distributor");
  });
});
