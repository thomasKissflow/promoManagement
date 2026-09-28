// The brand owner's own promotions (Halden's scope, Act 4 depth): every promotion funded by this principal's
// envelopes, with its retailer, dates, status and budget — read only, newest window first.
import type { Promotion, World } from "@/domain/types";
import { addDays } from "@/lib/time";
import { promotionStatusLabel } from "../shared/labels";

export const PRINCIPAL_PROMOTIONS_KEYS = ["promotions", "retailPartners", "brands", "people"] as const;
export type PrincipalPromotionsSlice = Pick<World, (typeof PRINCIPAL_PROMOTIONS_KEYS)[number]>;

export interface PrincipalPromotionRow {
  promotion: Promotion;
  partnerName: string;
  brandName: string;
  statusLabel: string;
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
      statusLabel: promotionStatusLabel(p)
    }));
  return {
    principalId,
    rows,
    totalBudget: mine.reduce((a, p) => a + p.plannedSpend, 0),
    inMarket: mine.filter((p) => p.status === "approved" && p.start <= asOf && asOf < addDays(p.end, 1)).length,
    upcoming: mine.filter((p) => p.status === "approved" && p.start > asOf).length
  };
}
