// The live AI cards' facts on the seed: every figure the model may use is the engines' own, named as a token.
import { describe, expect, it } from "vitest";
import { GroundingError } from "@/ai/facts";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { decisionsView } from "../approver/decisions.logic";
import { claimRecordView } from "../claims/claimRecord.logic";
import { draftDispute } from "../claims/dispute.logic";
import { captureView } from "../field/capture.logic";
import { reviewView } from "../trade/reviews.logic";
import { approvalBriefSpec, disputeLetterSpec, matchExplanationSpec, photoExpect, plannerRationaleSpec, readingNote, reviewVerdictSpec } from "./aiFacts.logic";

const NOW = DEMO_DESIGN_NOW;
const w = buildSeedWorld();
const values = (facts: ReadonlyArray<{ key: string; value: string }>) => Object.fromEntries(facts.map((f) => [f.key, f.value]));

describe("AI facts on the seed", () => {
  const claim = claimRecordView(w, "DN-PG-2291");
  it("explains line 4 from the gate: 11 of 14 stores, AED 36,000 held, the three blocked stores by name", () => {
    const l4 = claim?.lines.find((l) => l.line.lineNo === 4);
    if (l4 === undefined) throw new Error("no line 4");
    const s = matchExplanationSpec(l4, "DN-PG-2291");
    expect(values(s.task.facts)).toMatchObject({ claimed: "AED 168,000", verified: "11", required: "14", held: "AED 36,000", blocked1: "Palmgate Silicon Oasis" });
    expect(s.task.facts.filter((f) => f.key.startsWith("blocked")).map((f) => f.value)).toEqual(["Palmgate Silicon Oasis", "Palmgate Motor City", "Palmgate Al Qusais"]);
    // A model answer with a figure not in these facts is refused; a tokenised one is filled by code.
    const p = s.prompt();
    expect(p.parse({ en: "Only {verified} of {required} stores have a verified photo, so the gate holds {held}." }).text).toBe("Only 11 of 14 stores have a verified photo, so the gate holds AED 36,000.");
    expect(() => p.parse({ en: "The gate holds AED 48,000." })).toThrow(GroundingError);
    expect(s.key).toBe(matchExplanationSpec(l4, "DN-PG-2291").key);
  });
  it("drafts the dispute letter from the rules' picks: AED 58,800 disputed across lines 4 and 5, signed by Mariam", () => {
    const d = draftDispute(w, "DN-PG-2291", NOW, { name: "Mariam Saleh", title: "Claims Analyst" });
    if (d === null) throw new Error("nothing to dispute");
    const s = disputeLetterSpec(d, d.items, d.analyst, d.promotionName);
    expect(values(s.task.facts)).toMatchObject({ disputed: "AED 58,800", line1: "4", line2: "5", analyst: "Mariam Saleh", partner: "Palmgate Hypermarkets" });
    expect(s.task.bilingual).toBe(true);
  });
  it("gives the review verdict the uplift engine's literals", () => {
    const v = reviewView(w, "PRM-2026-0142", NOW);
    if (v === null) throw new Error("no review");
    expect(values(reviewVerdictSpec(v).task.facts)).toMatchObject({ grossPct: "+33.94%", cannibalised: "2,551.27", dip: "860.3", net: "7,610.96" });
  });
  it("gives the planner rationale one line per mechanic with its rule reason", () => {
    const rec = w.nextCycleRecommendations[0];
    const s = plannerRationaleSpec({ sourceName: "Summer Chill", draftName: "Ramadan Hydration 2027", mix: rec.proposedMix.map((m) => ({ name: m.mechanicId, plannedSpend: m.plannedSpend, reason: m.reason })) });
    expect(s.task.findings).toHaveLength(3);
    expect(values(s.task.facts)).toMatchObject({ spend1: "AED 252,000", spend2: "AED 198,000", spend3: "AED 160,000" });
  });
  it("keeps the approval brief to the rules verdict", () => {
    const sel = decisionsView(w, "PRM-2027-0007", "ps-tariq", NOW).selected;
    if (sel === null) throw new Error("no selection");
    const s = approvalBriefSpec(sel.facts, sel.forecast, sel.brief);
    expect(s.verdict).toBe(sel.facts.verdict.verdict);
    const p = s.prompt();
    expect(p.parts[0]).toMatchObject({ text: expect.stringContaining(`The rules verdict is "${sel.facts.verdict.label}"`) });
  });
  it("prices the Al Barsha tag from the plan: Orange 1.5L at AED 7.80 regular, AED 6.97 with the AED 5 a case price-off", () => {
    const e = photoExpect("Palmgate Al Barsha", w.skus.filter((s) => s.brandId === "br-halden-chill"), "sku-hc-or15", 5);
    expect(e).toMatchObject({ tagSkuName: "Halden Chill Orange 1.5L", regularPrice: 7.8, promoPrice: 6.97 });
    expect(e?.skuNames).toHaveLength(5);
    const visit = w.storeVisits.find((v) => v.promotionId === "PRM-2027-0007");
    if (visit !== undefined) expect(captureView(w, visit.id)?.expect?.promoPrice).toBe(6.97);
  });
  it("writes the reader's note from the reading and the rules' check, with no dates", () => {
    const note = readingNote(
      { documentNumber: "DN-PG-2291", retailer: "Palmgate", languages: ["en", "ar"], documentTotal: 468_200, lines: [{ lineNo: 1, retailerRef: "PG-PO-7810", description: "x", quantity: 14_200, amount: 468_200, confidence: 0.9 }], note: "Clear print." },
      { linesTotal: 468_200, totalsAgree: true, lines: [], agreeing: 1, extra: 0, meanConfidence: 0.9 },
      5
    );
    expect(note).toBe("Read 1 lines from DN-PG-2291: PG-PO-7810 AED 468,200. The lines add up to the printed total of AED 468,200. 1 of 5 stored lines agree on reference and amount. Reader's note: Clear print.");
  });
});
