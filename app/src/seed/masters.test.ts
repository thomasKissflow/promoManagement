import { describe, expect, it } from "vitest";
import { ROLE_ORDER, ROLES } from "@/app/roles";
import { agentPolicies, authorityRules, brands, mechanics, principals, seasonalWindows, skus } from "./masters";
import { retailPartners, stores } from "./partners";
import { people } from "./people";


describe("seed masters", () => {
  it("has 3 principals with 2 brands each and 24 SKUs, 8 per principal", () => {
    expect(principals.map((p) => p.name)).toEqual(["Halden Beverages", "Orchardline Snacks", "Verdalia Personal Care"]);
    expect(brands).toHaveLength(6);
    expect(skus).toHaveLength(24);
    for (const p of principals) {
      const ids = new Set(brands.filter((b) => b.principalId === p.id).map((b) => b.id));
      expect(ids.size).toBe(2);
      expect(skus.filter((s) => ids.has(s.brandId))).toHaveLength(8);
    }
    expect(new Set(skus.map((s) => s.barcode)).size).toBe(24);
    for (const s of skus) expect(s.barcode).toMatch(/^\d{13}$/);
  });
  it("has 8 mechanics, each with a claim-calc rule", () => {
    expect(mechanics).toHaveLength(8);
    for (const m of mechanics) {
      expect(m.claimRule.description.length).toBeGreaterThan(10);
      expect(m.claimRule.tolerancePct).toBeGreaterThanOrEqual(0);
    }
  });
  it("has Palmgate 14, Dunefresh 9 and Souqline 5 stores inside the UAE", () => {
    const count = (id: string) => stores.filter((s) => s.partnerId === id).length;
    expect(retailPartners.map((r) => r.name)).toEqual(["Palmgate Hypermarkets", "Dunefresh Supermarkets", "Souqline Cash & Carry"]);
    expect([count("rp-palmgate"), count("rp-dunefresh"), count("rp-souqline")]).toEqual([14, 9, 5]);
    for (const s of stores) {
      expect(s.lat).toBeGreaterThan(22.5);
      expect(s.lat).toBeLessThan(26.5);
      expect(s.lng).toBeGreaterThan(51);
      expect(s.lng).toBeLessThan(56.5);
    }
    expect(stores.map((s) => s.name)).toEqual(expect.arrayContaining(["Palmgate Al Barsha", "Palmgate Mirdif", "Palmgate Silicon Oasis", "Palmgate Motor City", "Palmgate Al Qusais"]));
  });
  it("gives every role the person named in roles.ts", () => {
    for (const k of ROLE_ORDER) expect(people.find((p) => p.role === k && p.name === ROLES[k].person)?.name).toBe(ROLES[k].person);
    expect(people.find((p) => p.id === "ps-tariq")?.approverLevel).toBe(2);
  });
  it("labels the Ramadan 2027 window as approximate", () => {
    const r = seasonalWindows.find((w) => w.id === "sw-ramadan-2027");
    expect(r).toMatchObject({ start: "2027-02-08T00:00:00+04:00", end: "2027-03-09T00:00:00+04:00", approximate: true });
    expect(seasonalWindows.find((w) => w.id === "sw-national-day-2026")?.start).toBe("2026-12-02T00:00:00+04:00");
  });
  it("routes above AED 500K to the General Manager and has one policy per agent", () => {
    expect(authorityRules.find((r) => r.minAmount === 500_001)?.approverLevel).toBe(2);
    expect(agentPolicies).toHaveLength(8);
  });
  it("uses only the fictional organisations from DECISIONS D13", () => {
    const orgs = new Set([...principals.map((p) => p.name), ...retailPartners.map((r) => r.name), ...ROLE_ORDER.map((k) => ROLES[k].org)]);
    expect([...orgs].sort()).toEqual(["Crescent Bay Distribution", "Dunefresh Supermarkets", "Halden Beverages", "Orchardline Snacks", "Palmgate Hypermarkets", "Souqline Cash & Carry", "Verdalia Personal Care"]);
  });
});
