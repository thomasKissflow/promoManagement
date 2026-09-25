import { describe, expect, it } from "vitest";
import { formatAed, formatDate, formatDateAr, formatDateTime, formatDays, formatPct, relativeTime } from "./format";

describe("formatAed", () => {
  it("groups thousands", () => expect(formatAed(468200)).toBe("AED 468,200"));
  it("compacts thousands with one decimal under 100K", () => expect(formatAed(58800, { compact: true })).toBe("AED 58.8K"));
  it("compacts without a decimal at or above 100K", () => expect(formatAed(186200, { compact: true })).toBe("AED 186K"));
  it("compacts millions", () => expect(formatAed(2400000, { compact: true })).toBe("AED 2.4M"));
  it("rolls 999,999 up to 1M instead of 1000K", () => expect(formatAed(999999, { compact: true })).toBe("AED 1M"));
  it("drops a trailing .0", () => expect(formatAed(12000, { compact: true })).toBe("AED 12K"));
  it("signs when asked", () => {
    expect(formatAed(58800, { compact: true, sign: true })).toBe("+AED 58.8K");
    expect(formatAed(-36000)).toBe("−AED 36,000");
  });
});

describe("formatDays", () => {
  it("pluralises whole days", () => expect([formatDays(0), formatDays(1), formatDays(2), formatDays(-1)]).toEqual(["0 days", "1 day", "2 days", "-1 day"]));
});

describe("formatPct", () => {
  it("rounds to whole percent by default", () => expect(formatPct(0.9708)).toBe("97%"));
  it("supports decimals", () => expect(formatPct(0.9708, 1)).toBe("97.1%"));
});

describe("dates (Asia/Dubai)", () => {
  it("formats a date", () => expect(formatDate("2026-09-24T05:00:00Z")).toBe("24 Sep 2026"));
  it("shifts to Dubai time across midnight UTC", () => expect(formatDate("2026-09-23T21:30:00Z")).toBe("24 Sep 2026"));
  it("formats date and time", () => expect(formatDateTime("2026-09-24T10:05:00Z")).toBe("24 Sep 2026, 14:05"));
  it("shows a calendar day (a Kissflow Date field) without a made-up midnight", () => {
    expect(formatDateTime("2026-08-19T00:00:00+04:00")).toBe("19 Aug 2026");
    expect(formatDateTime("2026-08-19T00:01:00+04:00")).toBe("19 Aug 2026, 00:01");
  });
  it("formats the Arabic side of a bilingual document in Dubai time", () => expect(formatDateAr("2027-02-07T21:30:00Z")).toBe("8 فبراير 2027"));
});

describe("relativeTime", () => {
  const now = Date.parse("2026-09-24T10:00:00Z");
  it("says just now under a minute", () => expect(relativeTime("2026-09-24T09:59:30Z", now)).toBe("just now"));
  it("uses minutes", () => expect(relativeTime("2026-09-24T09:58:00Z", now)).toBe("2 min ago"));
  it("uses hours", () => expect(relativeTime("2026-09-24T07:00:00Z", now)).toBe("3 h ago"));
  it("uses a singular day", () => expect(relativeTime("2026-09-23T09:00:00Z", now)).toBe("1 day ago"));
  it("uses plural days", () => expect(relativeTime("2026-09-21T10:00:00Z", now)).toBe("3 days ago"));
  it("falls back to a date after 30 days", () => expect(relativeTime("2026-07-01T10:00:00Z", now)).toBe("1 Jul 2026"));
  it("handles the future", () => expect(relativeTime("2026-09-24T12:00:00Z", now)).toBe("in 2 h"));
});

describe("formatAed with fils", () => {
  it("shows fils only when asked and only when the amount has them", () => {
    expect([formatAed(2357.14, { fils: true }), formatAed(2357.14), formatAed(22_800, { fils: true }), formatAed(0.4, { fils: true }), formatAed(-12.5, { fils: true })]).toEqual([
      "AED 2,357.14",
      "AED 2,357",
      "AED 22,800",
      "AED 0.40",
      "−AED 12.50"
    ]);
  });
});
