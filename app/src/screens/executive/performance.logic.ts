// Executive's Performance (analytics, EXPERIENCE §4.1 depth): promotion performance across every reviewable
// promotion, computed now by the 2C uplift engine (as Trade Marketing's Reviews does), and return by mechanic
// across the same set (shared/returns.logic, reused by the Cockpit too).
import { reviewablePromotionIds, upliftReview } from "@/domain/engines";
import type { Id, World } from "@/domain/types";
import { mechanicReturns, type MechanicReturnRow } from "../shared/returns.logic";

export const PERFORMANCE_KEYS = ["promotions", "promotionLines", "mechanics", "skus", "categories", "sellOut", "brands", "retailPartners", "principals"] as const;
export type PerformanceSlice = Pick<World, (typeof PERFORMANCE_KEYS)[number]>;

export interface PerformanceRow {
  id: Id;
  name: string;
  partnerName: string;
  principalName: string;
  end: string;
  spend: number;
  upliftPct: number;
  netIncrementalUnits: number;
  roi: number;
}

export interface PerformanceView {
  rows: PerformanceRow[];
  mechanics: MechanicReturnRow[];
  stats: { reviewed: number; avgNetUpliftPct: number | null; totalNetIncrementalUnits: number; totalSpend: number; positiveRoi: number };
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const round2 = (x: number) => Math.round(x * 100) / 100;

export function performanceView(w: PerformanceSlice, asOf: string): PerformanceView {
  const ids = reviewablePromotionIds(w, asOf);
  const partnerName = (id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  const principalName = (id: Id) => w.principals.find((p) => p.id === id)?.name ?? id;
  const rows: PerformanceRow[] = ids
    .map((id) => {
      const p = w.promotions.find((x) => x.id === id);
      if (p === undefined) return null;
      const r = upliftReview(w, id);
      return { id, name: p.name, partnerName: partnerName(p.partnerId), principalName: principalName(p.principalId), end: p.end, spend: r.spend, upliftPct: r.upliftPct, netIncrementalUnits: r.netIncrementalUnits, roi: r.roi };
    })
    .filter((r): r is PerformanceRow => r !== null)
    .sort((a, b) => b.end.localeCompare(a.end) || a.id.localeCompare(b.id));

  const mechanics = mechanicReturns(w, ids);

  return {
    rows,
    mechanics,
    stats: {
      reviewed: rows.length,
      avgNetUpliftPct: rows.length === 0 ? null : round2(sum(rows.map((r) => r.upliftPct)) / rows.length),
      totalNetIncrementalUnits: round2(sum(rows.map((r) => r.netIncrementalUnits))),
      totalSpend: sum(rows.map((r) => r.spend)),
      positiveRoi: rows.filter((r) => r.roi > 0).length
    }
  };
}
