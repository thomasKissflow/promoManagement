// 52 weeks of weekly sell-out per SKU × retail partner, and simulated ERP sell-in invoices.
// Deterministic (mulberry32). Every fully accepted price-off claim line hits an exact sell-out total for its SKU × partner
// and period, so the claim lines match; the Summer Chill SKUs at Palmgate are pinned first and never rescaled.
import type { ErpInvoice, Promotion, PromotionLine, SellOutWeek, Sku } from "@/domain/types";
import { hashString, mulberry32 } from "@/lib/rng";
import { addDays } from "@/lib/time";
import { SEED, at } from "./constants";
import { brands, categories, skus } from "./masters";
import { retailPartners } from "./partners";
import { promotionLines, promotions } from "./promotions";

/** Mondays: 2025-09-22 … 2026-09-14 (the last complete week before DEMO_DESIGN_NOW). */
export const FIRST_WEEK = at("2025-09-22");
export const WEEK_STARTS: string[] = Array.from({ length: 52 }, (_, i) => addDays(FIRST_WEEK, i * 7));

const PARTNER_FACTOR: Record<string, number> = { "rp-palmgate": 1, "rp-dunefresh": 0.55, "rp-souqline": 0.8 };
const BASE_BY_CATEGORY: Record<string, number> = { "cat-juices": 1_000, "cat-water": 1_400, "cat-crisps": 1_600, "cat-bars": 700, "cat-hair": 320, "cat-body": 380 };
const SKU_TWEAK: Record<string, number> = { "sku-hc-lm15": 1.05, "sku-hc-ap15": 0.9, "sku-hc-or1": 0.8, "sku-hc-mg1": 0.7 };

/**
 * Exact totals (cases) behind every price-off claim line the seed accepts in full, per retail partner: Summer Chill at
 * Palmgate (DN-PG-2291 and the earlier DN-PG-2244) first, then the lines of the earlier promotions (0131, 0133, 0135,
 * 0137, 0144, 0147). A week counts toward a period when its weekStart falls inside it (inclusive days).
 */
export const STORY_SELL_OUT: Array<{ skuId: string; partnerId: string; from: string; to: string; units: number }> = [
  { skuId: "sku-hc-or15", partnerId: "rp-palmgate", from: at("2026-07-01"), to: at("2026-08-31"), units: 14_200 },
  { skuId: "sku-hc-lm15", partnerId: "rp-palmgate", from: at("2026-07-01"), to: at("2026-07-14"), units: 3_800 },
  { skuId: "sku-hc-lm15", partnerId: "rp-palmgate", from: at("2026-07-15"), to: at("2026-08-31"), units: 13_000 },
  { skuId: "sku-hc-ap15", partnerId: "rp-palmgate", from: at("2026-07-01"), to: at("2026-08-31"), units: 12_500 },
  { skuId: "sku-oc-ss150", partnerId: "rp-palmgate", from: at("2026-07-01"), to: at("2026-07-31"), units: 19_500 },
  { skuId: "sku-oc-cl150", partnerId: "rp-palmgate", from: at("2026-07-01"), to: at("2026-07-31"), units: 20_400 },
  { skuId: "sku-ob-oh", partnerId: "rp-palmgate", from: at("2026-07-10"), to: at("2026-08-10"), units: 4_150 },
  { skuId: "sku-ob-da", partnerId: "rp-palmgate", from: at("2026-07-10"), to: at("2026-08-10"), units: 4_600 },
  { skuId: "sku-hs-500", partnerId: "rp-dunefresh", from: at("2026-07-01"), to: at("2026-07-31"), units: 4_672 },
  { skuId: "sku-hs-15", partnerId: "rp-dunefresh", from: at("2026-07-01"), to: at("2026-07-31"), units: 5_820 },
  { skuId: "sku-vp-oud", partnerId: "rp-dunefresh", from: at("2026-07-01"), to: at("2026-08-15"), units: 1_960 },
  { skuId: "sku-ob-oh", partnerId: "rp-dunefresh", from: at("2026-08-10"), to: at("2026-09-10"), units: 2_550 },
  { skuId: "sku-hc-or15", partnerId: "rp-dunefresh", from: at("2026-08-17"), to: at("2026-09-13"), units: 4_025 },
  { skuId: "sku-hc-ap15", partnerId: "rp-dunefresh", from: at("2026-08-17"), to: at("2026-09-13"), units: 3_400 }
];
/**
 * One uniform factor on the generated base volume of each SKU × partner series pinned above after Summer Chill, applied
 * before pinning, so the pinned window's weekly mean is about 1.25–1.45× the mean of the 8 weeks before it (a plausible
 * uplift; the test holds 1.2–1.5). Seasonal factors are ratios, so each series keeps its shape. Summer Chill is not scaled.
 * Dunefresh (9 supermarkets) stays at or below Palmgate (14 hypermarkets) per store for every SKU over the 52 weeks, so
 * its claimed cases are set at a supermarket level (deeper per-case rates on the same claimed amounts).
 */
