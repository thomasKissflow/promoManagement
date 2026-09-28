import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { copyDraftInput, copyOptions } from "./copyPromotion.logic";

const w = buildSeedWorld();

describe("start from a past promotion", () => {
  it("offers past promotions with a plan, newest first, never drafts", () => {
    const opts = copyOptions(w);
    expect(opts.length).toBeGreaterThan(5);
    const ids = new Set(opts.map((o) => o.id));
    expect(w.promotions.filter((p) => p.status === "draft").some((p) => ids.has(p.id))).toBe(false);
    expect(opts.find((o) => o.id === "PRM-2026-0142")?.label).toContain("Summer Chill");
  });

  it("re-dates the copy with the same length, keeps the lines and finds the envelope that covers it", () => {
    const r = copyDraftInput(w, "PRM-2026-0142", "2027-01-10", "ps-rania");
    if (!("input" in r)) throw new Error(r.error);
    expect(r.input.start).toBe("2027-01-10T00:00:00+04:00");
    expect(r.input.end).toBe("2027-03-12T00:00:00+04:00");
    expect(r.input.envelopeId).toBe("env-hal-fy27h1");
    expect(r.input.lines).toHaveLength(w.promotionLines.filter((l) => l.promotionId === "PRM-2026-0142").length);
    expect(r.input.name).toBe("Summer Chill · copy");
  });

  it("says why when no envelope covers the new window", () => {
    expect(copyDraftInput(w, "PRM-2026-0142", "2031-01-10", "ps-rania")).toEqual({ error: expect.stringContaining("No approved envelope") });
    expect(copyDraftInput(w, "PRM-2026-0142", "", "ps-rania")).toEqual({ error: "Pick a start date." });
  });
});
