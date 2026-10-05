import { describe, expect, it } from "vitest";
import type { TaxClass } from "@/domain/types";
import { buildSeedConfig } from "@/seed/config";
import { buildSeedWorld } from "@/seed/world";
import { grossUp, lineTaxClass, splitGross, taxLines, taxRateFor } from "./tax";

const c = buildSeedConfig();
const w = buildSeedWorld();
const entity = c.legalEntities[0];
/** A fictional second rate, so mixed-rate behaviour is visible beyond the shipped 5% / 0%. */
const REDUCED: TaxClass = { id: "tx-ae-reduced", classCode: "reduced", name: "Reduced (test)", country: "AE", kind: "standard", ratePct: 10, taxCode: "TX-RED", status: "active" };

describe("tax rates (PG Tax Class)", () => {
  it("looks up the shipped AE classes", () => {
    expect(taxRateFor(c.taxClasses, "standard", "AE")).toEqual({ classCode: "standard", ratePct: 5, taxCode: "TX-STD", taxClassId: "tx-ae-standard" });
    expect(taxRateFor(c.taxClasses, "exempt", "AE")?.ratePct).toBe(0);
    expect(taxRateFor(c.taxClasses, "standard", "QZ")).toBeNull();
  });
  it("ignores a retired class", () => {
    const classes = c.taxClasses.map((t) => (t.classCode === "zero" ? { ...t, status: "retired" as const } : t));
    expect(taxRateFor(classes, "zero", "AE")).toBeNull();
  });
});

describe("a line's tax class (§2.3)", () => {
  const sku = { taxClassByCountry: { AE: "zero", QZ: "standard" } };
  const brand = w.brands[0];
  it("takes the line override, then the SKU's class for the entity country, then the brand default, then the entity default", () => {
    expect(lineTaxClass({ lineClass: "exempt", sku, brand, entity })).toEqual({ classCode: "exempt", from: "line" });
    expect(lineTaxClass({ sku, brand, entity })).toEqual({ classCode: "zero", from: "sku" });
    expect(lineTaxClass({ sku: { taxClassByCountry: { QZ: "zero" } }, brand, entity })).toEqual({ classCode: "standard", from: "brand" });
    expect(lineTaxClass({ sku: null, brand: { taxClass: undefined }, entity })).toEqual({ classCode: "standard", from: "entity" });
  });
});

describe("gross and net amounts (§3.5)", () => {
  it("splits a gross claim as B = G ÷ (1 + r), T = G − B, to the fils", () => {
    expect(splitGross(105_000, 5)).toEqual({ gross: 105_000, base: 100_000, tax: 5_000, ratePct: 5 });
    expect(splitGross(10, 5)).toEqual({ gross: 10, base: 9.52, tax: 0.48, ratePct: 5 });
    expect(splitGross(20_000, 0)).toEqual({ gross: 20_000, base: 20_000, tax: 0, ratePct: 0 });
  });
  it("grosses up a net contribution as T = C × r (Tax_Amount, Amount_Incl_Tax)", () => {
    expect(grossUp(1_000, 5)).toEqual({ gross: 1_050, base: 1_000, tax: 50, ratePct: 5 });
    expect(grossUp(33.33, 5)).toEqual({ gross: 35, base: 33.33, tax: 1.67, ratePct: 5 });
  });
});

describe("taxLines: per-line tax, summed (critique #12)", () => {
  const classes = [...c.taxClasses, REDUCED];
  it("taxes mixed lines at their own rates (10 / 5 / 0 / exempt / none → entity default) and sums the rounded lines", () => {
    const s = taxLines(
      [
        { id: "L1", amount: 11_000, classCode: "reduced" },
        { id: "L2", amount: 10_500, classCode: "standard" },
        { id: "L3", amount: 4_000, classCode: "zero" },
        { id: "L4", amount: 2_500, classCode: "exempt" },
        { id: "L5", amount: 2_100, classCode: null }
      ],
      classes, entity, "gross"
    );
    expect(s.lines.map((l) => [l.id, l.classCode, l.base, l.tax])).toEqual([
      ["L1", "reduced", 10_000, 1_000], ["L2", "standard", 10_000, 500], ["L3", "zero", 4_000, 0], ["L4", "exempt", 2_500, 0], ["L5", "standard", 2_000, 100]
    ]);
    expect([s.gross, s.base, s.tax]).toEqual([30_100, 28_500, 1_600]);
    expect(s.issues).toEqual([]);
    // One blended entity rate would give a different base: the reason the base is per line.
    expect(splitGross(30_100, 5).base).not.toBe(s.base);
  });
  it("sums rounded lines, so the total tax is the sum of line taxes even when rounding bites", () => {
    const s = taxLines([1, 2, 3].map((i) => ({ id: `L${i}`, amount: 10, classCode: "standard" })), classes, entity, "gross");
    expect(s.lines.map((l) => l.tax)).toEqual([0.48, 0.48, 0.48]);
    expect(s.tax).toBe(1.44);
    expect(splitGross(30, 5).tax).toBe(1.43);
  });
  it("taxes net contributions on the net basis", () => {
    const s = taxLines([{ id: "L1", amount: 40_000, classCode: "standard" }, { id: "L2", amount: 10_000, classCode: "zero" }], classes, entity, "net");
    expect([s.base, s.tax, s.gross]).toEqual([50_000, 2_000, 52_000]);
  });
  it("raises an issue for a class with no rate in the country and taxes that line at 0", () => {
    const s = taxLines([{ id: "L1", amount: 1_000, classCode: "luxury" }], classes, entity, "gross");
    expect(s.lines[0]).toMatchObject({ resolved: false, taxCode: null, base: 1_000, tax: 0 });
    expect(s.issues).toEqual(["Line L1: tax class luxury has no rate for AE; taxed at 0 until it is configured."]);
  });
});
