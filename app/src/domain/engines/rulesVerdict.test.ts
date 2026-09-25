import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { authorityForPromotion, routeAuthority } from "./authority";
import { predictBounce, type BounceReport } from "./bounce";
import { envelopeWithPlan, type EnvelopePosition } from "./envelope";
import { fundsRiskForPromotion, fundsRiskScore } from "./fundsRisk";
import { rulesVerdict } from "./rulesVerdict";

const w = buildSeedWorld();
const rh = w.promotions.find((p) => p.id === "PRM-2027-0007");
if (rh === undefined) throw new Error("seed");
const env = envelopeWithPlan(rh, w.supportEnvelopes, w);
const risk = fundsRiskForPromotion(w, rh.id);
const authority = authorityForPromotion(rh, w);
const clean: BounceReport = { flags: [], storesWithoutTargets: [], willBounce: false };
const at = (utilisationWithPreview: number): EnvelopePosition => ({ ...env, utilisationWithPreview });

describe("rulesVerdict", () => {
  it("says Approve with note for Ramadan Hydration once it is clean: 97% of the envelope and Palmgate's 18%", () => {
    expect(rulesVerdict({ envelope: env, risk, bounce: clean, authority, partnerName: "Palmgate" })).toEqual({
      verdict: "approve_with_note",
      label: "Approve with note",
      holds: [],
      notes: ["This plan takes the envelope to 97% of its cap.", "Palmgate requests have historically run 18% above what was approved."]
    });
  });
  it("holds while blocking bounce flags remain", () => {
    const r = rulesVerdict({ envelope: env, risk, bounce: predictBounce(w, rh.id), authority, partnerName: "Palmgate" });
    expect(r.verdict).toBe("hold");
    expect(r.holds).toEqual(["3 issues would get it sent back."]);
    expect(r.notes).toContain("1 advisory flag from the bounce check.");
  });
  it("holds above the cap and notes from the warn share, both boundaries inclusive of the warn line", () => {
    const low = fundsRiskScore({ requestInflation: 0, utilisationAfter: 0.5, disputeRate: 0 });
    expect(rulesVerdict({ envelope: at(1.0001), risk: low, bounce: clean, authority, partnerName: "Palmgate" }).holds).toEqual(["The envelope would be at 100% of its cap."]);
    expect(rulesVerdict({ envelope: at(1), risk: low, bounce: clean, authority, partnerName: "Palmgate" }).verdict).toBe("approve_with_note");
    expect(rulesVerdict({ envelope: at(0.9), risk: low, bounce: clean, authority, partnerName: "Palmgate" }).verdict).toBe("approve_with_note");
    expect(rulesVerdict({ envelope: at(0.8999), risk: low, bounce: clean, authority, partnerName: "Palmgate" })).toMatchObject({ verdict: "approve", label: "Approve", notes: [] });
  });
  it("names the partner's inflation only when requests ran above approved; otherwise it states the medium risk plainly", () => {
    const zero = fundsRiskScore({ requestInflation: 0, utilisationAfter: 1, disputeRate: 0.05 });
    expect([zero.score, zero.band, zero.facts.requestInflationPct]).toEqual([50, "medium", 0]);
    expect(rulesVerdict({ envelope: at(0.5), risk: zero, bounce: clean, authority, partnerName: "Palmgate" }).notes).toEqual(["Funds risk is medium (50/100)."]);
    const negative = fundsRiskScore({ requestInflation: -0.1, utilisationAfter: 1, disputeRate: 0.05 });
    expect([negative.band, negative.facts.requestInflationPct]).toEqual(["medium", -10]);
    expect(rulesVerdict({ envelope: at(0.5), risk: negative, bounce: clean, authority, partnerName: "Palmgate" }).notes).toEqual(["Funds risk is medium (50/100)."]);
  });
  it("notes an authority fallback: no rule matched, so it goes to the General Manager", () => {
    const low = fundsRiskScore({ requestInflation: 0, utilisationAfter: 0.5, disputeRate: 0 });
    const fallback = routeAuthority({ amount: 149_999.5, mechanicIds: [], partnerTier: "key" }, w.authorityRules);
    expect(fallback.fallback).toBe(true);
    expect(rulesVerdict({ envelope: at(0.5), risk: low, bounce: clean, authority: fallback, partnerName: "Palmgate" })).toMatchObject({ verdict: "approve_with_note", holds: [], notes: ["No authority rule matched; routed to the General Manager."] });
  });
  it("holds on high funds risk", () => {
    const high = fundsRiskScore({ requestInflation: 0.5, utilisationAfter: 1, disputeRate: 0 });
    expect(rulesVerdict({ envelope: at(0.5), risk: high, bounce: clean, authority, partnerName: "Palmgate" }).holds).toEqual(["Funds risk is high (80/100)."]);
  });
});
