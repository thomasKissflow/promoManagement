// Return by mechanic across reviewed promotions (2C uplift engine): margin-based ROI, which may be negative, and
// incremental cases per AED 1,000, the headline measure for comparing mechanics (D18 ruling F).
import { pooledReturns, upliftReview, type UpliftWorld } from "@/domain/engines";
import type { World } from "@/domain/types";

export interface MechanicReturnRow {
  mechanicId: string;
  name: string;
  spend: number;
  /** (incremental margin − spend) ÷ spend. */
  roi: number;
  casesPerThousand: number;
  promotionIds: string[];
}

export function mechanicReturns(w: UpliftWorld & Pick<World, "mechanics">, promotionIds: readonly string[]): MechanicReturnRow[] {
  const reviews = promotionIds.map((id) => upliftReview(w, id));
  const pooled = pooledReturns(reviews);
  return [...pooled.entries()]
    .map(([mechanicId, p]) => {
      const rows = reviews.flatMap((r) => r.byMechanic.filter((m) => m.mechanicId === mechanicId));
      const spend = rows.reduce((a, m) => a + m.spend, 0);
      const margin = rows.reduce((a, m) => a + m.incrementalMargin, 0);
      return { mechanicId, name: w.mechanics.find((m) => m.id === mechanicId)?.shortName ?? mechanicId, spend, roi: spend > 0 ? (margin - spend) / spend : 0, casesPerThousand: p.casesPerThousand, promotionIds: [...new Set(p.promotionIds)] };
    })
    .filter((m) => m.spend > 0)
    .sort((a, b) => b.casesPerThousand - a.casesPerThousand || a.name.localeCompare(b.name));
}

/** e.g. "Display returned 21.4 incremental cases per AED 1,000; price-off 16.0." */
export function returnsHeadline(rows: readonly MechanicReturnRow[]): string | null {
  const [best, next] = rows;
  if (best === undefined) return null;
  return `${best.name} returned ${best.casesPerThousand.toFixed(1)} incremental cases per AED 1,000${next !== undefined ? `; ${next.name.toLowerCase()} ${next.casesPerThousand.toFixed(1)}` : ""}.`;
}
