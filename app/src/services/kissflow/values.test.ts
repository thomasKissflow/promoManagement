import { describe, expect, it } from "vitest";
import { aed, bool, codes, date, dateTime, invert, json, leadId, num, pct, refId, text } from "./values";
import { V } from "./vocab";

describe("Kissflow value decoders", () => {
  it("reads DateTimes stored UTC without milliseconds as canonical Dubai time", () => {
    expect(dateTime("2026-05-10T12:00:00Z")).toBe("2026-05-10T16:00:00+04:00");
    expect(dateTime("2026-08-10T07:20:40Z")).toBe("2026-08-10T11:20:40+04:00");
  });
  it("tolerates milliseconds and offsets on a DateTime, dropping sub-seconds", () => {
    expect(dateTime("2026-05-10T12:00:00.123Z")).toBe("2026-05-10T16:00:00+04:00");
    expect(dateTime("2026-05-10T16:00:00+04:00")).toBe("2026-05-10T16:00:00+04:00");
    expect(dateTime("2026-09-23T20:30:00Z")).toBe("2026-09-24T00:30:00+04:00");
  });
  it("reads a Date as the start of that Dubai day", () => {
    expect(date("2026-07-01")).toBe("2026-07-01T00:00:00+04:00");
    // a full timestamp in a Date column is read as its Dubai calendar day
    expect(date("2026-06-30T21:30:00Z")).toBe("2026-07-01T00:00:00+04:00");
  });
  it("reads blank and emptied values as null", () => {
    for (const blank of [undefined, null, "", "   "]) {
      expect(text(blank)).toBeNull();
      expect(date(blank)).toBeNull();
      expect(dateTime(blank)).toBeNull();
      expect(num(blank)).toBeNull();
      expect(json(blank)).toBeNull();
    }
    expect(dateTime("not a date")).toBeNull();
  });
  it("reads references as the target item id, from an object or a one-element list", () => {
    expect(refId({ _id: "PkEFtjlU5AGb", Name: "PG Principal from Thomas", Principal_Name: "Orchardline Snacks" })).toBe("PkEFtjlU5AGb");
    expect(refId([{ _id: "PkX" }])).toBe("PkX");
    expect(refId({})).toBeNull();
    expect(refId("PkEFtjlU5AGb")).toBeNull(); // a bare string is not a reference (master §3.5)
  });
  it("reads numbers, money in fils, percentage points and booleans", () => {
    expect(num(6)).toBe(6);
    expect(num("804973 AED")).toBe(804973);
    expect(aed(46.799999)).toBe(46.8);
    expect(pct(6)).toBe(0.06);
    expect(pct(66.67)).toBe(0.6667);
    expect(bool(true)).toBe(true);
    expect(bool(false)).toBe(false);
    expect(bool(undefined)).toBeNull();
  });
  it("parses JSON fields and soft-key lists", () => {
    expect(json<Array<{ label: string; done: boolean }>>('[{"label":"Display built","done":true}]')).toEqual([{ label: "Display built", done: true }]);
    expect(json("{broken")).toBeNull();
    expect(codes("st-df-jumeirah, st-df-karama,st-df-ajman")).toEqual(["st-df-jumeirah", "st-df-karama", "st-df-ajman"]);
    expect(codes(undefined)).toEqual([]);
  });
  it("takes the seed id that leads a title", () => {
    expect(leadId("PRM-2026-0142-L1 · Price-off · Halden Chill Orange 1.5L")).toBe("PRM-2026-0142-L1");
    expect(leadId("ACT-0004 · Created Summer Chill")).toBe("ACT-0004");
    expect(leadId("")).toBeNull();
  });
  it("inverts the seeding vocabularies, the first seed value winning a shared item", () => {
    expect(invert(V.channel)("Wholesale")).toBe("cash_and_carry");
    expect(invert(V.accountTier)("Tier 1 Key Account")).toBe("strategic");
    expect(invert(V.aiFeature)("Agent Narrative")).toBe("next_cycle_rationale");
    expect(invert(V.channel)("Kiosk")).toBeNull();
  });
});
