import { describe, expect, it } from "vitest";
import { addDays, CANONICAL_ISO, dubaiDayIndex, dubaiDayStart, isCanonicalIso, shiftIso, toDubaiIso } from "./time";

describe("time", () => {
  it("formats an instant in canonical Dubai form", () => {
    expect(toDubaiIso(Date.parse("2026-09-24T05:00:00Z"))).toBe("2026-09-24T09:00:00+04:00");
    expect(CANONICAL_ISO.test("2026-09-24T09:00:00+04:00")).toBe(true);
    expect(CANONICAL_ISO.test("2026-09-24")).toBe(false);
  });
  it("shifts without changing a canonical string when the offset is zero", () => {
    expect(shiftIso("2026-07-01T00:00:00+04:00", 0)).toBe("2026-07-01T00:00:00+04:00");
    expect(shiftIso("2026-07-01T00:00:00+04:00", 3_600_000)).toBe("2026-07-01T01:00:00+04:00");
  });
  it("adds whole days across a month end", () => {
    expect(addDays("2026-08-31T00:00:00+04:00", 1)).toBe("2026-09-01T00:00:00+04:00");
    expect(addDays("2026-09-14T00:00:00+04:00", -357)).toBe("2025-09-22T00:00:00+04:00");
  });
  it("counts Dubai calendar days, not UTC days", () => {
    const d = dubaiDayIndex(Date.parse("2026-09-24T00:00:00+04:00"));
    expect(dubaiDayIndex(Date.parse("2026-09-24T23:59:59+04:00"))).toBe(d);
    expect(dubaiDayIndex(Date.parse("2026-09-25T00:00:00+04:00"))).toBe(d + 1);
  });
  it("turns a date input into the canonical start of that Dubai day", () => {
    expect(dubaiDayStart("2027-02-08")).toBe("2027-02-08T00:00:00+04:00");
    expect(CANONICAL_ISO.test(dubaiDayStart("2026-12-31"))).toBe(true);
    for (const bad of ["", "2027-2-8", "2027-02-30", "2027-02-08T00:00", "08/02/2027"]) expect(() => dubaiDayStart(bad), bad).toThrow(RangeError);
  });
  it("accepts only canonical timestamps that name a real instant", () => {
    expect(isCanonicalIso("2026-09-24T09:00:00+04:00")).toBe(true);
    expect(isCanonicalIso("2026-02-30T00:00:00+04:00")).toBe(false);
    expect(isCanonicalIso("2026-09-24T05:00:00Z")).toBe(false);
    expect(isCanonicalIso("2026-09-24")).toBe(false);
    expect(isCanonicalIso(null)).toBe(false);
  });
});
