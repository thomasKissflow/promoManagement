import { describe, expect, it } from "vitest";
import type { ConfigWorld, Principal } from "@/domain/types";
import { buildSeedConfig } from "@/seed/config";
import { buildSeedWorld } from "@/seed/world";
import { fundCheckFor, principalMarginFor, principalOrigin, postingSplit, type PostingInput } from "./posting";

const w = buildSeedWorld();
const principal = (id: string): Principal => {
  const p = w.principals.find((x) => x.id === id);
  if (p === undefined) throw new Error(id);
  return p;
};
const HALDEN = principal("pr-halden");
const ORCHARD = principal("pr-orchardline");

function config(edit?: (c: ConfigWorld) => void): ConfigWorld {
  const c = buildSeedConfig();
  edit?.(c);
  return c;
}
/** A settled round of AED 105,000 gross at the standard rate (base 100,000), 60% co-funded by Halden, an in-store promotion. */
function input(over: Partial<PostingInput> = {}): PostingInput {
  const c = buildSeedConfig();
  return {
    itemId: "ACT-TEST", lines: [{ id: "L1", amount: 105_000, classCode: "standard" }], cofundingPct: 60, activityTypeId: "at-in-store", activityClass: "promotion",
    postingClass: "discount", principal: HALDEN, entity: c.legalEntities[0], customerCountry: "AE", fund: { available: 500_000, pipeline: 100_000 }, ...over
  };
}
const kinds = (p: ReturnType<typeof postingSplit>) => p.documents.map((d) => d.kind);
const conserved = (p: ReturnType<typeof postingSplit>) => Math.round((p.totals.recovery + p.totals.distributorShare + p.totals.marginAdjustment) * 100) === Math.round(p.totals.base * 100);

