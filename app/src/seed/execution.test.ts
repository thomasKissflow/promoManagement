import { describe, expect, it } from "vitest";
import { claimLines, claims } from "./claims";
import { DEMO_DESIGN_NOW } from "./constants";
import { evidence, storeReadiness, storeVisits, tradeTerms } from "./execution";
import { policies } from "./masters";
import { stores } from "./partners";
import { promotions } from "./promotions";
import { buildSellOut, erpInvoices, sellOut, STORY_BASE_SCALE, STORY_SELL_OUT, WEEK_STARTS } from "./sellout";

const fullyVerified = (promotionId: string) => evidence.filter((e) => e.promotionId === promotionId && e.verdicts.every((v) => v.state === "pass"));
const storeName = (id: string) => stores.find((s) => s.id === id)?.name;
const units = (skuId: string, partnerId: string, from: string, to: string) =>
  sellOut.filter((r) => r.skuId === skuId && r.partnerId === partnerId && r.weekStart >= from && r.weekStart <= to).reduce((a, r) => a + r.units, 0);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Palmgate weekly units of the three Summer Chill SKUs over all 52 weeks, as built before Task 8b: they must never move. */
const SUMMER_CHILL_SERIES: Record<string, string> = {
  "sku-hc-or15": "1078,993,922,920,942,1010,920,933,1018,931,1006,1071,1091,1147,1040,1016,1026,1085,1046,923,1031,1237,1160,1301,1178,1341,1055,945,1054,987,1079,1075,926,948,964,1038,1129,1213,1125,1156,1279,1560,1531,1624,1545,1486,1699,1734,1541,1480,819,881",
  "sku-hc-lm15": "1133,1067,1095,967,1064,997,1106,1027,987,992,1009,1065,1072,1244,1208,1181,1205,1076,1155,1088,1100,1416,1337,1249,1368,1242,1018,1079,1000,1070,977,1084,1021,1124,1105,1128,1171,1217,1185,1335,1204,1845,1955,1945,1882,1749,1830,1715,2018,1861,942,929",
  "sku-hc-ap15": "921,944,971,862,865,941,843,846,939,963,945,841,1049,1030,1028,1057,922,921,990,926,949,1151,1163,1105,1194,1201,844,949,831,837,885,890,866,851,960,932,1003,1140,1037,1124,995,1304,1398,1312,1404,1548,1523,1269,1288,1454,740,744"
};

function metres(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a));
}

describe("seed execution", () => {
  it("proves Summer Chill display in 11 of 14 stores; Silicon Oasis, Motor City and Al Qusais have no photo and a missed visit", () => {
    const verified = fullyVerified("PRM-2026-0142");
    expect(verified).toHaveLength(11);
    expect(verified.map((e) => storeName(e.storeId))).toContain("Palmgate Al Barsha");
    const blocked = storeVisits.filter((v) => v.promotionId === "PRM-2026-0142" && v.status === "missed").map((v) => storeName(v.storeId));
    expect(blocked.sort()).toEqual(["Palmgate Al Qusais", "Palmgate Motor City", "Palmgate Silicon Oasis"]);
    expect(evidence.filter((e) => e.promotionId === "PRM-2026-0142")).toHaveLength(11);
  });
  it("shows Back to School Hair Care in market: 12 verified, 1 price issue, Mirdif not yet visited", () => {
    expect(fullyVerified("PRM-2026-0149")).toHaveLength(12);
    const issue = evidence.filter((e) => e.promotionId === "PRM-2026-0149" && e.verdicts.some((v) => v.state === "warn"));
    expect(issue.map((e) => storeName(e.storeId))).toEqual(["Palmgate Deira"]);
    const mirdif = storeVisits.find((v) => v.promotionId === "PRM-2026-0149" && v.storeId === "st-pg-mirdif");
    expect(mirdif?.status).toBe("scheduled");
    expect(evidence.some((e) => e.promotionId === "PRM-2026-0149" && e.storeId === "st-pg-mirdif")).toBe(false);
  });
  it("gives Joel three visits today", () => {
    const today = DEMO_DESIGN_NOW.slice(0, 10);
    expect(storeVisits.filter((v) => v.merchandiserId === "ps-joel" && v.scheduledFor.startsWith(today) && v.status === "scheduled")).toHaveLength(3);
  });
  it("keeps every geofence verdict consistent with the photo location", () => {
    const radius = policies[0].geofenceRadiusM;
    for (const e of evidence) {
      const s = stores.find((x) => x.id === e.storeId);
      if (s === undefined) throw new Error(e.storeId);
      expect(e.geofence === "inside").toBe(metres(e.lat, e.lng, s.lat, s.lng) <= radius);
    }
  });
  it("has terms for every approved promotion and readiness windows open for Autumn Crisps Display", () => {
    const decided = promotions.filter((p) => p.status === "approved" || p.status === "closed");
    expect(tradeTerms).toHaveLength(decided.length);
    expect(tradeTerms.find((t) => t.promotionId === "PRM-2026-0152")?.status).toBe("sent");
    const rd = storeReadiness.filter((r) => r.promotionId === "PRM-2026-0153");
    expect(rd).toHaveLength(14);
    expect(rd.filter((r) => r.confirmedQty === null)).toHaveLength(5);
    expect(rd.filter((r) => r.erpStockQty < r.plannedQty)).toHaveLength(2);
    for (const r of rd) expect(Date.parse(r.confirmBy)).toBeGreaterThan(Date.parse(DEMO_DESIGN_NOW));
  });
});

