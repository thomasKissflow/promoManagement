import { describe, expect, it } from "vitest";
import type { SupportEnvelope, World } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { envelopePosition, envelopeTone, envelopeWithPlan, isCommitting, previewAmount, thresholdsFromPolicy } from "./envelope";

const envelope = (w: World, id: string): SupportEnvelope => {
  const e = w.supportEnvelopes.find((x) => x.id === id);
  if (e === undefined) throw new Error(id);
  return e;
};

describe("envelopeTone", () => {
  it("is attention from the warn share (inclusive) and critical only above the hold share", () => {
    expect(envelopeTone(0.8999)).toBe("normal");
    expect(envelopeTone(0.9)).toBe("attention");
    expect(envelopeTone(1)).toBe("attention");
    expect(envelopeTone(1.0001)).toBe("critical");
    expect(envelopeTone(0.85, { warnPct: 0.8, holdPct: 0.95 })).toBe("attention");
  });
});

describe("envelopePosition", () => {
  it("commits from funds review to completed by stage code, never drafts, sent-back, cancelled or retired ones (BR2, D62)", () => {
    const w = buildSeedWorld();
    const at = (id: string) => {
      const p = w.promotions.find((x) => x.id === id);
      if (p === undefined) throw new Error(id);
      return p;
    };
    // ACT.EXEC, ACT.FUNDS, ACT.L2, ACT.DONE commit; ACT.REQ, a sent-back ACT.REQ, ACT.PRINCIPAL_RET and ACT.CANCELLED do not.
    expect(["PRM-2026-0142", "PRM-2026-0163", "PRM-2026-0157", "PRM-2026-0131"].map((id) => isCommitting(at(id)))).toEqual([true, true, true, true]);
    expect(["PRM-2027-0007", "PRM-2026-0156", "PRM-2026-0172", "PRM-2026-0168"].map((id) => isCommitting(at(id)))).toEqual([false, false, false, false]);
    expect(previewAmount(at("PRM-2027-0007"))).toBe(at("PRM-2027-0007").plannedSpend);
    expect(previewAmount(at("PRM-2026-0142"))).toBe(0);
  });
  // story-01: settled counts only what settles money (settlesMoney). The four Halden overnight sets reversed before posting
  // (STL-2026-0318 277,400, 0319 48,300, 0321 54,400, 0323 40,800 = 420,900) keep status "approved" (D62) and used to
  // count: settled was 710,300, above what was claimed after Act 3.
  it("derives Halden FY26 H2 from the seed: committed 1,220,000, claimed 907,100, settled 289,400 (sets reversed before posting settle nothing)", () => {
    const w = buildSeedWorld();
    const pos = envelopePosition(envelope(w, "env-hal-fy26h2"), w);
    expect(pos).toMatchObject({ cap: 1_800_000, committed: 1_220_000, claimed: 907_100, settled: 289_400, available: 580_000, preview: 0, tone: "normal" });
    expect(pos.settled).toBeLessThanOrEqual(pos.claimed);
    expect(pos.committingPromotionIds).toEqual(["PRM-2026-0131", "PRM-2026-0142", "PRM-2026-0145", "PRM-2026-0147", "PRM-2026-0152"]);
  });
  it("nets conceded amounts out of claimed and ignores void claims and reversed settlements", () => {
    const w = buildSeedWorld();
    const line = w.claimLines.find((l) => l.id === "DN-PG-2291-L5");
    const claim = w.claims.find((c) => c.id === "DF-CLM-0612");
    const stl = w.settlements.find((s) => s.id === "STL-2026-0314");
    if (line === undefined || claim === undefined || stl === undefined) throw new Error("seed");
    line.recoveredAmount = 22_800;
    claim.status = "void";
    stl.status = "reversed";
    const pos = envelopePosition(envelope(w, "env-hal-fy26h2"), w);
    expect(pos.claimed).toBe(907_100 - 22_800 - 48_300);
    expect(pos.settled).toBe(289_400 - 90_000);
  });
  it("previews Ramadan Hydration: Halden FY27 H1 goes from 1,720,000 (72%) to 2,330,000 of 2,400,000 (97%)", () => {
    const w = buildSeedWorld();
    const rh = w.promotions.find((p) => p.id === "PRM-2027-0007");
    if (rh === undefined) throw new Error("seed");
    const pos = envelopeWithPlan(rh, w.supportEnvelopes, w, thresholdsFromPolicy(w.policies[0]));
    expect(pos).toMatchObject({ committed: 1_720_000, preview: 610_000, committedWithPreview: 2_330_000, availableWithPreview: 70_000, tone: "attention" });
    expect(Math.round(pos.utilisation * 100)).toBe(72);
    expect(Math.round(pos.utilisationWithPreview * 100)).toBe(97);
  });
  it("rounds money to the fils but leaves utilisation unrounded (tone, the Guardian and the verdict decide on it)", () => {
    const w = buildSeedWorld();
    const committing = w.promotions.filter((p) => p.envelopeId === "env-hal-fy26h2" && isCommitting(p));
    committing.forEach((p, i) => (p.plannedSpend = i === 0 ? 0.1 : i === 1 ? 0.2 : 0));
    const pos = envelopePosition(envelope(w, "env-hal-fy26h2"), w, { preview: 0.1 });
    expect([pos.committed, pos.available, pos.preview, pos.committedWithPreview, pos.availableWithPreview]).toEqual([0.3, 1_799_999.7, 0.1, 0.4, 1_799_999.6]);
    expect(pos.utilisation).toBe(0.3 / 1_800_000);
    expect(pos.utilisationWithPreview).toBe(0.4 / 1_800_000);
  });
  it("turns critical when a preview takes the envelope over its cap", () => {
    const w = buildSeedWorld();
    const pos = envelopePosition(envelope(w, "env-hal-fy27h1"), w, { preview: 680_001 });
    expect(pos.tone).toBe("critical");
    expect(envelopePosition(envelope(w, "env-hal-fy27h1"), w, { preview: 680_000 }).tone).toBe("attention");
  });
});