describe("posting split: the four documents (§3.5)", () => {
  it("Halden (Foreign, fund account, funds available): credit note, fund draw, distributor share and margin adjustment", () => {
    const p = postingSplit(input(), config());
    expect(p.status).toBe("ready");
    expect([p.origin, p.fundCheck, p.method, p.marginPct, p.marginRuleId]).toEqual(["foreign", "yes", "fund_draw", 5, "pm-halden-promotion"]);
    expect(kinds(p)).toEqual(["customer_credit_note", "principal_fund_draw", "distributor_share", "margin_adjustment"]);
    // R = 0.6 × 0.95 × 100,000; share = 0.4 × 100,000; margin = 0.6 × 0.05 × 100,000
    expect(p.totals).toEqual({ gross: 105_000, base: 100_000, tax: 5_000, recovery: 57_000, recoveryTax: 0, distributorShare: 40_000, marginAdjustment: 3_000 });
    expect(p.documents.map((d) => [d.kind, d.amount, d.documentType, d.postingKey, d.account])).toEqual([
      ["customer_credit_note", 105_000, "CCN", "CR", null],
      ["principal_fund_draw", 57_000, "FDR", "CR", "FND-1001"],
      ["distributor_share", 40_000, "JRN", "DR", "GL-6101"],
      ["margin_adjustment", 3_000, "JRN", "DR", "GL-6102"]
    ]);
    expect(p.documents[0].lines).toEqual([{ lineId: "L1", net: 100_000, tax: 5_000, ratePct: 5 }]);
    expect(conserved(p)).toBe(true);
  });
  it("uses a debit note, taxed per line, when the fund check is NO (pipeline excludes this item)", () => {
    const p = postingSplit(input({ fund: { available: 100_000, pipeline: 50_000 } }), config());
    expect([p.fundCheck, p.method]).toEqual(["no", "debit_note"]);
    const dn = p.documents.find((d) => d.kind === "principal_debit_note");
    expect(dn).toMatchObject({ net: 57_000, tax: 2_850, amount: 59_850, documentType: "PDN", postingKey: "DR", taxCode: "TX-STD", ruleIds: ["prl-rec-foreign-discount-no", "prl-tax-ae-foreign-discount-no"] });
  });
  it("treats the fund check as YES exactly at available − pipeline = R", () => {
    expect(fundCheckFor(57_000, HALDEN, { available: 157_000, pipeline: 100_000 }, true)).toBe("yes");
    expect(fundCheckFor(57_000.01, HALDEN, { available: 157_000, pipeline: 100_000 }, true)).toBe("no");
  });
  it("gives fund check NA when the fund module is off: a debit note, untaxed for a Foreign discount", () => {
    const p = postingSplit(input(), config((c) => (c.policySettings.find((s) => s.key === "fund.moduleEnabled")!.value = false)));
    expect([p.fundCheck, p.method]).toEqual(["na", "debit_note"]);
    expect(p.documents.find((d) => d.kind === "principal_debit_note")).toMatchObject({ net: 57_000, tax: 0, taxCode: "TX-NONE" });
    expect(p.status).toBe("ready");
  });
  it("gives fund check NA for a principal with no fund account, and taxes a Local principal's debit note", () => {
    const p = postingSplit(input({ principal: ORCHARD }), config());
    expect([p.origin, p.fundCheck, p.method, p.marginPct]).toEqual(["local", "na", "debit_note", 0]);
    expect(kinds(p)).toEqual(["customer_credit_note", "principal_debit_note", "distributor_share"]);
    expect(p.documents[1]).toMatchObject({ net: 60_000, tax: 3_000, taxCode: "TX-STD" });
  });
  it("never draws on a fund for a Local principal, even with funds available", () => {
    const local = { ...ORCHARD, fundAccount: "FND-2002" };
    const p = postingSplit(input({ principal: local }), config());
    expect([p.fundCheck, p.method]).toEqual(["yes", "debit_note"]);
  });
  it("taxes the debit note per line at each line's own rate (Service, Foreign, fund check NO)", () => {
    const p = postingSplit(
      input({ postingClass: "service", activityTypeId: "at-flyer", lines: [{ id: "L1", amount: 52_500, classCode: "standard" }, { id: "L2", amount: 50_000, classCode: "zero" }], fund: null }),
      config()
    );
    expect(p.fundCheck).toBe("na");
    const dn = p.documents.find((d) => d.kind === "principal_debit_note")!;
    expect(dn.lines).toEqual([{ lineId: "L1", net: 28_500, tax: 1_425, ratePct: 5 }, { lineId: "L2", net: 28_500, tax: 0, ratePct: 0 }]);
    expect([dn.net, dn.tax]).toEqual([57_000, 1_425]);
  });
  it("puts the rounding remainder on the largest line, so debit-note lines add up to the document's net and tax", () => {
    const cents = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100);
    const lines = [{ id: "L1", amount: 1_000.01, classCode: "standard" }, { id: "L2", amount: 1_000.01, classCode: "standard" }, { id: "L3", amount: 2_000.03, classCode: "standard" }, { id: "L4", amount: 999.99, classCode: "zero" }];
    for (const cofundingPct of [33.33, 66.67, 12.5, 99.99]) {
      const p = postingSplit(input({ postingClass: "service", activityTypeId: "at-flyer", lines, cofundingPct, fund: null }), config());
      const dn = p.documents.find((d) => d.kind === "principal_debit_note")!;
      expect(cents(dn.lines.map((l) => l.net))).toBe(Math.round(dn.net * 100));
      expect(cents(dn.lines.map((l) => l.tax))).toBe(Math.round(dn.tax * 100));
      expect(dn.lines.find((l) => l.lineId === "L4")?.tax).toBe(0);
    }
  });
  it("leaves the debit note untaxed when the principal's tax does not apply", () => {
    const p = postingSplit(input({ principal: { ...ORCHARD, taxApplicable: false } }), config());
    expect(p.documents.find((d) => d.kind === "principal_debit_note")?.tax).toBe(0);
  });
});

describe("zero lines are omitted", () => {
  it("full co-funding with no margin: no distributor share and no margin adjustment", () => {
    expect(kinds(postingSplit(input({ principal: ORCHARD, cofundingPct: 100 }), config()))).toEqual(["customer_credit_note", "principal_debit_note"]);
  });
  it("no co-funding: no principal recovery and no margin adjustment", () => {
    const p = postingSplit(input({ cofundingPct: 0 }), config());
    expect(kinds(p)).toEqual(["customer_credit_note", "distributor_share"]);
    expect(p.totals.distributorShare).toBe(100_000);
  });
});

