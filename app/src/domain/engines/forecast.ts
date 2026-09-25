// Pre-event forecast and P&L (F1 rules half): seasonal baseline from last year's sell-out × a weather factor,
// plus the incremental cases each mechanic returned per AED 1,000 in past reviews → a volume and uplift range and ROI.
import type { Id } from "@/domain/types";
import { addDays } from "@/lib/time";
import { round, sum, weekInWindow, weekStartsIn } from "./common";
import { sellOutCoverage, upliftReview, type UpliftReview, type UpliftWorld } from "./uplift";

export type ForecastWorld = UpliftWorld;

/** How far the learned return comes from: the same brand owner × partner, the same brand owner, or anywhere. */
export type ReturnSource = "comparable" | "principal" | "portfolio" | "none";

/** A last-year baseline needs at least this many weeks of sell-out in last year's window; otherwise the clean run-rate is used. */
export const MIN_HISTORY_WEEKS = 2;
/** Last year's window is the same dates 364 days (52 weeks) earlier, so the weekdays line up. */
export const YEAR_OFFSET_DAYS = 364;

/** Half-width of the range around the point forecast, by how close the evidence is. */
export const FORECAST_RANGE: Record<ReturnSource, number> = { comparable: 0.2, principal: 0.3, portfolio: 0.4, none: 0 };

export interface LearnedReturn {
  mechanicId: Id;
  casesPerThousand: number;
  source: ReturnSource;
  /** Reviews the figure comes from. */
  promotionIds: Id[];
}

export interface ForecastRange {
  low: number;
  point: number;
  high: number;
}

export interface Forecast {
  promotionId: Id;
  windowWeeks: number;
  /** "last_year": same window 52 weeks earlier; "recent": the clean run-rate (no history for the window). */
  baselineSource: "last_year" | "recent";
  baselineUnits: number;
  drivers: {
    /** Last year's window ÷ the clean run-rate − 1 (e.g. 0.12 = the season adds 12%). */
    season: number;
    /** Multiplier from the weather integration; 1 = no adjustment (the caller labels a fallback as a demo value). */
    weather: number;
    /** Point incremental ÷ baseline, from the learned returns (the "last cycle" driver). */
    lastCycle: number;
  };
  byMechanic: Array<{ mechanicId: Id; spend: number; casesPerThousand: number; source: ReturnSource; incremental: ForecastRange }>;
  incrementalUnits: ForecastRange;
  volume: ForecastRange;
  upliftPct: ForecastRange;
  spend: number;
  incrementalRevenue: ForecastRange;
  incrementalMargin: ForecastRange;
  roi: ForecastRange;
}

/**
 * Promotions that have run and ended by asOf, with SKU lines and a partner sell-out series covering every Monday of
 * the window (a half-covered window would be reviewed on missing weeks).
 */
export function reviewablePromotionIds(w: ForecastWorld, asOf: string): Id[] {
  const weeksBy = new Map<Id, Set<string>>();
  for (const r of w.sellOut) weeksBy.set(r.partnerId, (weeksBy.get(r.partnerId) ?? new Set<string>()).add(r.weekStart));
  return w.promotions
    .filter((p) => (p.status === "approved" || p.status === "closed") && addDays(p.end, 1) <= asOf && w.promotionLines.some((l) => l.promotionId === p.id && l.skuId !== null))
    .filter((p) => sellOutCoverage(weeksBy.get(p.partnerId) ?? new Set<string>(), p.start, p.end).complete)
    .map((p) => p.id);
}

