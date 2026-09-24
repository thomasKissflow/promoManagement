// Promotion line plans. Every line is plannedQty × unitRate exactly, and each promotion's lines sum to its planned spend.
import type { PromotionLine } from "@/domain/types";
import { stores, storeIdsOf } from "./partners";

type LineSpec =
  | { kind: "sku"; mech: string; sku: string; qty: number; rate: number }
  | { kind: "stores"; mech: string; storeIds: string[]; qty: number; rate: number; noTarget: string[] }
  | { kind: "wide"; mech: string; qty: number; rate: number; note: string };

const sku = (mech: string, skuId: string, qty: number, rate: number): LineSpec => ({ kind: "sku", mech: `mech-${mech}`, sku: skuId, qty, rate });
const perStore = (mech: string, storeIds: string[], qty: number, rate: number, noTarget: string[] = []): LineSpec => ({ kind: "stores", mech: `mech-${mech}`, storeIds, qty, rate, noTarget });
const wide = (mech: string, qty: number, rate: number, note: string): LineSpec => ({ kind: "wide", mech: `mech-${mech}`, qty, rate, note });

const PG = storeIdsOf("rp-palmgate");
const DF = storeIdsOf("rp-dunefresh");
const SQ = storeIdsOf("rp-souqline");
const df = (...slugs: string[]) => slugs.map((s) => `st-df-${s}`);

/** Sell-out target (cases) for a display store line, by store tier. */
const TARGET_BY_TIER = { A: 1_200, B: 900, C: 600 } as const;

