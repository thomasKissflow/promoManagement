import { describe, expect, it } from "vitest";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { deductionCounts, deductionRows } from "./deductions.logic";
import { INTAKE_SAMPLES, intakeInputOf } from "./deductionIntake.logic";

describe("deductionRows · Deductions by stage and channel", () => {
  const w = buildSeedWorld();
  it("lists every deduction newest first, with its stage, channel, the reader said honestly and the activity proposed", () => {
    const all = deductionRows(w, "all");
    // S3's 12 and S4's two in the Phase 4 claim loop (D124, D131).
    expect(all).toHaveLength(14);
    expect(all[0].claim.id).toBe("DF-CLM-0615");
    expect(all.every((r, i) => i === 0 || all[i - 1].claim.receivedAt >= r.claim.receivedAt)).toBe(true);
    expect(all.find((r) => r.claim.id === "DN-PG-2291")).toMatchObject({
      partnerName: "Palmgate Hypermarkets", stageLabel: "Matching", channelLabel: "Statement deduction", simulated: false, readBy: { label: "Read by Claim Intake (AI + rules) · 94% at intake", ai: true },
      activity: { name: "Summer Chill", state: "proposed" }, lines: 5, amount: 468_200, undecided: 190_800, intakeRun: { id: "AR-INT-DN-PG-2291" }
    });
    expect(all.find((r) => r.claim.id === "SQ-DN-3290")).toMatchObject({ stageLabel: "Closed", channelLabel: "WhatsApp (simulated)", simulated: true, classification: "Matched", activity: { name: "Souqline Summer Bulk", state: "linked" } });
  });
  it("narrows to what needs work (the six overnight deductions at matching), each stage, and counts by channel", () => {
    expect(deductionRows(w, "open").map((r) => r.claim.id)).toEqual(["DF-CLM-0615", "DF-CLM-0614", "SQ-DN-3307", "DF-CLM-0613", "DF-CLM-0612", "DN-PG-2291"]);
    expect(deductionRows(w, "intake")).toEqual([]);
    const c = deductionCounts(w);
    // S4's two deductions are in the sales unit claim loop (D131): their own tab, not "Needs work".
    expect(c.byFilter).toEqual({ open: 6, claim: 2, intake: 0, matching: 6, closed: 6, all: 14 });
    expect(deductionRows(w, "claim").map((r) => r.claim.id)).toEqual(["DF-CLM-0607", "SQ-DN-3296"]);
    expect(c.byChannel.map((x) => [x.label, x.count])).toEqual([["Statement deduction", 1], ["Portal claim", 0], ["Email (simulated)", 10], ["Manual", 0], ["WhatsApp (simulated)", 3]]);
    expect(c.openAmount).toBe(468_200 + 48_300 + 30_600 + 54_400 + 34_500 + 40_800);
  });
  it("shows the Retail Partner's portal claim at Intake once Claim Intake has read it (D36, D65), not matched yet", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const portal = INTAKE_SAMPLES.find((s) => s.channel === "portal_claim");
    if (portal === undefined) throw new Error("no portal sample");
    await svc.claims.intakeDeduction(intakeInputOf(portal, "ps-mariam"), { kind: "agent", agent: "claim_intake" });
    const rows = deductionRows(svc.debugWorld(), "intake");
    expect(rows.map((r) => [r.claim.id, r.channelLabel, r.stageLabel, r.activity, r.amount])).toEqual([["PC-PG-3001", "Portal claim", "Intake", null, 51_800]]);
    expect(deductionCounts(svc.debugWorld()).byFilter.open).toBe(7);
  });
});
