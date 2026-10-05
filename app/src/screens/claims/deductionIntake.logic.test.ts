import { describe, expect, it } from "vitest";
import { matchDeduction } from "@/domain/engines";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { portalClaim } from "@/seed/sliceS3";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { INTAKE_SAMPLES, intakeInputOf, intakeOptions } from "./deductionIntake.logic";

const svc = () => createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });

describe("deduction intake from every channel (D36, D65)", () => {
  const w = buildSeedWorld();
  it("offers one waiting document per channel, the reader said before reading (no AI on a paper claim)", () => {
    const o = intakeOptions(w);
    expect(o.map((x) => [x.channelLabel, x.sample.documentNumber, x.total, x.simulated, x.readAlready])).toEqual([
      ["Statement deduction", "SQ-ST-3320", 18_000, false, false], ["Portal claim", "PC-PG-3001", 51_800, false, false], ["Email (simulated)", "DF-CLM-0640", 48_300, true, false],
      ["WhatsApp (simulated)", "SQ-DN-3330", 9_600, true, false], ["Manual", "PG-MAN-0007", 33_600, false, false]
    ]);
    const sim = "Simulated read: the sample's lines are filled in (no model call) and Claim Intake's rules check them";
    expect(o.map((x) => x.reader)).toEqual([sim, `${sim}, in your session`, sim, sim, "You type it in: no AI reads it"]);
    expect(o[1].uploadedBy).toBe("Faisal Qureshi");
  });
  it("keeps the portal claim exactly the one seed slice S3 describes (PC-PG-3001, AED 51,800, Back to School Hair Care)", () => {
    const seeded = portalClaim(w);
    const input = intakeInputOf(INTAKE_SAMPLES[1], "ps-mariam");
    const { id: _i, claimId: _c, lineNo: _n, promotionId: _p, acceptedAmount: _a, disputedAmount: _d, recoveredAmount: _r, writtenOffAmount: _wo, match, ...line } = seeded.lines[0];
    expect(input.lines).toEqual([{ ...line, brandId: match?.brandId }]);
    expect([input.documentNumber, input.statementAmount, input.partnerId, input.principalId, input.uploadedBy, input.intakeConfidence]).toEqual([seeded.claim.id, 51_800, seeded.claim.partnerId, seeded.claim.principalId, { kind: "human", personId: "ps-faisal" }, null]);
    // No model reads the sample: no AI source and no invented confidence (ui-3, F7).
    expect(input.intakeSource).toBe("manual");
  });
  it("reads each into a deduction at Intake, and the matching engine finds what each sample says it will", async () => {
    const s = svc();
    const found: Array<[string, string, number, number, number, string[]]> = [];
    for (const x of INTAKE_SAMPLES) {
      const c = await s.claims.intakeDeduction(intakeInputOf(x, "ps-mariam"), x.channel === "manual" ? { kind: "human", personId: "ps-mariam" } : { kind: "agent", agent: "claim_intake" });
      expect(c.deduction).toMatchObject({ stageCode: "DED.INTAKE", channel: x.channel });
      const m = matchDeduction(s.debugWorld(), c.id);
      found.push([c.id, m.classification, m.matchedAmount, m.duplicateAmount, m.unmatchedAmount, m.activityIds]);
    }
    expect(found).toEqual([
      ["SQ-ST-3320", "matched", 18_000, 0, 0, ["PRM-2026-0150"]],
      ["PC-PG-3001", "matched", 51_800, 0, 0, ["PRM-2026-0149"]],
      ["DF-CLM-0640", "unmatched", 0, 48_300, 0, []],
      ["SQ-DN-3330", "unmatched", 0, 0, 9_600, []],
      ["PG-MAN-0007", "matched", 33_600, 0, 0, ["PRM-2026-0149"]]
    ]);
    expect(intakeOptions(s.debugWorld()).every((o) => o.readAlready)).toBe(true);
  });
  it("refuses a portal claim that is not the Retail Partner's own upload (D36)", async () => {
    await expect(svc().claims.intakeDeduction({ ...intakeInputOf(INTAKE_SAMPLES[1], "ps-mariam"), uploadedBy: { kind: "human", personId: "ps-mariam" } }, { kind: "agent", agent: "claim_intake" })).rejects.toThrow(/Palmgate Hypermarkets's own Retail Partner login/);
  });
});
