import { describe, expect, it } from "vitest";
import { predictActivityBounce } from "@/domain/engines";
import type { World } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { memoryStore } from "@/lib/storage";
import { createDemoServices } from "@/services/demo";
import { builderView, type BuilderView } from "./builder.logic";
import { applyLineEdits, editSummary, fixForm, fixPatch, parseAmount, proposalForm, proposalPatch } from "./builderForms.logic";

const RH = "PRM-2027-0007";
const TODAY = DEMO_DESIGN_NOW.slice(0, 10);

function view(w: World): BuilderView {
  const v = builderView(w, RH, DEMO_DESIGN_NOW);
  if (v === null) throw new Error("seed");
  return v;
}

describe("line edits", () => {
  const v = view(buildSeedWorld());

  it("sends every line in its numbered order, unchanged when nothing is edited", () => {
    const r = applyLineEdits(v.lines.rows, {});
    expect([r.inputs.length, r.changed, r.total, r.delta, r.errors]).toEqual([18, [], 610_000, 0, {}]);
    expect(r.inputs[0]).toEqual({ mechanicId: "mech-display", skuId: null, storeId: "st-pg-al-barsha", plannedQty: 4, unitRate: 4_500, targetQty: 1_200, note: null });
    expect(Object.keys(r.inputs[0]).sort()).toEqual(["mechanicId", "note", "plannedQty", "skuId", "storeId", "targetQty", "unitRate"]);
  });
  it("recomputes the total from quantity × rate and names what changed", () => {
    const r = applyLineEdits(v.lines.rows, { "PRM-2027-0007-L15": { qty: "16,800" }, "PRM-2027-0007-L13": { target: "600" } });
    expect([r.changed, r.total, r.delta]).toEqual([["PRM-2027-0007-L13", "PRM-2027-0007-L15"], 628_000, 18_000]);
    expect(editSummary(r)).toBe("2 lines changed · AED 628,000 (+AED 18,000)");
    expect(r.inputs[12].targetQty).toBe(600);
  });
  it("keeps free goods at unit cost and refuses what is not a number", () => {
    const r = applyLineEdits(v.lines.rows, { "PRM-2027-0007-L18": { rate: "39" }, "PRM-2027-0007-L1": { qty: "four" }, "PRM-2027-0007-L2": { target: "12.5" } });
    expect(r.inputs[17].unitRate).toBe(40);
    expect(r.errors).toEqual({ "PRM-2027-0007-L1": "Enter a quantity of zero or more.", "PRM-2027-0007-L2": "The target is a whole number of cases." });
    expect([parseAmount("4,500"), parseAmount(" 12.5 "), parseAmount("-3"), parseAmount("")]).toEqual([4_500, 12.5, null, null]);
  });
  it("clears a target when its input is emptied", () => {
    const r = applyLineEdits(v.lines.rows, { "PRM-2027-0007-L1": { target: "" } });
    expect([r.inputs[0].targetQty, r.changed]).toEqual([null, ["PRM-2027-0007-L1"]]);
  });
});

describe("proposal form", () => {
  const v = view(buildSeedWorld());

  it("starts from the saved promotion with today's date for the agreement", () => {
    expect(proposalForm(v, TODAY)).toEqual({ objective: v.promotion.objective, successMetric: "Incremental cases over the Ramadan baseline", partnerCommitment: "", start: "2027-02-08", end: "2027-03-09", agree: false, agreedOn: TODAY });
    expect(proposalPatch(v, proposalForm(v, TODAY), TODAY)).toEqual({ patch: null, error: null });
  });
  it("sends only what changed, with form dates through dubaiDayStart", () => {
    const f = { ...proposalForm(v, TODAY), partnerCommitment: "14 gondola ends from week 1", end: "2027-03-12", agree: true, agreedOn: "2026-09-22" };
    expect(proposalPatch(v, f, TODAY)).toEqual({ patch: { partnerCommitment: "14 gondola ends from week 1", end: "2027-03-12T00:00:00+04:00", agreeProposal: true, agreedAt: "2026-09-22T00:00:00+04:00" }, error: null });
  });
  it("refuses a blank objective, a backwards window and an agreement in the future", () => {
    expect(proposalPatch(v, { ...proposalForm(v, TODAY), objective: " " }, TODAY).error).toBe("Add the objective.");
    expect(proposalPatch(v, { ...proposalForm(v, TODAY), end: "2027-02-01" }, TODAY).error).toBe("The window ends before it starts.");
    expect(proposalPatch(v, { ...proposalForm(v, TODAY), start: "2027-02-30" }, TODAY).error).toBe("Enter the window as two dates.");
    expect(proposalPatch(v, { ...proposalForm(v, TODAY), agree: true, agreedOn: "2026-09-25" }, TODAY).error).toBe("The agreement date cannot be in the future.");
  });
});

describe("bounce fixes (rebased: the trade activity's checks)", () => {
  it("sets the two targets and the commitment in one patch that also re-tags L1 with the plan's brand, which clears every blocking flag", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const v = view(svc.debugWorld());
    expect(v.review.agreementMissing).toBe(false);
    expect(v.review.activity?.retag).toEqual([{ lineId: `${RH}-L1`, lineNo: "L1", brandName: "Orchardline Crisps", toBrandName: "Halden Chill" }]);
    const form = { ...fixForm(v, TODAY), targets: { "st-pg-al-ain": "600", "st-pg-rak": "650" }, commitment: "14 gondola ends" };
    const { patch, errors } = fixPatch(v, form, TODAY);
    expect(errors).toEqual([]);
    expect(patch).toMatchObject({ partnerCommitment: "14 gondola ends" });
    expect(patch !== null && "agreeProposal" in patch).toBe(false);
    expect(patch?.lines?.map((l) => l.targetQty).slice(12, 14)).toEqual([600, 650]);
    // What the services store, fed back to the rules: the lines are rebuilt with their brands, nothing left to flag.
    await svc.promotions.updateDraft(RH, patch ?? {}, { kind: "human", personId: "ps-rania" });
    expect(predictActivityBounce(svc.debugWorld(), RH).flags).toEqual([]);
    expect(svc.debugWorld().promotionLines.find((l) => l.id === `${RH}-L1`)?.tradeLine?.brandId).toBe("br-halden-chill");
  });
  it("leaves the advisory commitment out when it is empty, says what is wrong with a bad target, and re-tags even with nothing typed", () => {
    const v = view(buildSeedWorld());
    const ok = fixPatch(v, { ...fixForm(v, TODAY), targets: { "st-pg-al-ain": "600", "st-pg-rak": "600" } }, TODAY);
    expect(ok.patch !== null && "partnerCommitment" in ok.patch).toBe(false);
    const bad = fixPatch(v, { targets: { "st-pg-al-ain": "0", "st-pg-rak": "x" }, agreedOn: "2026-09-30", commitment: "" }, TODAY);
    expect(bad).toEqual({ patch: null, errors: ["The target for Palmgate Al Ain is a whole number of cases above zero.", "The target for Palmgate Ras Al Khaimah is a whole number of cases above zero."] });
    expect(fixPatch(v, { targets: {}, agreedOn: "", commitment: "" }, TODAY).patch?.lines).toHaveLength(18);
  });
});
