import { describe, expect, it } from "vitest";
import { formatAed } from "@/lib/format";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { createDemoServices } from "@/services/demo";
import { overnightSince, overnightWork } from "./agentActivity.logic";

describe("overnightWork", () => {
  it("tells Act 1's overnight story from the stored agent runs", () => {
    const o = overnightWork(buildSeedWorld(), DEMO_DESIGN_NOW);
    expect(o.sentence).toBe("Claim Intake read 6 deductions · Straight-Through Settler settled 9 lines (AED 486K) · 2 sent to the exception queue");
    expect([o.intakeClaims, o.settledLines, o.settledAmount, o.escalated]).toEqual([6, 9, 486_000, 2]);
    expect(o.runs[0].at >= o.runs[o.runs.length - 1].at).toBe(true);
  });
  it("starts at 18:00 on the previous Dubai day, whatever the time of the demo", () => {
    expect(overnightSince("2026-09-24T09:00:00+04:00")).toBe("2026-09-23T18:00:00+04:00");
    expect(overnightSince("2026-09-24T21:30:00+04:00")).toBe("2026-09-23T18:00:00+04:00");
  });
  it("leaves a reversed settlement out and says so", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const reversed = await svc.settlements.reverse("STL-2026-0320", { kind: "human", personId: "ps-mariam" });
    const o = overnightWork(svc.debugWorld(), DEMO_DESIGN_NOW);
    expect(o.settledAmount).toBe(486_000 - reversed.amount);
    expect(o.sentence).toContain(`settled 8 lines (${formatAed(486_000 - reversed.amount, { compact: true })})`);
    expect(o.sentence.endsWith("1 settlement reversed")).toBe(true);
  });
});
