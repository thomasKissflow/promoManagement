import { describe, expect, it } from "vitest";
import { CHECK_SCORE, daysBetween, inWindow, mondaysIn, n, pct, periodsOverlap, round, sum, undecidedAmount, weekInWindow } from "./common";

describe("engine helpers", () => {
  it("sums and rounds half away from zero", () => {
    expect(sum([99_400, 78_000, 100_000])).toBe(277_400);
    expect(round(2.345, 2)).toBe(2.35);
    expect(round(-2.345, 2)).toBe(-2.35);
    expect(round(0.97083, 4)).toBe(0.9708);
    expect(pct(0.9708)).toBe(97);
  });
  it("treats a window end as the whole last day", () => {
    const start = "2026-07-01T00:00:00+04:00";
    const end = "2026-08-31T00:00:00+04:00";
    expect(inWindow("2026-08-31T23:59:59+04:00", start, end)).toBe(true);
    expect(inWindow("2026-09-01T00:00:00+04:00", start, end)).toBe(false);
    expect(inWindow("2026-06-30T23:59:59+04:00", start, end)).toBe(false);
  });
  it("counts a sell-out week when its Monday falls inside the window", () => {
    expect(weekInWindow("2026-08-31T00:00:00+04:00", "2026-07-01T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(true);
    expect(weekInWindow("2026-06-29T00:00:00+04:00", "2026-07-01T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(false);
  });
  it("lists the Dubai Mondays of a window, inclusive of both ends", () => {
    expect(mondaysIn("2027-02-08T00:00:00+04:00", "2027-03-09T00:00:00+04:00")).toEqual(["2027-02-08T00:00:00+04:00", "2027-02-15T00:00:00+04:00", "2027-02-22T00:00:00+04:00", "2027-03-01T00:00:00+04:00", "2027-03-08T00:00:00+04:00"]);
    expect(mondaysIn("2026-07-01T00:00:00+04:00", "2026-07-05T00:00:00+04:00")).toEqual([]);
    expect(mondaysIn("2026-07-06T00:00:00+04:00", "2026-07-06T00:00:00+04:00")).toEqual(["2026-07-06T00:00:00+04:00"]);
  });
  it("leaves undecided what is not accepted, disputed, recovered or written off, unrounded", () => {
    expect(undecidedAmount({ claimedAmount: 0.3, acceptedAmount: 0.1, disputedAmount: 0, recoveredAmount: 0, writtenOffAmount: 0 })).toBe(0.3 - 0.1);
  });
  it("measures days and overlaps with inclusive ends", () => {
    expect(daysBetween("2026-09-23T22:14:00+04:00", "2026-09-24T02:05:00+04:00")).toBeCloseTo(0.1604, 4);
    expect(periodsOverlap("2026-07-01T00:00:00+04:00", "2026-07-14T00:00:00+04:00", "2026-07-14T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(true);
    expect(periodsOverlap("2026-07-01T00:00:00+04:00", "2026-07-14T00:00:00+04:00", "2026-07-15T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(false);
  });
  it("scores checks and formats plain numbers", () => {
    expect([CHECK_SCORE.pass, CHECK_SCORE.warn, CHECK_SCORE.fail]).toEqual([1, 0.5, 0]);
    expect(n(14_200)).toBe("14,200");
    expect(n(0.125)).toBe("0.13");
  });
});
