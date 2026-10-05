import { describe, expect, it } from "vitest";
import { formatAed } from "@/lib/format";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { overnightSince, overnightWork } from "./agentActivity.logic";

describe("overnightWork", () => {
  it("tells Act 1's overnight story from the stored agent runs", () => {
    const o = overnightWork(buildSeedWorld(), DEMO_DESIGN_NOW);
    expect(o.sentence).toBe("Claim Intake read 6 deductions · Straight-Through Settler cleared 9 lines for posting (AED 486K) · 2 sent to the exception queue");
    expect([o.intakeClaims, o.clearedLines, o.clearedAmount, o.escalated]).toEqual([6, 9, 486_000, 2]);
    expect(o.runs[0].at >= o.runs[o.runs.length - 1].at).toBe(true);
  });
  it("starts at 18:00 on the previous Dubai day, whatever the time of the demo", () => {
    expect(overnightSince("2026-09-24T09:00:00+04:00")).toBe("2026-09-23T18:00:00+04:00");
    expect(overnightSince("2026-09-24T21:30:00+04:00")).toBe("2026-09-23T18:00:00+04:00");
  });
  it("counts the Settler's line decisions of record (D55): a decision no longer the Settler's drops out", () => {
    const w = buildSeedWorld();
    const line = w.claimLines.find((l) => l.id === "SQ-DN-3307-L2");
    if (line?.match === undefined) throw new Error("seed line missing");
    line.match = { ...line.match, decidedBy: { kind: "human", personId: "ps-mariam" } };
    const o = overnightWork(w, DEMO_DESIGN_NOW);
    expect([o.clearedLines, o.clearedAmount]).toEqual([8, 486_000 - 26_400]);
    expect(o.sentence).toContain(`cleared 8 lines for posting (${formatAed(486_000 - 26_400, { compact: true })})`);
    expect(o.sentence).not.toMatch(/settled|posted/);
  });
});