export const LINE_SPECS: Record<string, LineSpec[]> = {
  "PRM-2026-0131": [sku("price-off", "sku-hs-500", 4_800, 12.5), sku("price-off", "sku-hs-15", 6_000, 10), perStore("display", df("jumeirah", "karama", "arabian-ranches", "al-warqa", "business-bay", "khalidiyah"), 4, 2_500)],
  "PRM-2026-0133": [sku("price-off", "sku-oc-ss150", 20_000, 3), sku("price-off", "sku-oc-cl150", 20_000, 3), perStore("display", PG, 4, 2_000), wide("flyer", 1, 8_000, "Summer snack flyer, page 3")],
  "PRM-2026-0135": [sku("price-off", "sku-vp-oud", 2_000, 25), sku("price-off", "sku-vp-alo", 2_500, 18), perStore("display", df("jumeirah", "arabian-ranches", "business-bay", "khalidiyah", "al-khan"), 5, 1_000), wide("loyalty", 240_000, 0.125, "Loyalty points on member spend")],
  "PRM-2026-0137": [wide("sampling", 28, 1_100, "In-store sampling sessions"), sku("price-off", "sku-ob-oh", 4_400, 9), sku("price-off", "sku-ob-da", 4_400, 9)],
  "PRM-2026-0142": [sku("price-off", "sku-hc-or15", 12_000, 7), sku("price-off", "sku-hc-lm15", 14_000, 6), sku("price-off", "sku-hc-ap15", 10_500, 8), perStore("display", PG, 8, 1_500)],
  "PRM-2026-0144": [sku("price-off", "sku-ob-oh", 2_700, 12), sku("price-off", "sku-ob-cc", 3_600, 9), sku("price-off", "sku-ob-pp", 3_900, 13), perStore("display", df("jumeirah", "karama", "business-bay", "al-khan", "khalidiyah"), 3, 2_300), wide("flyer", 2, 5_000, "Back-to-school leaflet")],
  "PRM-2026-0145": [sku("qps", "sku-hc-or15", 7_500, 4), sku("qps", "sku-hc-ap15", 7_500, 4), sku("foc", "sku-hc-mg1", 2_250, 40)],
  "PRM-2026-0147": [sku("price-off", "sku-hc-or15", 4_200, 12), sku("price-off", "sku-hc-ap15", 3_600, 12), perStore("display", DF, 4, 2_200), wide("sampling", 31, 1_200, "Lunchbox sampling sessions")],
  "PRM-2026-0149": [sku("price-off", "sku-vb-ash", 2_500, 28), sku("price-off", "sku-vb-aco", 2_500, 28), perStore("display", PG, 5, 2_000)],
  "PRM-2026-0150": [sku("qps", "sku-oc-ss150", 25_000, 2), sku("qps", "sku-oc-cl150", 25_000, 2), sku("qps", "sku-oc-ss45", 10_000, 4)],
  "PRM-2026-0151": [sku("foc", "sku-vp-olv", 500, 104), sku("foc", "sku-vp-hw", 400, 70), perStore("display", SQ, 2, 1_000)],
  "PRM-2026-0152": [sku("price-off", "sku-hs-500", 20_000, 4), sku("price-off", "sku-hs-sp330", 8_000, 5), perStore("display", PG, 2, 5_000)],
  "PRM-2026-0153": [perStore("display", PG, 4, 3_000), sku("price-off", "sku-oc-ss150", 22_000, 3), sku("price-off", "sku-oc-co150", 22_000, 3)],
  "PRM-2026-0156": [sku("price-off", "sku-oc-ss150", 20_000, 3), sku("price-off", "sku-oc-cl150", 20_000, 3), perStore("display", df("jumeirah", "karama", "arabian-ranches", "al-warqa", "business-bay", "al-khan", "khalidiyah"), 2, 5_000)],
  "PRM-2026-0157": [sku("price-off", "sku-vb-ash", 3_000, 28), sku("price-off", "sku-vb-rsh", 3_000, 26), perStore("display", df("jumeirah", "karama", "arabian-ranches", "business-bay", "al-khan", "khalidiyah"), 5, 2_600)],
  "PRM-2026-0158": [sku("price-off", "sku-hc-or15", 16_000, 7), sku("price-off", "sku-hc-lm15", 16_000, 6), perStore("display", DF, 4, 3_000), wide("flyer", 1, 64_000, "New Year flyer, front page")],
  "PRM-2026-0161": [sku("price-off", "sku-hs-500", 40_000, 4), sku("price-off", "sku-hs-15", 40_000, 3), perStore("display", PG, 4, 3_000), wide("flyer", 2, 36_000, "Multipack flyer, two insertions")],
  "PRM-2026-0163": [sku("listing", "sku-ob-pp", 5, 6_000), sku("listing", "sku-ob-cc", 5, 6_000), sku("qps", "sku-ob-oh", 30_000, 2)],
  "PRM-2026-0166": [sku("qps", "sku-hc-or15", 25_000, 4), sku("qps", "sku-hc-lm15", 25_000, 4), sku("qps", "sku-hc-ap15", 25_000, 4), sku("foc", "sku-hc-mg1", 2_600, 40), perStore("display", SQ, 8, 1_400)],
  "PRM-2026-0168": [sku("qps", "sku-vb-ash", 5_000, 10), sku("qps", "sku-vb-oil", 5_000, 16)],
  "PRM-2026-0170": [sku("price-off", "sku-hs-500", 30_000, 4), sku("price-off", "sku-hs-15", 40_000, 3), perStore("display", DF, 6, 2_000), wide("flyer", 1, 12_000, "Summer water flyer")],
  "PRM-2026-0172": [sku("price-off", "sku-ob-oh", 10_000, 9), sku("price-off", "sku-ob-da", 7_000, 10), perStore("display", PG, 1, 5_000)],
  "PRM-2026-0174": [sku("price-off", "sku-vp-oud", 4_000, 20), wide("sampling", 40, 1_500, "Iftar tent sampling"), wide("loyalty", 480_000, 0.125, "Double points on member spend")],
  // Drafted by the Next-Cycle Planner: more display, a smaller price-off, an iftar-bundle free-goods line. Two stores lack targets.
  "PRM-2027-0007": [
    perStore("display", PG, 4, 4_500, ["st-pg-al-ain", "st-pg-rak"]),
    sku("price-off", "sku-hc-or15", 13_200, 5),
    sku("price-off", "sku-hc-lm15", 16_500, 4),
    sku("price-off", "sku-hc-ap15", 13_200, 5),
    sku("foc", "sku-hc-mg1", 4_000, 40)
  ]
};

export function buildLines(promotionId: string): PromotionLine[] {
  const specs = LINE_SPECS[promotionId];
  if (specs === undefined) throw new Error(`no line plan for ${promotionId}`);
  const out: PromotionLine[] = [];
  const push = (l: Omit<PromotionLine, "id" | "promotionId" | "plannedSpend">) =>
    out.push({ id: `${promotionId}-L${out.length + 1}`, promotionId, plannedSpend: l.plannedQty * l.unitRate, ...l });
  for (const s of specs) {
    if (s.kind === "sku") push({ mechanicId: s.mech, skuId: s.sku, storeId: null, plannedQty: s.qty, unitRate: s.rate, targetQty: null, note: null });
    else if (s.kind === "wide") push({ mechanicId: s.mech, skuId: null, storeId: null, plannedQty: s.qty, unitRate: s.rate, targetQty: null, note: s.note });
    else
      for (const storeId of s.storeIds) {
        const store = stores.find((x) => x.id === storeId);
        if (store === undefined) throw new Error(`unknown store ${storeId}`);
        const targetQty = s.mech === "mech-display" && !s.noTarget.includes(storeId) ? TARGET_BY_TIER[store.tier] : null;
        push({ mechanicId: s.mech, skuId: null, storeId, plannedQty: s.qty, unitRate: s.rate, targetQty, note: null });
      }
  }
  return out;
}
