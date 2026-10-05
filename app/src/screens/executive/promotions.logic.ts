// Executive's Promotions (calendar, extra): the whole portfolio read-only, grouped by phase (the same five phases
// Trade Marketing's calendar uses, by stage code through phaseOf so both screens say the same thing, D62), with a group
// for what is off the calendar (cancelled or retired). Nothing here is computed beyond grouping and totals: every figure is
// a stored field.
import { isInPlanning, pendingStep } from "@/domain/engines";
import type { Id, Promotion, World } from "@/domain/types";
import { promotionStatusLabel } from "../shared/labels";
import { onCalendar, PHASE_LABEL, phaseOf, PHASES, type Phase } from "../trade/calendar.logic";

export const PROMOTIONS_PORTFOLIO_KEYS = ["promotions", "brands", "retailPartners", "principals"] as const;
export type PromotionsPortfolioSlice = Pick<World, (typeof PROMOTIONS_PORTFOLIO_KEYS)[number]>;

export type PortfolioGroupKey = Phase | "off";

export interface PortfolioRow {
  id: Id;
  name: string;
  partnerName: string;
  principalName: string;
  brandName: string;
  budget: number;
  start: string;
  end: string;
  statusLabel: string;
}

export interface PortfolioGroup {
  key: PortfolioGroupKey;
  label: string;
  rows: PortfolioRow[];
  budget: number;
}

export interface PortfolioView {
  groups: PortfolioGroup[];
  stats: { total: number; budget: number; inMarket: number; awaitingDecision: number; off: number };
}

/** Awaiting a decision: being built, sent back, or at an approval step (by stage code). */
const awaiting = (p: Promotion) => isInPlanning(p) || pendingStep(p) !== null;
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

export function promotionsPortfolioView(w: PromotionsPortfolioSlice): PortfolioView {
  const partnerName = (id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  const principalName = (id: Id) => w.principals.find((p) => p.id === id)?.name ?? id;
  const brandName = (id: Id) => w.brands.find((b) => b.id === id)?.name ?? id;
  const row = (p: Promotion): PortfolioRow => ({
    id: p.id,
    name: p.name,
    partnerName: partnerName(p.partnerId),
    principalName: principalName(p.principalId),
    brandName: brandName(p.brandId),
    budget: p.plannedSpend,
    start: p.start,
    end: p.end,
    statusLabel: promotionStatusLabel(p)
  });
  const byGroup = (key: PortfolioGroupKey, label: string, promos: Promotion[]): PortfolioGroup => {
    const rows = promos.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id)).map(row);
    return { key, label, rows, budget: sum(rows.map((r) => r.budget)) };
  };
  const groups: PortfolioGroup[] = [
    ...PHASES.map((ph) => byGroup(ph, PHASE_LABEL[ph], w.promotions.filter((p) => onCalendar(p) && phaseOf(p) === ph))),
    byGroup("off", "Cancelled or retired", w.promotions.filter((p) => !onCalendar(p)))
  ].filter((g) => g.rows.length > 0);
  const inMarket = w.promotions.filter((p) => onCalendar(p) && phaseOf(p) === "in_market").length;
  return {
    groups,
    stats: {
      total: w.promotions.length,
      budget: sum(w.promotions.map((p) => p.plannedSpend)),
      inMarket,
      awaitingDecision: w.promotions.filter(awaiting).length,
      off: w.promotions.filter((p) => !onCalendar(p)).length
    }
  };
}
