import { describe, expect, it } from "vitest";
import { aiFooter, bulletGeometry, confidenceTone, envelopeSegments, lifecycleView, proofRingModel, PROMOTION_STAGES, shelfScene } from "./geometry";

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

describe("confidenceTone", () => {
  it("bands confidence", () => {
    expect(confidenceTone(0.96)).toBe("proof");
    expect(confidenceTone(0.9)).toBe("proof");
    expect(confidenceTone(0.78)).toBe("attention");
    expect(confidenceTone(0.4)).toBe("critical");
  });
});

describe("shelfScene", () => {
  const opts = { display: true, priceTag: "promo" as const, brandHue: 30 };
  it("is deterministic for a seed", () => expect(shelfScene("store-7", opts)).toEqual(shelfScene("store-7", opts)));
  it("differs between seeds", () => expect(shelfScene("store-7", opts).products).not.toEqual(shelfScene("store-8", opts).products));
  it("fills three shelves inside the frame", () => {
    const s = shelfScene("store-7", opts);
    expect(s.products.length).toBeGreaterThan(12);
    for (const p of s.products) {
      expect(p.x).toBeGreaterThanOrEqual(20);
      expect(p.x + p.w).toBeLessThanOrEqual(180);
    }
  });
  it("shows the promo banner only when the display is up", () => {
    expect(shelfScene("s", opts).banner).toBe(true);
    expect(shelfScene("s", { ...opts, display: false }).banner).toBe(false);
  });
});

describe("aiFooter", () => {
  const now = Date.parse("2026-09-24T10:00:00Z");
  it("labels previews honestly", () => expect(aiFooter({ state: "preview", now })).toBe("AI preview · connects in the final pass"));
  it("labels previews with a custom connection phase", () => expect(aiFooter({ state: "preview", now, connectsIn: "Phase 10" })).toBe("AI preview · connects in Phase 10"));
  it("labels a preview that shows a stored text, with its basis", () => expect(aiFooter({ state: "preview", now, stored: true, basis: "sell-out baseline, claims and evidence" })).toBe("AI preview · connects in the final pass · stored text · basis: sell-out baseline, claims and evidence"));
  it("labels an illustrative preview as not model output", () => expect(aiFooter({ state: "preview", now, stored: true, illustrative: true, basis: "the rules verdict and the computed facts" })).toBe("AI preview · connects in the final pass · illustrative text written from the computed facts, not model output · basis: the rules verdict and the computed facts"));
  it("labels unavailability", () => expect(aiFooter({ state: "unavailable", now })).toBe("AI unavailable · showing computed facts only"));
  it("shows model, basis and age when ready", () => expect(aiFooter({ state: "ready", model: "Gemini", basis: "2 claims, 3 visits", generatedAt: "2026-09-24T09:58:00Z", now })).toBe("Gemini · basis: 2 claims, 3 visits · 2 min ago"));
  it("marks stale output", () => expect(aiFooter({ state: "stale", generatedAt: "2026-09-21T10:00:00Z", now })).toBe("Gemini · last generated 3 days ago"));
});
