// Per-line tax (design v2 §2.3, §3.5). A line's class comes from its own override, else the SKU's class for the
// entity country, else the brand default, else the entity default; PG Tax Class gives the rate for that country.
// Gross claims split as B = G ÷ (1 + r), T = G − B; net contributions gross up as T = C × r. Totals are sums of the
// rounded lines, so a mixed-rate activity never uses one blended rate (critique #12). Pure.
import type { Brand, Id, LegalEntity, Sku, TaxClass } from "@/domain/types";
import { round, sum } from "./common";

export interface TaxRate {
  classCode: string;
  ratePct: number;
  taxCode: string;
  taxClassId: Id;
}

/** The active rate for a class in a country, or null when PG Tax Class has no row (a configuration gap). */
export function taxRateFor(classes: readonly TaxClass[], classCode: string, country: string): TaxRate | null {
  const t = classes.find((c) => c.status === "active" && c.classCode === classCode && c.country === country);
  return t === undefined ? null : { classCode, ratePct: t.ratePct, taxCode: t.taxCode, taxClassId: t.id };
}

/** Which class applies to a line: line override → SKU for the country → brand default → entity default. */
export function lineTaxClass(input: { lineClass?: string | null; sku?: Pick<Sku, "taxClassByCountry"> | null; brand?: Pick<Brand, "taxClass"> | null; entity: Pick<LegalEntity, "country" | "defaultTaxClass"> }): { classCode: string; from: "line" | "sku" | "brand" | "entity" } {
  if (input.lineClass) return { classCode: input.lineClass, from: "line" };
  const skuClass = input.sku?.taxClassByCountry?.[input.entity.country];
  if (skuClass) return { classCode: skuClass, from: "sku" };
  if (input.brand?.taxClass) return { classCode: input.brand.taxClass, from: "brand" };
  return { classCode: input.entity.defaultTaxClass, from: "entity" };
}

export interface GrossSplit {
  gross: number;
  base: number;
  tax: number;
  ratePct: number;
}

/** A gross amount (tax included) split into base and tax at a percent rate, to the fils. */
export function splitGross(gross: number, ratePct: number): GrossSplit {
  const base = round(gross / (1 + ratePct / 100), 2);
  return { gross: round(gross, 2), base, tax: round(gross - base, 2), ratePct };
}

/** A net amount (tax excluded) grossed up at a percent rate: Tax_Amount and Amount_Incl_Tax on an activity line. */
export function grossUp(net: number, ratePct: number): GrossSplit {
  const tax = round((net * ratePct) / 100, 2);
  return { gross: round(net + tax, 2), base: round(net, 2), tax, ratePct };
}

export interface TaxLineInput {
  id: Id;
  /** Tax-inclusive amount (a claim) or tax-exclusive amount (a contribution), per `basis`. */
  amount: number;
  /** Resolved class code (lineTaxClass), or null to use the entity default. */
  classCode: string | null;
}

export interface TaxedLine extends GrossSplit {
  id: Id;
  classCode: string;
  taxCode: string | null;
  /** False when the class has no rate for the country: the line is taxed at 0 and an issue is raised. */
  resolved: boolean;
}

export interface TaxSummary {
  lines: TaxedLine[];
  gross: number;
  base: number;
  tax: number;
  issues: string[];
}

/** Taxes every line at its own rate and sums the rounded lines. `basis` says whether amounts include tax. */
export function taxLines(lines: readonly TaxLineInput[], classes: readonly TaxClass[], entity: Pick<LegalEntity, "country" | "defaultTaxClass">, basis: "gross" | "net"): TaxSummary {
  const issues: string[] = [];
  const out = lines.map((l): TaxedLine => {
    const classCode = l.classCode ?? entity.defaultTaxClass;
    const rate = taxRateFor(classes, classCode, entity.country);
    if (rate === null) issues.push(`Line ${l.id}: tax class ${classCode} has no rate for ${entity.country}; taxed at 0 until it is configured.`);
    const split = basis === "gross" ? splitGross(l.amount, rate?.ratePct ?? 0) : grossUp(l.amount, rate?.ratePct ?? 0);
    return { id: l.id, classCode, taxCode: rate?.taxCode ?? null, resolved: rate !== null, ...split };
  });
  return {
    lines: out,
    gross: round(sum(out.map((l) => l.gross)), 2),
    base: round(sum(out.map((l) => l.base)), 2),
    tax: round(sum(out.map((l) => l.tax)), 2),
    issues
  };
}