describe("margin (PG Principal Margin)", () => {
  const c = buildSeedConfig();
  it("prefers a type row over a class row; no row means 0%", () => {
    expect(principalMarginFor(c.principalMargins, "pr-halden", "at-off-shelf", "promotion")).toEqual({ pct: 10, ruleId: "pm-halden-off-shelf" });
    expect(principalMarginFor(c.principalMargins, "pr-halden", "at-flyer", "promotion")).toEqual({ pct: 5, ruleId: "pm-halden-promotion" });
    expect(principalMarginFor(c.principalMargins, "pr-halden", null, "returns")).toEqual({ pct: 0, ruleId: null });
    expect(principalMarginFor(c.principalMargins, "pr-verdalia", "at-off-shelf", "promotion")).toEqual({ pct: 0, ruleId: null });
  });
  it("converts percents to fractions once (10% margin, not ×10)", () => {
    const p = postingSplit(input({ activityTypeId: "at-off-shelf", postingClass: "service" }), config());
    expect([p.totals.recovery, p.totals.marginAdjustment, p.totals.distributorShare]).toEqual([54_000, 6_000, 40_000]);
  });
});

describe("conservation: R + (1 − c)B + c·m·B = B to the fils", () => {
  it("holds across co-funding and margins with awkward rounding", () => {
    for (const cofundingPct of [0, 12.5, 33.33, 50, 66.67, 99.99, 100]) {
      for (const type of ["at-in-store", "at-off-shelf"]) {
        const p = postingSplit(input({ cofundingPct, activityTypeId: type, lines: [{ id: "L1", amount: 12_345.67, classCode: "standard" }, { id: "L2", amount: 999.99, classCode: "zero" }] }), config());
        expect(conserved(p), `${cofundingPct}% / ${type}`).toBe(true);
        expect(Math.abs(p.totals.distributorShare - ((100 - cofundingPct) / 100) * p.totals.base)).toBeLessThanOrEqual(0.011);
      }
    }
  });
});

describe("configuration gaps block posting instead of guessing", () => {
  it("blocks a customer from a country with no customer-document rule", () => {
    const p = postingSplit(input({ customerCountry: "QZ" }), config());
    expect(p.status).toBe("blocked");
    expect(p.issues).toEqual(["No customer-document rule for QZ × discount: posting is blocked until it is configured."]);
    expect(p.documents[0]).toMatchObject({ kind: "customer_credit_note", documentType: null, amount: 105_000 });
  });
  it("blocks when a recovery rule is retired", () => {
    const p = postingSplit(input(), config((c) => (c.postingRules.find((r) => r.id === "prl-rec-foreign-discount-yes")!.status = "retired")));
    expect(p.issues).toEqual(["No recovery rule for a foreign principal × discount × fund check YES: posting is blocked until it is configured."]);
  });
  it("blocks when a GL account is missing for a non-zero share", () => {
    const p = postingSplit(input(), config((c) => (c.glAccounts = c.glAccounts.filter((g) => g.component !== "distributor_share"))));
    expect(p.issues).toEqual(["No GL account for distributor share: posting is blocked until it is configured."]);
  });
  it("blocks a line whose tax class has no rate, and co-funding outside 0–100", () => {
    expect(postingSplit(input({ lines: [{ id: "L1", amount: 100, classCode: "luxury" }] }), config()).status).toBe("blocked");
    expect(postingSplit(input({ cofundingPct: 120 }), config()).issues).toContain("Co-funding 120% is outside 0–100.");
  });
});

describe("principal origin", () => {
  it("is Local when the origin country equals the entity's, Foreign otherwise, Local by default", () => {
    const entity = buildSeedConfig().legalEntities[0];
    expect([principalOrigin(HALDEN, entity), principalOrigin(ORCHARD, entity), principalOrigin({}, entity)]).toEqual(["foreign", "local", "local"]);
  });
});