export const STORY_BASE_SCALE: Record<string, number> = {
  "sku-oc-ss150|rp-palmgate": 2.26,
  "sku-oc-cl150|rp-palmgate": 2.31,
  "sku-ob-oh|rp-palmgate": 0.93,
  "sku-ob-da|rp-palmgate": 1.01,
  "sku-hs-500|rp-dunefresh": 1.04,
  "sku-hs-15|rp-dunefresh": 1.1,
  "sku-vp-oud|rp-dunefresh": 1.06,
  "sku-ob-oh|rp-dunefresh": 1.02,
  "sku-hc-or15|rp-dunefresh": 1.12,
  "sku-hc-ap15|rp-dunefresh": 1.12
};
const STORY_SKUS = new Set(["sku-hc-or15", "sku-hc-lm15", "sku-hc-ap15"]);
const SUMMER_CHILL = { from: at("2026-07-01"), to: at("2026-08-31") };
const DIP_WEEKS = new Set([at("2026-09-07"), at("2026-09-14")]);

const inRange = (iso: string, from: string, to: string) => iso >= from && iso <= to;

function parentOf(sku: Sku): string {
  return categories.find((c) => c.id === sku.categoryId)?.parentId ?? "";
}

function seasonFactor(sku: Sku, week: string): number {
  const parent = parentOf(sku);
  const month = Number(week.slice(5, 7));
  let f = 1;
  if (parent === "cat-beverages" && month >= 6 && month <= 8) f *= 1.2;
  if (inRange(week, at("2026-02-16"), at("2026-03-16"))) f *= parent === "cat-snacks" ? 1.1 : 1.25;
  if (parent === "cat-snacks" && (inRange(week, at("2025-08-18"), at("2025-09-14")) || inRange(week, at("2026-08-17"), at("2026-09-13")))) f *= 1.12;
  if (inRange(week, at("2025-12-15"), at("2026-01-29"))) f *= 1.1;
  return f;
}

/** Other promotions that actually ran lift their promoted SKUs (price-off +20%, other mechanics +10%, display adds +10%). */
function promoLift(skuId: string, partnerId: string, week: string, ran: Promotion[], lines: PromotionLine[]): number {
  let lift = 1;
  for (const p of ran) {
    if (p.partnerId !== partnerId || !inRange(week, p.start, p.end)) continue;
    const own = lines.filter((l) => l.promotionId === p.id);
    const skuLine = own.find((l) => l.skuId === skuId);
    if (skuLine === undefined) continue;
    lift *= skuLine.mechanicId === "mech-price-off" ? 1.2 : 1.1;
    if (own.some((l) => l.mechanicId === "mech-display")) lift *= 1.1;
  }
  return lift;
}