/** Incremental cases per AED 1,000 by mechanic, pooled over reviews (Σ incremental ÷ Σ spend). */
export function pooledReturns(reviews: readonly Pick<UpliftReview, "promotionId" | "byMechanic">[]): Map<Id, { casesPerThousand: number; promotionIds: Id[] }> {
  const acc = new Map<Id, { inc: number; spend: number; ids: Id[] }>();
  for (const r of reviews)
    for (const m of r.byMechanic) {
      const a = acc.get(m.mechanicId) ?? { inc: 0, spend: 0, ids: [] };
      a.inc += m.incrementalUnits;
      a.spend += m.spend;
      a.ids.push(r.promotionId);
      acc.set(m.mechanicId, a);
    }
  return new Map([...acc.entries()].map(([k, a]) => [k, { casesPerThousand: a.spend > 0 ? round((a.inc / a.spend) * 1000, 2) : 0, promotionIds: a.ids }]));
}

/** Learns each mechanic's return from the closest reviews available before asOf. */
export function learnReturns(w: ForecastWorld, promotionId: Id, asOf: string): LearnedReturn[] {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) throw new Error(`promotion ${promotionId} not found`);
  const ids = reviewablePromotionIds(w, asOf).filter((id) => id !== p.id);
  const reviews = ids.map((id) => upliftReview(w, id));
  const promo = (id: Id) => w.promotions.find((x) => x.id === id);
  const tiers: Array<[ReturnSource, UpliftReview[]]> = [
    ["comparable", reviews.filter((r) => promo(r.promotionId)?.principalId === p.principalId && r.partnerId === p.partnerId)],
    ["principal", reviews.filter((r) => promo(r.promotionId)?.principalId === p.principalId)],
    ["portfolio", reviews]
  ];
  const pooled = tiers.map(([source, rs]) => [source, pooledReturns(rs)] as const);
  const mechanics = [...new Set(w.promotionLines.filter((l) => l.promotionId === p.id).map((l) => l.mechanicId))];
  return mechanics.map((mechanicId) => {
    for (const [source, map] of pooled) {
      const hit = map.get(mechanicId);
      if (hit !== undefined) return { mechanicId, casesPerThousand: hit.casesPerThousand, source, promotionIds: hit.promotionIds };
    }
    return { mechanicId, casesPerThousand: 0, source: "none" as const, promotionIds: [] };
  });
}

const range = (point: number, r: number): ForecastRange => ({ low: round(point * (1 - r), 2), point: round(point, 2), high: round(point * (1 + r), 2) });
const addRanges = (xs: ForecastRange[]): ForecastRange => ({ low: round(sum(xs.map((x) => x.low)), 2), point: round(sum(xs.map((x) => x.point)), 2), high: round(sum(xs.map((x) => x.high)), 2) });
const scale = (x: ForecastRange, k: number): ForecastRange => ({ low: round(x.low * k, 2), point: round(x.point * k, 2), high: round(x.high * k, 2) });

/** The weather factor when no weather feed is connected (this demo): no adjustment. Screens label it a demo value. */
export const DEFAULT_WEATHER_FACTOR = 1;

