import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { builderView } from "./builder.logic";
import { activityForm, activityOptionsFrom, lumpSumInput } from "./builderActivity.logic";

const a = () => {
  const v = builderView(buildSeedWorld(), "PRM-2027-0007", DEMO_DESIGN_NOW, "ps-rania");
  if (v?.activity == null) throw new Error("seed");
  return v.activity;
};

describe("the activity form", () => {
  it("starts from the activity and sends only what changed", () => {
    const p = a();
    const f = activityForm(p);
    expect(f).toEqual({ typeId: "at-seasonal", salesUnitId: p.salesUnitId, accountLevel: "chain", cofunding: "60", principalReference: "HAL-2027-0007", supportingDocumentRef: "PRM-2027-0007-plan.pdf", isSellOut: false });
    expect(activityOptionsFrom(p, f)).toEqual({ options: null, error: null });
    expect(activityOptionsFrom(p, { ...f, cofunding: "45%", typeId: "at-off-shelf", principalReference: " " })).toEqual({ options: { activityTypeId: "at-off-shelf", cofundingPct: 45, principalReference: null }, error: null });
    expect(activityOptionsFrom(p, { ...f, cofunding: "" }).options).toEqual({ cofundingPct: null });
    expect(activityOptionsFrom(p, { ...f, cofunding: "120" })).toEqual({ options: null, error: "Co-funding is a share from 0 to 100%." });
  });
  it("names the facts the rules read: entity, account, checkpoint, engagement, optional steps, tax", () => {
    expect(a().facts.map((x) => [x.label, x.value])).toEqual([
      ["Legal entity", "Crescent Bay Distribution"], ["Customer account", "Palmgate Hypermarkets"], ["Chain", "CH-PALMGATE"], ["Principal checkpoint", "Post-approval"],
      ["Customer engagement", "Portal"], ["Optional steps", "Readiness and Review"], ["Origin", "Next-Cycle Planner"], ["Planned incl. tax", "AED 640,500"]
    ]);
  });
});

describe("a lump-sum line", () => {
  it("is one unit at the amount with no SKU or store, and says what is missing", () => {
    expect(lumpSumInput("mech-sampling", " Iftar tent ", "20,000")).toEqual({ input: { mechanicId: "mech-sampling", skuId: null, storeId: null, plannedQty: 1, unitRate: 20_000, targetQty: null, note: "Iftar tent", lineType: "lump_sum" }, error: null });
    expect(lumpSumInput("mech-sampling", "", "20000").error).toBe("Describe what the amount pays for.");
    expect(lumpSumInput("mech-sampling", "Tent", "0").error).toBe("The amount is in AED and above zero.");
    expect(lumpSumInput("", "Tent", "10").error).toBe("Choose the mechanic.");
  });
});
