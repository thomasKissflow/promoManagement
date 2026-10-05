// The brand owner's own trade activities (Halden's scope, Act 4 depth): every activity funded by this principal's
// envelopes, with its retailer, dates, where it stands on the spine (stage code and PG Stage Map, D62) and budget — read
// only, newest window first.
import { activityGroup, isInMarket, STAGE_GROUP_LABEL, type StageGroup } from "@/domain/engines";
import type { Promotion, World } from "@/domain/types";
import { addDays } from "@/lib/time";

export const PRINCIPAL_PROMOTIONS_KEYS = ["promotions", "retailPartners", "brands", "people", "stageMap"] as const;
export type PrincipalPromotionsSlice = Pick<World, (typeof PRINCIPAL_PROMOTIONS_KEYS)[number]>;

export interface PrincipalPromotionRow {
  promotion: Promotion;
  partnerName: string;
  brandName: string;
  /** The stage map's label for the current stage code. */
  statusLabel: string;
  group: StageGroup;
}

export interface PrincipalPromotionsView {
  principalId: string;
  rows: PrincipalPromotionRow[];
  totalBudget: number;
  inMarket: number;
  upcoming: number;
}

export function principalPromotionsView(w: PrincipalPromotionsSlice, asOf: string, principalId: string): PrincipalPromotionsView {
  const mine = w.promotions.filter((p) => p.principalId === principalId);
  const rows = [...mine]
    .sort((a, b) => b.start.localeCompare(a.start) || a.id.localeCompare(b.id))
    .map((p) => ({
      promotion: p,
      partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId,
      brandName: w.brands.find((b) => b.id === p.brandId)?.name ?? p.brandId,
      statusLabel: p.tradeActivity === undefined ? STAGE_GROUP_LABEL.off : (w.stageMap.find((r) => r.stageCode === p.tradeActivity?.stageCode)?.label ?? p.tradeActivity.stageCode),
      group: activityGroup(p)
    }));
  return {
    principalId,
    rows,
    totalBudget: mine.reduce((a, p) => a + p.plannedSpend, 0),
    inMarket: mine.filter((p) => isInMarket(p) && p.start <= asOf && asOf < addDays(p.end, 1)).length,
    upcoming: mine.filter((p) => activityGroup(p) === "scheduled" && p.start > asOf).length
  };
}