export function forecastPromotion(w: ForecastWorld, promotionId: Id, opts: { asOf: string; weatherFactor?: number; returns?: LearnedReturn[] }): Forecast {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) throw new Error(`promotion ${promotionId} not found`);
  const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
  const skuIds = [...new Set(lines.filter((l) => l.skuId !== null).map((l) => l.skuId as Id))];
  const rows = w.sellOut.filter((r) => r.partnerId === p.partnerId && skuIds.includes(r.skuId) && r.weekStart < opts.asOf);
  const weeks = [...new Set(w.sellOut.filter((r) => r.partnerId === p.partnerId).map((r) => r.weekStart))].sort();
  // Window length in the series' weekStarts; last year's window is the same dates YEAR_OFFSET_DAYS earlier (same weekdays).
  const windowWeeks = weekStartsIn(p.start, p.end, weeks[0]).length;
  const lyStart = addDays(p.start, -YEAR_OFFSET_DAYS);
  const lyEnd = addDays(p.end, -YEAR_OFFSET_DAYS);
  const lyWeeks = weeks.filter((wk) => weekInWindow(wk, lyStart, lyEnd) && wk < opts.asOf);
  // Clean run-rate: every week before asOf in which none of these SKUs was on promotion at this partner.
  const promoted = w.promotions.filter((x) => x.id !== p.id && x.partnerId === p.partnerId && (x.status === "approved" || x.status === "closed") && w.promotionLines.some((l) => l.promotionId === x.id && l.skuId !== null && skuIds.includes(l.skuId)));
  const recentWeeks = weeks.filter((wk) => wk < opts.asOf && !promoted.some((x) => weekInWindow(wk, x.start, x.end)));
  const perWeek = (ws: string[]) => (ws.length === 0 ? 0 : sum(rows.filter((r) => ws.includes(r.weekStart)).map((r) => r.units)) / ws.length);
  const baselineSource: Forecast["baselineSource"] = lyWeeks.length >= MIN_HISTORY_WEEKS ? "last_year" : "recent";
  const recent = perWeek(recentWeeks);
  const seasonal = baselineSource === "last_year" ? perWeek(lyWeeks) : recent;
  const weather = opts.weatherFactor ?? DEFAULT_WEATHER_FACTOR;
  const baselineUnits = round(seasonal * windowWeeks * weather, 2);

  const learned = opts.returns ?? learnReturns(w, p.id, opts.asOf);
  const spendBy = new Map<Id, number>();
  for (const l of lines) spendBy.set(l.mechanicId, (spendBy.get(l.mechanicId) ?? 0) + l.plannedSpend);
  const byMechanic = [...spendBy.entries()].map(([mechanicId, spend]) => {
    const r = learned.find((x) => x.mechanicId === mechanicId) ?? { casesPerThousand: 0, source: "none" as const };
    return { mechanicId, spend, casesPerThousand: r.casesPerThousand, source: r.source, incremental: range((spend / 1000) * r.casesPerThousand, FORECAST_RANGE[r.source]) };
  });
  const incrementalUnits = addRanges(byMechanic.map((m) => m.incremental));

  const skuById = new Map(w.skus.map((s) => [s.id, s]));
  const baseBySku = skuIds.map((id) => sum(rows.filter((r) => r.skuId === id && (baselineSource === "last_year" ? lyWeeks : recentWeeks).includes(r.weekStart)).map((r) => r.units)));
  const totalBase = sum(baseBySku);
  const avg = (f: (id: Id) => number) => (totalBase > 0 ? sum(skuIds.map((id, i) => (baseBySku[i] / totalBase) * f(id))) : 0);
  const avgPrice = avg((id) => skuById.get(id)?.listPrice ?? 0);
  const avgMargin = avg((id) => {
    const s = skuById.get(id);
    return s === undefined ? 0 : s.listPrice - s.unitCost;
  });
  const spend = sum(lines.map((l) => l.plannedSpend));
  const incrementalMargin = scale(incrementalUnits, avgMargin);
  const roiOf = (m: number) => (spend > 0 ? round((m - spend) / spend, 4) : 0);
  return {
    promotionId: p.id,
    windowWeeks,
    baselineSource,
    baselineUnits,
    drivers: { season: recent > 0 ? round(seasonal / recent - 1, 4) : 0, weather, lastCycle: baselineUnits > 0 ? round(incrementalUnits.point / baselineUnits, 4) : 0 },
    byMechanic,
    incrementalUnits,
    volume: { low: round(baselineUnits + incrementalUnits.low, 2), point: round(baselineUnits + incrementalUnits.point, 2), high: round(baselineUnits + incrementalUnits.high, 2) },
    upliftPct: baselineUnits > 0 ? { low: round(incrementalUnits.low / baselineUnits, 4), point: round(incrementalUnits.point / baselineUnits, 4), high: round(incrementalUnits.high / baselineUnits, 4) } : { low: 0, point: 0, high: 0 },
    spend,
    incrementalRevenue: scale(incrementalUnits, avgPrice),
    incrementalMargin,
    roi: { low: roiOf(incrementalMargin.low), point: roiOf(incrementalMargin.point), high: roiOf(incrementalMargin.high) }
  };
}
