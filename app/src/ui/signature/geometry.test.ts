import { describe, expect, it } from "vitest";
import { bulletGeometry, envelopeSegments, lifecycleView, proofRingModel, PROMOTION_STAGES } from "./geometry";

describe("proofRingModel", () => {
  it("describes partial coverage with blocked stores", () => {
    expect(proofRingModel(11, 14, 3)).toEqual({ fraction: 11 / 14, blockedFraction: 3 / 14, complete: false, label: "Evidence 11 of 14 stores, 3 blocked" });
  });
  it("marks full coverage as complete", () => {
    expect(proofRingModel(14, 14)).toMatchObject({ complete: true, label: "Evidence complete: 14 of 14 stores" });
  });
  it("clamps blocked so verified + blocked never exceeds total", () => {
    expect(proofRingModel(12, 14, 5).blockedFraction).toBeCloseTo(2 / 14);
  });
  it("handles an empty scope", () => {
    expect(proofRingModel(0, 0)).toMatchObject({ fraction: 0, complete: false, label: "No stores in scope" });
  });
});

describe("envelopeSegments", () => {
  it("turns cumulative figures into disjoint segments that fill the bar", () => {
    const r = envelopeSegments({ cap: 2_400_000, settled: 600_000, claimed: 900_000, committed: 1_720_000, preview: 610_000 });
    expect(r.segments.map((s) => [s.key, s.value])).toEqual([
      ["settled", 600_000],
      ["claimed", 300_000],
      ["committed", 820_000],
      ["preview", 610_000],
      ["available", 70_000]
    ]);
    expect(r.segments.reduce((a, s) => a + s.share, 0)).toBeCloseTo(1, 10);
    expect(r.usedShare).toBeCloseTo(2_330_000 / 2_400_000);
    expect(r.tone).toBe("attention");
  });
  it("goes critical past the cap and scales to the overrun", () => {
    const r = envelopeSegments({ cap: 100, settled: 0, claimed: 0, committed: 90, preview: 20 });
    expect(r.tone).toBe("critical");
    expect(r.segments.find((s) => s.key === "available")?.value).toBe(0);
    expect(r.segments.reduce((a, s) => a + s.share, 0)).toBeCloseTo(1, 10);
  });
  it("stays normal under 90%", () => {
    expect(envelopeSegments({ cap: 100, settled: 10, claimed: 20, committed: 50 }).tone).toBe("normal");
  });
});

describe("lifecycleView", () => {
  it("has ten stages", () => expect(PROMOTION_STAGES).toHaveLength(10));
  it("marks done, current and future around the current stage", () => {
    const v = lifecycleView("claim");
    expect(v.filter((s) => s.status === "done")).toHaveLength(7);
    expect(v.find((s) => s.key === "claim")?.status).toBe("current");
    expect(v.filter((s) => s.status === "future").map((s) => s.key)).toEqual(["settle", "review"]);
  });
  it("carries gate flags and notes", () => {
    const v = lifecycleView("claim", { budget: { flag: "ok", note: "Within envelope" }, execute: { flag: "warn", note: "Evidence 11/14" } });
    expect(v.find((s) => s.key === "execute")).toMatchObject({ flag: "warn", note: "Evidence 11/14" });
  });
});

describe("bulletGeometry", () => {
  it("converts ratios to percentages", () => expect(bulletGeometry(0.62, 0.5)).toEqual({ fill: 62, tick: 50 }));
  it("clamps overflow", () => expect(bulletGeometry(1.4, 1.2)).toEqual({ fill: 100, tick: 100 }));
  it("omits the tick without a target", () => expect(bulletGeometry(0.3)).toEqual({ fill: 30, tick: undefined }));
});