describe("seed sell-out and ERP", () => {
  it("has 52 Monday weeks for 24 SKUs × 3 partners, identical on every build", () => {
    expect(WEEK_STARTS[0]).toBe("2025-09-22T00:00:00+04:00");
    expect(WEEK_STARTS[51]).toBe("2026-09-14T00:00:00+04:00");
    for (const w of WEEK_STARTS) expect(new Date(Date.parse(w)).getUTCDay()).toBe(0); // Monday 00:00 Dubai is Sunday 20:00 UTC
    expect(sellOut).toHaveLength(3_744);
    expect(buildSellOut()).toEqual(sellOut);
  });
  it("hits the Summer Chill sell-through behind the claims exactly", () => {
    const pg = "rp-palmgate";
    expect(units("sku-hc-or15", pg, "2026-07-01T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(14_200);
    expect(units("sku-hc-lm15", pg, "2026-07-01T00:00:00+04:00", "2026-07-14T00:00:00+04:00")).toBe(3_800);
    expect(units("sku-hc-lm15", pg, "2026-07-15T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(13_000);
    expect(units("sku-hc-ap15", pg, "2026-07-01T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBe(12_500);
  });
  it("shows cannibalisation of the 1L range and a post-promo dip at Palmgate", () => {
    const avg = (skuId: string, from: string, to: string) => {
      const rows = sellOut.filter((r) => r.skuId === skuId && r.partnerId === "rp-palmgate" && r.weekStart >= from && r.weekStart <= to);
      return rows.reduce((a, r) => a + r.units, 0) / rows.length;
    };
    expect(avg("sku-hc-or1", "2026-07-01T00:00:00+04:00", "2026-08-31T00:00:00+04:00")).toBeLessThan(avg("sku-hc-or1", "2026-06-01T00:00:00+04:00", "2026-06-29T00:00:00+04:00"));
    expect(avg("sku-hc-or15", "2026-09-07T00:00:00+04:00", "2026-09-14T00:00:00+04:00")).toBeLessThan(avg("sku-hc-or15", "2026-05-04T00:00:00+04:00", "2026-06-29T00:00:00+04:00"));
  });
  it("invoices enough sell-in for the Summer Chill claims", () => {
    const sellIn = (skuId: string) => erpInvoices.filter((i) => i.partnerId === "rp-palmgate" && (i.invoiceDate.startsWith("2026-07") || i.invoiceDate.startsWith("2026-08"))).flatMap((i) => i.lines).filter((l) => l.skuId === skuId).reduce((a, l) => a + l.qty, 0);
    expect(sellIn("sku-hc-or15")).toBeGreaterThanOrEqual(14_200);
    expect(sellIn("sku-hc-lm15")).toBeGreaterThanOrEqual(16_800);
    expect(sellIn("sku-hc-ap15")).toBeGreaterThanOrEqual(12_500);
    expect(erpInvoices).toHaveLength(117);
  });
});

describe("seed sell-out behind the accepted claims (Task 8b, D18)", () => {
  it("sells at least the claimed cases for every fully accepted price-off claim line, per SKU × partner over the line's period", () => {
    const accepted = claimLines.filter((l) => l.mechanicId === "mech-price-off" && l.acceptedAmount === l.claimedAmount);
    expect(accepted).toHaveLength(14);
    for (const l of accepted) {
      const partnerId = claims.find((c) => c.id === l.claimId)?.partnerId ?? "";
      expect(units(l.skuId ?? "", partnerId, l.periodStart, l.periodEnd), l.id).toBeGreaterThanOrEqual(l.claimedQty);
    }
  });
  it("keeps every newly pinned SKU × partner series at 1.20–1.50× in its window over the 8 weeks before it", () => {
    const pinned = STORY_SELL_OUT.filter((s) => `${s.skuId}|${s.partnerId}` in STORY_BASE_SCALE);
    expect(pinned).toHaveLength(10);
    expect(new Set(pinned.map((s) => `${s.skuId}|${s.partnerId}`))).toEqual(new Set(Object.keys(STORY_BASE_SCALE)));
    for (const s of pinned) {
      const series = sellOut.filter((r) => r.skuId === s.skuId && r.partnerId === s.partnerId);
      const first = series.findIndex((r) => r.weekStart >= s.from);
      const window = series.filter((r) => r.weekStart >= s.from && r.weekStart <= s.to).map((r) => r.units);
      const pre = series.slice(first - 8, first).map((r) => r.units);
      expect(pre, s.skuId).toHaveLength(8);
      const ratio = mean(window) / mean(pre);
      expect(ratio, `${s.skuId} at ${s.partnerId}`).toBeGreaterThanOrEqual(1.2);
      expect(ratio, `${s.skuId} at ${s.partnerId}`).toBeLessThanOrEqual(1.5);
    }
  });
  it("leaves the Summer Chill series at Palmgate exactly as they were (never rescaled)", () => {
    for (const [skuId, series] of Object.entries(SUMMER_CHILL_SERIES)) {
      const rows = sellOut.filter((r) => r.skuId === skuId && r.partnerId === "rp-palmgate");
      expect(rows.map((r) => r.units).join(","), skuId).toBe(series);
      expect(`${skuId}|rp-palmgate` in STORY_BASE_SCALE).toBe(false);
    }
  });
});

describe("seed partner volumes (Task 8b fix round 1)", () => {
  it("never sells more per store at Dunefresh than at Palmgate, for any SKU over the 52 weeks (supermarket below hypermarket)", () => {
    const perStore = (skuId: string, partnerId: string) => units(skuId, partnerId, WEEK_STARTS[0], WEEK_STARTS[51]) / 52 / stores.filter((s) => s.partnerId === partnerId).length;
    const skuIds = [...new Set(sellOut.map((r) => r.skuId))];
    expect(skuIds).toHaveLength(24);
    for (const skuId of skuIds) expect(perStore(skuId, "rp-dunefresh"), skuId).toBeLessThanOrEqual(perStore(skuId, "rp-palmgate"));
  });
});
