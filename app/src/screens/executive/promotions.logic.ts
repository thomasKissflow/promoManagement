// Executive's Promotions (calendar, extra): the whole portfolio read-only, grouped by phase (the same five phases
// Trade Marketing's calendar uses, PHASE_OF_STAGE reused so both screens say the same thing), with a group for what
// is off the calendar (rejected or withdrawn). Nothing here is computed beyond grouping and totals: every figure is
// a stored field.
import type { Id, Promotion, World } from "@/domain/types";
import { promotionStatusLabel } from "../shared/labels";
import { onCalendar, PHASE_LABEL, PHASE_OF_STAGE, PHASES, type Phase } from "../trade/calendar.logic";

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

const AWAITING = new Set<Promotion["status"]>(["draft", "pending_funds", "pending_authority", "sent_back"]);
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
    ...PHASES.map((ph) => byGroup(ph, PHASE_LABEL[ph], w.promotions.filter((p) => onCalendar(p) && PHASE_OF_STAGE[p.stage] === ph))),
    byGroup("off", "Rejected or withdrawn", w.promotions.filter((p) => !onCalendar(p)))
  ].filter((g) => g.rows.length > 0);
  const inMarket = w.promotions.filter((p) => onCalendar(p) && PHASE_OF_STAGE[p.stage] === "in_market").length;
  return {
    groups,
    stats: {
      total: w.promotions.length,
      budget: sum(w.promotions.map((p) => p.plannedSpend)),
      inMarket,
      awaitingDecision: w.promotions.filter((p) => AWAITING.has(p.status)).length,
      off: w.promotions.filter((p) => !onCalendar(p)).length
    }
  };
}
