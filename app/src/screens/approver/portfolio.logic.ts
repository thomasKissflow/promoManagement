// Approver's Portfolio (calendar, extra): the approved and live promotion portfolio, read-only, each promotion
// flagged whether the authority matrix would route it to this approver's own level (BR3) — the plans that would
// need their sign-off again if they were rebuilt today — against every approved promotion.
import { authorityForPromotion, planStanding } from "@/domain/engines";
import type { Id, World } from "@/domain/types";
import { promotionStatusLabel } from "../shared/labels";

export const APPROVER_PORTFOLIO_KEYS = ["promotions", "retailPartners", "principals", "brands", "authorityRules", "people"] as const;
export type ApproverPortfolioSlice = Pick<World, (typeof APPROVER_PORTFOLIO_KEYS)[number]>;

export interface PortfolioRow {
  id: Id;
  name: string;
  partnerName: string;
  principalName: string;
  brandName: string;
  value: number;
  start: string;
  end: string;
  statusLabel: string;
  aboveThreshold: boolean;
}

export interface PortfolioView {
  level: number;
  rows: PortfolioRow[];
  stats: { total: number; value: number; above: number; aboveValue: number; below: number; belowValue: number };
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

export function portfolioView(w: ApproverPortfolioSlice, personId: Id): PortfolioView {
  const level = w.people.find((p) => p.id === personId)?.approverLevel ?? 0;
  const partnerName = (id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  const principalName = (id: Id) => w.principals.find((p) => p.id === id)?.name ?? id;
  const brandName = (id: Id) => w.brands.find((b) => b.id === id)?.name ?? id;
  const rows: PortfolioRow[] = w.promotions
    .filter((p) => planStanding(p) === "approved")
    .map((p) => ({
      id: p.id,
      name: p.name,
      partnerName: partnerName(p.partnerId),
      principalName: principalName(p.principalId),
      brandName: brandName(p.brandId),
      value: p.plannedSpend,
      start: p.start,
      end: p.end,
      statusLabel: promotionStatusLabel(p),
      aboveThreshold: authorityForPromotion(p, w).requiredLevel === level
    }))
    .sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
  const above = rows.filter((r) => r.aboveThreshold);
  const below = rows.filter((r) => !r.aboveThreshold);
  return {
    level,
    rows,
    stats: { total: rows.length, value: sum(rows.map((r) => r.value)), above: above.length, aboveValue: sum(above.map((r) => r.value)), below: below.length, belowValue: sum(below.map((r) => r.value)) }
  };
}
