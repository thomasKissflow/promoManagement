// The final pass's live AI cards (F1, G6, F2, the partner photo check) on the seed: every figure is the engines' own,
// named as a token; a tokenised answer is filled by code; an answer with a figure not in the facts is refused.
import { describe, expect, it } from "vitest";
import { displayCheckPrompt } from "@/ai/features";
import { GroundingError } from "@/ai/facts";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { decisionsView } from "../approver/decisions.logic";
import { builderView } from "../trade/builder.logic";
import { forecastExplanationSpec, forecastIllustrative, fundsRiskIllustrative, fundsRiskNoteSpec, guardianIllustrative, guardianNoteSpec, partnerPhotoNote, type GuardianNoteFacts } from "./aiFacts.logic";
import { disputeView } from "./disputeView.logic";

const NOW = DEMO_DESIGN_NOW;
const w = buildSeedWorld();
const values = (facts: ReadonlyArray<{ key: string; value: string }>) => Object.fromEntries(facts.map((f) => [f.key, f.value]));
const builder = builderView(w, "PRM-2027-0007", NOW);
const decision = decisionsView(w, "PRM-2027-0007", "ps-tariq", NOW).selected;
if (builder === null || decision === null) throw new Error("no Ramadan plan on the seed");

describe("F1 · why this forecast range", () => {
  const s = forecastExplanationSpec(builder.promotion.name, builder.forecast);
  it("names the forecast engine's figures, drivers and learned returns as tokens", () => {
    expect(values(s.task.facts)).toMatchObject({ baseline: "22,191", incLow: "8,059", incHigh: "12,526", season: "+14.69%", weather: "×1.00", mech1: "Display", mech1Rate: "21.35", mech1Range: "±20%", mech3Range: "±30%" });
    expect(s.task.facts.find((f) => f.key === "weather")?.label).toMatch(/fixed demo value/);
    expect(s.task.feature).toBe("forecastExplainer");
  });
  it("fills a tokenised answer and refuses a typed figure", () => {
    const p = s.prompt();
    expect(p.parse({ en: "The range runs {incLow}–{incHigh} cases because {mech1} returns {mech1Rate} per AED 1,000 within {mech1Range}." }).text).toBe("The range runs 8,059–12,526 cases because Display returns 21.35 per AED 1,000 within ±20%.");
    expect(() => p.parse({ en: "The range runs 8,000 to 13,000 cases." })).toThrow(GroundingError);
  });
  it("writes an illustrative fallback from the same figures", () => {
    expect(forecastIllustrative(builder.forecast)).toBe("The range of 8,059–12,526 incremental cases on a 22,191-case baseline comes from the returns learned per mechanic, each ±20% to ±40% by how close its evidence is; Display carries the most. The season moves the baseline +14.69%; the weather factor is a fixed demo value.");
  });
});

describe("G6 · the Budget Guardian's explanation", () => {
  const b = builder.budget;
  if (b.proposal === null) throw new Error("no proposal on the seed");
  const facts: GuardianNoteFacts = { planName: builder.promotion.name, pctWithPlan: b.pct, reasons: b.guardian.reasons, maxLineCutShare: Number(b.guardian.policyApplied.maxLineCutShare ?? 0.6), proposal: b.proposal };
  const s = guardianNoteSpec(facts);
  it("explains the storyline's move: AED 40,000 of the AED 64,000 flyer, 97% to 95.4%", () => {
    expect(values(s.task.facts)).toMatchObject({ move: "AED 40,000", lineSpend: "AED 64,000", pctWithPlan: "97%", afterPct: "95.4%", maxShare: "60%", lineItem: "New Year flyer, front page" });
    expect(s.prompt().parse({ en: "Moving {move} from {line} takes the envelope from {pctWithPlan} to {afterPct}." }).text).toBe("Moving AED 40,000 from PRM-2026-0158-L12 takes the envelope from 97% to 95.4%.");
    expect(() => s.prompt().parse({ en: "Move AED 45,000." })).toThrow(GroundingError);
    expect(guardianIllustrative(facts)).toContain("Moving AED 40,000 of its AED 64,000 brings the envelope to 95.4%");
  });
  it("shares one stored note between the builder and the funds step (the same facts, the same key)", () => {
    const g = decision.facts.guardian;
    if (g.proposal === null) throw new Error("no proposal at the funds step");
    expect(guardianNoteSpec({ ...facts, pctWithPlan: g.pctWithPlan, reasons: g.decision.reasons, proposal: g.proposal }).key).toBe(s.key);
  });
});

describe("F2 · why this funds risk score", () => {
  const r = decision.facts.risk;
  const s = fundsRiskNoteSpec(r, decision.facts.banner);
  it("names the score, the band and each part's points; the parts' facts are findings", () => {
    expect(values(s.task.facts)).toMatchObject({ partner: "Palmgate", score: "51", band: "medium", inflationPts: "14.4", headroomPts: "34.2", disputesPts: "2.4" });
    expect(s.task.findings).toContain("Request inflation: Palmgate requests ran 18% above approved (14.4 of 40 points).");
    expect(s.prompt().parse({ en: "{partner} scores {score} out of 100: envelope headroom gives {headroomPts} points, and requests ran 18% above approved." }).text).toBe("Palmgate scores 51 out of 100: envelope headroom gives 34.2 points, and requests ran 18% above approved.");
    expect(() => s.prompt().parse({ en: "Requests ran 25% above approved." })).toThrow(GroundingError);
  });
  it("writes an illustrative fallback naming the largest part", () => {
    expect(fundsRiskIllustrative(r, decision.facts.banner)).toBe("Palmgate requests have historically run 18% above what was approved. The largest part of the 51/100 score is envelope headroom: 97% of the envelope with this plan, 34.2 of 40 points.");
  });
});

describe("F6 · the photo check on a partner's counter-photo", () => {
  const v = disputeView(w, "DSP-2026-029", NOW);
  it("looks for the promotion brand's range", () => {
    expect(v?.range.length).toBeGreaterThan(0);
  });
  it("reports what it sees; code writes the stored note with the rules' date check", () => {
    const p = displayCheckPrompt({ mimeType: "image/jpeg", base64: "AAAA" }, { storeName: "Palmgate Motor City", skuNames: ["A 1.5L", "B 1.5L", "C 1L"] });
    expect(p.feature).toBe("partnerPhotoCheck");
    expect(p.parts[0]).toEqual({ inlineData: { mimeType: "image/jpeg", data: "AAAA" } });
    const o = p.parse({ displayPresent: true, skusSeen: ["A 1.5L", "C 1L", "Z invented"], confidence: 0.9, note: "A branded gondola end with the promoted bottles faced." });
    expect(o).toEqual({ displayPresent: true, skusSeen: ["A 1.5L", "C 1L"], confidence: 0.9, note: "A branded gondola end with the promoted bottles faced." });
    expect(partnerPhotoNote(o, 3, true)).toBe("Display present. 2 of 3 promoted SKUs visible. Taken inside the promotion window (rules). Model's note: A branded gondola end with the promoted bottles faced.");
    expect(p.parse({ displayPresent: false, skusSeen: [], confidence: 2, note: "Only 3 bottles." })).toMatchObject({ confidence: 1, note: "" });
    expect(() => p.parse({ skusSeen: [] })).toThrow(/whether a display is present/);
  });
});
