import { describe, expect, it } from "vitest";
import { barShares, divergingLayout, niceCeil } from "./geometry";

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
});
