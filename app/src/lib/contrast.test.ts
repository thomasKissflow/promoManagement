import { describe, expect, it } from "vitest";
import { contrastRatio, parseOklch } from "./contrast";

describe("contrast", () => {
  it("parses oklch() values", () => {
    expect(parseOklch("oklch(0.47 0.19 348)")).toEqual({ l: 0.47, c: 0.19, h: 348 });
    expect(parseOklch("oklch(1 0 0)")).toEqual({ l: 1, c: 0, h: 0 });
  });
  it("rejects non-oklch values", () => {
    expect(() => parseOklch("#ffffff")).toThrow(/oklch/);
  });
  it("returns 21 for white on black and 1 for identical colours", () => {
    expect(contrastRatio(parseOklch("oklch(1 0 0)"), parseOklch("oklch(0 0 0)"))).toBeCloseTo(21, 0);
    expect(contrastRatio(parseOklch("oklch(0.5 0.1 200)"), parseOklch("oklch(0.5 0.1 200)"))).toBeCloseTo(1, 5);
  });
  it("matches the verified ink-on-white ratio", () => {
    expect(contrastRatio(parseOklch("oklch(0.22 0.018 262)"), parseOklch("oklch(1 0 0)"))).toBeCloseTo(17.3, 0);
  });
});