/** Splits `total` over `n` weeks with gentle random weights; integers that sum exactly to total. */
function spread(total: number, n: number, rnd: () => number): number[] {
  const w = Array.from({ length: n }, () => 0.9 + rnd() * 0.2);
  const sw = w.reduce((a, b) => a + b, 0);
  const out = w.map((x) => Math.floor((total * x) / sw));
  out[n - 1] += total - out.reduce((a, b) => a + b, 0);
  return out;
}

export function buildSellOut(): SellOutWeek[] {
  const ran = promotions.filter((p) => p.id !== "PRM-2026-0142" && ["execute", "claim", "settle", "review", "closed"].includes(p.stage));
  const rows: SellOutWeek[] = [];
  for (const sku of skus) {
    for (const partner of retailPartners) {
      const rnd = mulberry32(SEED ^ hashString(`${sku.id}|${partner.id}`));
      const base = (BASE_BY_CATEGORY[sku.categoryId] ?? 500) * (SKU_TWEAK[sku.id] ?? 1) * (PARTNER_FACTOR[partner.id] ?? 1) * (STORY_BASE_SCALE[`${sku.id}|${partner.id}`] ?? 1);
      const units = WEEK_STARTS.map((week) => {
        let u = base * seasonFactor(sku, week) * promoLift(sku.id, partner.id, week, ran, promotionLines) * (0.92 + rnd() * 0.16);
        if (partner.id === "rp-palmgate" && inRange(week, SUMMER_CHILL.from, SUMMER_CHILL.to) && sku.brandId === "br-halden-chill" && !STORY_SKUS.has(sku.id)) u *= 0.88; // 1L range cannibalised
        if (partner.id === "rp-palmgate" && STORY_SKUS.has(sku.id) && DIP_WEEKS.has(week)) u *= 0.85; // post-promo dip
        return Math.round(u);
      });
      for (const story of STORY_SELL_OUT.filter((s) => s.skuId === sku.id && s.partnerId === partner.id)) {
        const idx = WEEK_STARTS.map((w, i) => (inRange(w, story.from, story.to) ? i : -1)).filter((i) => i >= 0);
        spread(story.units, idx.length, rnd).forEach((u, k) => (units[idx[k]] = u));
      }
      WEEK_STARTS.forEach((weekStart, i) => rows.push({ id: `SO-${sku.id.slice(4)}-${partner.id.slice(3)}-${weekStart.slice(0, 10)}`, skuId: sku.id, partnerId: partner.id, weekStart, units: units[i] }));
    }
  }
  return rows;
}

/** One sell-in invoice per partner × principal × month, dated the 1st: 3% above that month's sell-out, rounded up to 10 cases. */
export function buildErpInvoices(sellOut: SellOutWeek[]): ErpInvoice[] {
  const months = [...new Set(WEEK_STARTS.map((w) => w.slice(0, 7)))];
  const sold = new Map<string, number>();
  for (const r of sellOut) {
    const key = `${r.skuId}|${r.partnerId}|${r.weekStart.slice(0, 7)}`;
    sold.set(key, (sold.get(key) ?? 0) + r.units);
  }
  const out: ErpInvoice[] = [];
  for (const partner of retailPartners)
    for (const principalId of ["pr-halden", "pr-orchardline", "pr-verdalia"]) {
      const own = skus.filter((s) => brands.find((b) => b.id === s.brandId)?.principalId === principalId);
      for (const month of months) {
        const lines = own.map((s) => ({ skuId: s.id, qty: Math.ceil(((sold.get(`${s.id}|${partner.id}|${month}`) ?? 0) * 1.03) / 10) * 10, unitPrice: s.listPrice }));
        out.push({ id: `INV-${month.replace("-", "")}-${partner.id.slice(3, 6).toUpperCase()}-${principalId.slice(3, 6).toUpperCase()}`, partnerId: partner.id, principalId, invoiceDate: at(`${month}-01`, "08:00"), salesMonth: month, lines });
      }
    }
  return out;
}

export const sellOut: SellOutWeek[] = buildSellOut();
export const erpInvoices: ErpInvoice[] = buildErpInvoices(sellOut);
