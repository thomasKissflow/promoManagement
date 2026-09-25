import { describe, expect, it } from "vitest";
import { barShares, divergingLayout, linePath, niceCeil, pointShare, spanShare } from "./geometry";

describe("chart geometry", () => {
  it("rounds an axis maximum up to 1, 2 or 5 × 10^k", () => {
    expect([niceCeil(69_000), niceCeil(19_600), niceCeil(486_000), niceCeil(0.72), niceCeil(0.1), niceCeil(0)]).toEqual([100_000, 20_000, 500_000, 1, 0.1, 1]);
  });
  it("gives each bar its share of one common axis from zero", () => {
    expect(barShares([69_000, 6_000, 3_400])).toEqual([0.69, 0.06, 0.034]);
    expect(barShares([0, -5])).toEqual([0, 0]);
  });
  it("puts negative and positive bars either side of one zero line", () => {
    const l = divergingLayout([-0.72, 0.1]);
    expect([l.min, l.max]).toEqual([-1, 0.1]);
    expect(l.zero).toBeCloseTo(1 / 1.1, 6);
    expect(l.bars[0]).toMatchObject({ negative: true });
    expect(l.bars[0].start + l.bars[0].width).toBeCloseTo(l.zero, 6);
    expect(l.bars[1].start).toBeCloseTo(l.zero, 6);
    expect(divergingLayout([-0.5, -0.2]).zero).toBe(1);
  });
  it("places a waterfall step between two values on a zero-based axis, in either order", () => {
    expect(spanShare(32_477.47, 43_500, 50_000)).toEqual({ start: 32_477.47 / 50_000, width: (43_500 - 32_477.47) / 50_000 });
    expect(spanShare(43_500, 40_948.73, 50_000).start).toBeCloseTo(40_948.73 / 50_000, 9);
    expect(spanShare(0, 60_000, 50_000)).toEqual({ start: 0, width: 1 });
    expect(spanShare(0, 10, 0)).toEqual({ start: 0, width: 0 });
  });
  it("draws a line through a series on a 100 × 100 box and breaks it where a value is missing", () => {
    expect(linePath([0, 50, 100], 100)).toBe("M0 100 L50 50 L100 0");
    expect(linePath([null, 25, 25, null, 50], 100)).toBe("M25 75 L50 75 M100 50");
    expect(linePath([], 100)).toBe("");
    expect([pointShare(0, 5), pointShare(4, 5), pointShare(0, 1)]).toEqual([0, 1, 0.5]);
  });
});
