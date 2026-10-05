import { describe, expect, it } from "vitest";
import type { Promotion, World } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { calendarRange, calendarView, overlapWarnings, promotionCategoryId, trackSpan, windowLabel, windowOverlap } from "./calendar.logic";

const NOW = DEMO_DESIGN_NOW;
const day = (d: string) => `${d}T00:00:00+04:00`;

describe("calendar range and track", () => {
  it("opens two months before today's month and shows nine months, with the year on the first month and on January", () => {
    const r = calendarRange(NOW);
    expect([r.start, r.endExclusive, r.days, r.label]).toEqual([day("2026-07-01"), day("2027-04-01"), 274, "Jul 2026 to Mar 2027"]);
    expect(r.months.map((m) => m.label)).toEqual(["Jul 2026", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan 2027", "Feb", "Mar"]);
    expect(r.months.reduce((a, m) => a + m.width, 0)).toBeCloseTo(1, 9);
    expect(calendarRange(NOW, 3).label).toBe("Oct 2026 to Jun 2027");
    expect(calendarRange(NOW, -3).label).toBe("Apr 2026 to Dec 2026");
  });
  it("places a window on the track with its last day included, and clips or hides what falls outside", () => {
    const r = calendarRange(NOW);
    expect(trackSpan(r, day("2026-07-01"), day("2026-07-31"))).toEqual({ start: 0, width: 31 / 274, clippedStart: false, clippedEnd: false });
    expect(trackSpan(r, day("2026-06-01"), day("2026-07-10"))).toMatchObject({ start: 0, width: 10 / 274, clippedStart: true });
    expect(trackSpan(r, day("2027-03-20"), day("2027-04-30"))).toMatchObject({ clippedEnd: true, width: 12 / 274 });
    expect(trackSpan(r, day("2027-04-01"), day("2027-04-30"))).toBeNull();
    expect(trackSpan(r, day("2026-06-01"), day("2026-06-30"))).toBeNull();
  });
  it("counts an overlap in inclusive days: windows that share their last and first day overlap by one", () => {
    expect(windowOverlap({ start: day("2026-07-01"), end: day("2026-07-31") }, { start: day("2026-07-10"), end: day("2026-08-10") })).toEqual({ start: day("2026-07-10"), end: day("2026-07-31"), days: 22 });
    expect(windowOverlap({ start: day("2026-07-01"), end: day("2026-08-10") }, { start: day("2026-08-10"), end: day("2026-09-10") })?.days).toBe(1);
    expect(windowOverlap({ start: day("2026-07-01"), end: day("2026-07-31") }, { start: day("2026-08-01"), end: day("2026-08-31") })).toBeNull();
  });
  it("writes a window in short form, with the year once when both ends share it", () => {
    expect([windowLabel(day("2027-02-08"), day("2027-03-09")), windowLabel(day("2026-12-10"), day("2027-01-01"))]).toEqual(["8 Feb to 9 Mar 2027", "10 Dec 2026 to 1 Jan 2027"]);
  });
});

describe("overlap warnings (rules)", () => {
  const w = buildSeedWorld();
  const warnings = overlapWarnings(w, NOW);

  it("uses the retailer's category: the parent of the brand's category", () => {
    const find = (id: string) => w.promotions.find((p) => p.id === id) as Promotion;
    expect([promotionCategoryId(w, find("PRM-2026-0142")), promotionCategoryId(w, find("PRM-2026-0133")), promotionCategoryId(w, find("PRM-2026-0137"))]).toEqual(["cat-beverages", "cat-snacks", "cat-snacks"]);
  });
  it("flags cannibalisation for the same retailer and category with overlapping windows: the crisps and the bars at Palmgate in July", () => {
    const cannibal = warnings.filter((x) => x.kind === "cannibalisation");
    expect(cannibal.map((x) => [x.promotionIds, x.categoryName, x.partnerNames, x.days, x.timing])).toEqual([[["PRM-2026-0133", "PRM-2026-0137"], "Snacks", ["Palmgate Hypermarkets"], 22, "ended"]]);
    expect(cannibal[0].text).toBe("Both promote snacks at Palmgate Hypermarkets for 22 days: shoppers buy one instead of both.");
  });
  it("flags Ramadan Hydration against the cash-and-carry Ramadan bulk deal: 4 shared SKUs at two retailers for 30 days", () => {
    const x = warnings.find((y) => y.id === "channel:PRM-2026-0166:PRM-2027-0007");
    expect(x).toMatchObject({ kind: "channel", days: 30, timing: "upcoming", overlapStart: day("2027-02-08"), overlapEnd: day("2027-03-09"), partnerNames: ["Souqline Cash & Carry", "Palmgate Hypermarkets"] });
    expect(x?.sharedSkuNames).toEqual(["Halden Chill Apple 1.5L", "Halden Chill Lemon Mint 1.5L", "Halden Chill Mango 1L", "Halden Chill Orange 1.5L"]);
    expect(x?.text).toBe("Halden Chill Apple 1.5L and 3 more SKUs are on promotion at Souqline Cash & Carry and Palmgate Hypermarkets at the same time for 30 days: each retailer sees the other's price, and discounted stock can move between them.");
  });
  it("puts upcoming warnings first, soonest first, then ended ones, most recent first", () => {
    expect(warnings.map((x) => x.timing)).toEqual(["upcoming", "upcoming", "upcoming", "upcoming", "ended", "ended", "ended", "ended", "ended"]);
    expect(warnings[0].promotionIds).toEqual(["PRM-2026-0150", "PRM-2026-0153"]);
    const ended = warnings.filter((x) => x.timing === "ended").map((x) => x.overlapStart);
    expect(ended).toEqual([...ended].sort().reverse());
  });
  it("never flags a rejected plan, a different category at the same retailer, or two retailers with no SKU in common", () => {
    expect(warnings.some((x) => x.promotionIds.includes("PRM-2026-0168"))).toBe(false);
    // Summer Chill (juices) and the hair care promotion overlap at Palmgate in late August, in different categories.
    expect(warnings.some((x) => x.promotionIds.includes("PRM-2026-0142") && x.promotionIds.includes("PRM-2026-0149"))).toBe(false);
    // Winter Hair Rituals (Dunefresh) meets nothing: no other hair care promotion overlaps it.
    expect(warnings.some((x) => x.promotionIds.includes("PRM-2026-0157"))).toBe(false);
  });
  it("moves with the data: a new overlapping crisps plan at Palmgate raises a live cannibalisation warning", () => {
    const next: World = structuredClone(w);
    const template = next.promotions.find((p) => p.id === "PRM-2026-0153") as Promotion;
    const copy = structuredClone(template);
    if (copy.tradeActivity === undefined) throw new Error("not an activity");
    copy.tradeActivity.stageCode = "ACT.REQ";
    next.promotions.push({ ...copy, id: "PRM-2026-0999", name: "Autumn Crisps Flyer", start: day("2026-10-20"), end: day("2026-11-10"), stage: "proposal", status: "draft" });
    const found = overlapWarnings(next, NOW).find((x) => x.id === "cannibalisation:PRM-2026-0153:PRM-2026-0999");
    expect(found).toMatchObject({ days: 12, timing: "upcoming", categoryName: "Snacks" });
    const added = next.promotions[next.promotions.length - 1].tradeActivity;
    if (added !== undefined) added.stageCode = "ACT.CANCELLED";
    expect(overlapWarnings(next, NOW).some((x) => x.promotionIds.includes("PRM-2026-0999"))).toBe(false);
  });
});

describe("calendarView", () => {
  const w = buildSeedWorld();
  it("lays out every calendar promotion in view by retailer, drafts included and the rejected plan left off", () => {
    const v = calendarView(w, NOW);
    expect(v.lanes.map((l) => [l.name, l.rows.length])).toEqual([["Palmgate Hypermarkets", 9], ["Dunefresh Supermarkets", 7], ["Souqline Cash & Carry", 5]]);
    expect([v.inView, v.outOfView, v.counts.total]).toEqual([21, 2, 23]);
    const ids = v.lanes.flatMap((l) => l.rows.map((r) => r.id));
    expect(ids).toContain("PRM-2027-0007");
    expect(ids).not.toContain("PRM-2026-0168");
    const rh = v.lanes[0].rows.find((r) => r.id === "PRM-2027-0007");
    expect(rh).toMatchObject({ phase: "planning", statusLabel: "Draft", subtitle: "Halden Chill", warnings: 1 });
  });
  it("groups by brand owner on request, and shades the seasonal windows in view", () => {
    const v = calendarView(w, NOW, { group: "principal" });
    expect(v.lanes.map((l) => l.name)).toEqual(["Halden Beverages", "Orchardline Snacks", "Verdalia Personal Care"]);
    expect(v.lanes[0].rows.find((r) => r.id === "PRM-2026-0142")?.subtitle).toBe("Palmgate Hypermarkets");
    expect(v.bands.map((b) => b.window.name)).toContain("Ramadan 2027 (approx.)");
  });
  it("marks today and counts what is in market and the warnings still open", () => {
    const v = calendarView(w, NOW);
    expect(v.today).toBeGreaterThan(v.range.months[2].start);
    expect(v.today).toBeLessThan(v.range.months[3].start);
    expect(v.counts).toMatchObject({ retailers: 3, principals: 3, inMarket: 3, openWarnings: 4 });
    expect(calendarView(w, NOW, { shift: 9 }).today).toBeNull();
  });
});
