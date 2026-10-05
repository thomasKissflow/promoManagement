// Review: "was the lift real?" (F10 rules half). Seasonal baseline, incremental volume, cannibalisation of sister
// SKUs, post-promo dip and trade ROI by mechanic, all from weekly sell-out at the promotion's retail partner.
import type { Id, SellOutWeek, World } from "@/domain/types";
import { addDays } from "@/lib/time";
import { round, sum, weekInWindow, weekStartsIn } from "./common";
import { isPriceOffMechanic, mechanicIdsWhere } from "./mechanics";
import { isOnSpine, planStanding } from "./stagePredicates";

export type UpliftWorld = Pick<World, "sellOut" | "skus" | "categories" | "promotions" | "promotionLines" | "mechanics">;

export interface UpliftOptions {
  /** Weeks before the window used for the baseline (default UPLIFT_PRE_WEEKS). */
  preWeeks?: number;
  /** Weeks after the window checked for a dip (default UPLIFT_POST_WEEKS). */
  postWeeks?: number;
  /** Volume response to price depth for price-off attribution (default PRICE_OFF_ELASTICITY). */
  priceElasticity?: number;
}

/** Stated model constant: each 1% of price reduction is expected to lift volume by 1.2%. */
export const PRICE_OFF_ELASTICITY = 1.2;
/** Weeks of sell-out before the window that make the baseline, and weeks after it checked for a post-promo dip. */
export const UPLIFT_PRE_WEEKS = 8;
export const UPLIFT_POST_WEEKS = 2;

/**
 * How much of a window the partner's sell-out covers: the weekStarts it should have (on the series' own weekday), and whether it has every one.
 * A review (and a learned return) needs the whole window, so a window with a missing week, or no week at all, is incomplete.
 */
export function sellOutCoverage(partnerWeeks: ReadonlySet<string>, start: string, end: string): { expectedWeeks: number; complete: boolean } {
  const [anchor] = partnerWeeks;
  const expected = weekStartsIn(start, end, anchor);
  return { expectedWeeks: expected.length, complete: expected.length > 0 && expected.every((m) => partnerWeeks.has(m)) };
}

export interface SkuUplift {
  skuId: Id;
  baselinePerWeek: number;
  baselineUnits: number;
  actualUnits: number;
  incrementalUnits: number;
  upliftPct: number;
  dipUnits: number;
}

export interface MechanicReturn {
  mechanicId: Id;
  spend: number;
  incrementalUnits: number;
  incrementalMargin: number;
  /** (incremental margin − spend) / spend. */
  roi: number;
  /** Incremental cases per AED 1,000 of spend: the "per dirham" measure the planner ranks on. */
  casesPerThousand: number;
}

export interface UpliftReview {
  promotionId: Id;
  partnerId: Id;
  windowWeeks: string[];
  /** Mondays in the window: what a complete sell-out series has. */
  expectedWindowWeeks: number;
  /** True when the partner's sell-out has every Monday of the window (reviewablePromotionIds requires it). */
  complete: boolean;
  preWeeks: string[];
  postWeeks: string[];
  /** Control SKUs (same parent category, other brands, not promoted at the partner around the window). */
  controlSkuIds: Id[];
  /** Control window mean ÷ control pre-period mean; 1 when there is no control. */
  seasonalIndex: number;
  postSeasonalIndex: number;
  skus: SkuUplift[];
  baselineUnits: number;
  actualUnits: number;
  grossIncrementalUnits: number;
  cannibalisedSkuIds: Id[];
  cannibalisedUnits: number;
  dipUnits: number;
  netIncrementalUnits: number;
  /** gross incremental ÷ baseline. */
  upliftPct: number;
  netUpliftPct: number;
  spend: number;
  incrementalRevenue: number;
  incrementalMargin: number;
  roi: number;
  byMechanic: MechanicReturn[];
}

const mean = (xs: number[]) => (xs.length === 0 ? 0 : sum(xs) / xs.length);

/** Mondays of the partner's sell-out series, ascending. */
function weeksOf(rows: readonly SellOutWeek[]): string[] {
  return [...new Set(rows.map((r) => r.weekStart))].sort();
}

function unitsBy(rows: readonly SellOutWeek[], skuId: Id, weeks: readonly string[]): number[] {
  const set = new Set(weeks);
  return rows.filter((r) => r.skuId === skuId && set.has(r.weekStart)).sort((a, b) => a.weekStart.localeCompare(b.weekStart)).map((r) => r.units);
}

/** SKUs promoted by any promotion of this partner whose window overlaps [from, to]. */
function promotedAt(w: UpliftWorld, partnerId: Id, from: string, to: string): Set<Id> {
  const promos = w.promotions.filter((p) => p.partnerId === partnerId && p.start <= to && from <= p.end && isOnSpine(p) && planStanding(p) !== "draft");
  const ids = new Set(promos.map((p) => p.id));
  return new Set(w.promotionLines.filter((l) => ids.has(l.promotionId) && l.skuId !== null).map((l) => l.skuId as Id));
}

export function upliftReview(w: UpliftWorld, promotionId: Id, opts: UpliftOptions = {}): UpliftReview {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) throw new Error(`promotion ${promotionId} not found`);
  const preN = opts.preWeeks ?? UPLIFT_PRE_WEEKS;
  const postN = opts.postWeeks ?? UPLIFT_POST_WEEKS;
  const elasticity = opts.priceElasticity ?? PRICE_OFF_ELASTICITY;
  const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
  const rows = w.sellOut.filter((r) => r.partnerId === p.partnerId);
  const all = weeksOf(rows);
  const windowWeeks = all.filter((wk) => weekInWindow(wk, p.start, p.end));
  const firstIdx = all.indexOf(windowWeeks[0] ?? "");
  const lastIdx = all.indexOf(windowWeeks[windowWeeks.length - 1] ?? "");
  const preWeeks = firstIdx < 0 ? [] : all.slice(Math.max(0, firstIdx - preN), firstIdx);
  const postWeeks = lastIdx < 0 ? [] : all.slice(lastIdx + 1, lastIdx + 1 + postN);
  const coverage = sellOutCoverage(new Set(all), p.start, p.end);

  const skuById = new Map(w.skus.map((s) => [s.id, s]));
  const promotedSkuIds = [...new Set(lines.filter((l) => l.skuId !== null).map((l) => l.skuId as Id))];
  const brandIds = new Set(promotedSkuIds.map((id) => skuById.get(id)?.brandId));
  const parentOf = (skuId: Id) => w.categories.find((c) => c.id === skuById.get(skuId)?.categoryId)?.parentId ?? null;
  const parents = new Set(promotedSkuIds.map(parentOf));
  const spanFrom = preWeeks[0] ?? p.start;
  const spanTo = postWeeks[postWeeks.length - 1] ?? p.end;
  const busy = promotedAt(w, p.partnerId, spanFrom, addDays(spanTo, 6));
  const controlSkuIds = w.skus.filter((s) => parents.has(parentOf(s.id)) && !brandIds.has(s.brandId) && !busy.has(s.id)).map((s) => s.id);
  const controlMean = (weeks: string[]) => mean(controlSkuIds.map((id) => mean(unitsBy(rows, id, weeks))));
  const cPre = controlMean(preWeeks);
  const seasonalIndex = controlSkuIds.length > 0 && cPre > 0 ? controlMean(windowWeeks) / cPre : 1;
  const postSeasonalIndex = controlSkuIds.length > 0 && cPre > 0 && postWeeks.length > 0 ? controlMean(postWeeks) / cPre : 1;

  const skus: SkuUplift[] = promotedSkuIds.map((skuId) => {
    const pre = mean(unitsBy(rows, skuId, preWeeks));
    const baselinePerWeek = pre * seasonalIndex;
    const baselineUnits = baselinePerWeek * windowWeeks.length;
    const actualUnits = sum(unitsBy(rows, skuId, windowWeeks));
    const postBase = pre * postSeasonalIndex * postWeeks.length;
    const dipUnits = Math.max(0, postBase - sum(unitsBy(rows, skuId, postWeeks)));
    return { skuId, baselinePerWeek: round(baselinePerWeek, 2), baselineUnits: round(baselineUnits, 2), actualUnits, incrementalUnits: round(actualUnits - baselineUnits, 2), upliftPct: baselineUnits > 0 ? round(actualUnits / baselineUnits - 1, 4) : 0, dipUnits: round(dipUnits, 2) };
  });

  const sisters = w.skus.filter((s) => brandIds.has(s.brandId) && !promotedSkuIds.includes(s.id)).map((s) => s.id);
  const lossBy = sisters.map((skuId) => {
    const base = mean(unitsBy(rows, skuId, preWeeks)) * seasonalIndex * windowWeeks.length;
    return { skuId, loss: Math.max(0, base - sum(unitsBy(rows, skuId, windowWeeks))) };
  });
  const cannibalisedUnits = round(sum(lossBy.map((x) => x.loss)), 2);
  const baselineUnits = round(sum(skus.map((s) => s.baselineUnits)), 2);
  const actualUnits = sum(skus.map((s) => s.actualUnits));
  const grossIncrementalUnits = round(actualUnits - baselineUnits, 2);
  const dipUnits = round(sum(skus.map((s) => s.dipUnits)), 2);
  const netIncrementalUnits = round(grossIncrementalUnits - cannibalisedUnits - dipUnits, 2);

  const marginOf = (skuId: Id) => {
    const s = skuById.get(skuId);
    return s === undefined ? 0 : s.listPrice - s.unitCost;
  };
  const priceOf = (skuId: Id) => skuById.get(skuId)?.listPrice ?? 0;
  // Unit economics of the net incremental: weighted by each promoted SKU's gross incremental (or baseline when none).
  const weights = skus.map((s) => Math.max(0, s.incrementalUnits));
  const wsum = sum(weights) > 0 ? sum(weights) : sum(skus.map((s) => s.baselineUnits));
  const share = (i: number) => (wsum > 0 ? (sum(weights) > 0 ? weights[i] : skus[i].baselineUnits) / wsum : 0);
  const avgMargin = sum(skus.map((s, i) => share(i) * marginOf(s.skuId)));
  const avgPrice = sum(skus.map((s, i) => share(i) * priceOf(s.skuId)));
  const spend = sum(lines.map((l) => l.plannedSpend));
  const incrementalMargin = round(netIncrementalUnits * avgMargin, 2);

  // Attribution: price-off is credited with the lift its depth explains (elasticity × discount ÷ list price, per SKU,
  // never more than that SKU's own lift); every other mechanic shares the rest of the lift in proportion to spend.
  // With no other mechanic, price-off takes all of it. Net effects (cannibalisation, dip) scale every share alike.
  const spendBy = new Map<Id, number>();
  for (const l of lines) spendBy.set(l.mechanicId, (spendBy.get(l.mechanicId) ?? 0) + l.plannedSpend);
  const priceOff = mechanicIdsWhere(w.mechanics, isPriceOffMechanic);
  const priceMechs = [...spendBy.keys()].filter((m) => priceOff.has(m));
  const otherSpend = sum([...spendBy.entries()].filter(([m]) => !priceOff.has(m)).map(([, v]) => v));
  const priceCredit = sum(lines.filter((l) => priceOff.has(l.mechanicId) && l.skuId !== null).map((l) => {
    const s = skus.find((x) => x.skuId === l.skuId);
    const sku = skuById.get(l.skuId as Id);
    // A SKU with no list price has no price depth to credit.
    const depth = sku !== undefined && sku.listPrice > 0 ? l.unitRate / sku.listPrice : 0;
    return s === undefined || sku === undefined ? 0 : Math.min(Math.max(0, s.incrementalUnits), s.baselineUnits * elasticity * depth);
  }));
  const grossPos = Math.max(0, grossIncrementalUnits);
  const priceShare = priceMechs.length === 0 ? 0 : otherSpend > 0 ? Math.min(grossPos, priceCredit) : grossPos;
  const netShare = grossPos > 0 ? netIncrementalUnits / grossPos : 0;
  const byMechanic: MechanicReturn[] = [...spendBy.entries()].map(([mechanicId, spendM]) => {
    const grossM = priceOff.has(mechanicId) ? priceShare / priceMechs.length : otherSpend > 0 ? ((grossPos - priceShare) * spendM) / otherSpend : 0;
    const inc = round(grossM * netShare, 2);
    const margin = round(inc * avgMargin, 2);
    return { mechanicId, spend: spendM, incrementalUnits: inc, incrementalMargin: margin, roi: spendM > 0 ? round((margin - spendM) / spendM, 4) : 0, casesPerThousand: spendM > 0 ? round((inc / spendM) * 1000, 2) : 0 };
  });

  return {
    promotionId: p.id,
    partnerId: p.partnerId,
    windowWeeks,
    expectedWindowWeeks: coverage.expectedWeeks,
    complete: coverage.complete,
    preWeeks,
    postWeeks,
    controlSkuIds,
    seasonalIndex: round(seasonalIndex, 4),
    postSeasonalIndex: round(postSeasonalIndex, 4),
    skus,
    baselineUnits,
    actualUnits,
    grossIncrementalUnits,
    cannibalisedSkuIds: lossBy.filter((x) => x.loss > 0).map((x) => x.skuId),
    cannibalisedUnits,
    dipUnits,
    netIncrementalUnits,
    upliftPct: baselineUnits > 0 ? round(grossIncrementalUnits / baselineUnits, 4) : 0,
    netUpliftPct: baselineUnits > 0 ? round(netIncrementalUnits / baselineUnits, 4) : 0,
    spend,
    incrementalRevenue: round(netIncrementalUnits * avgPrice, 2),
    incrementalMargin,
    roi: spend > 0 ? round((incrementalMargin - spend) / spend, 4) : 0,
    byMechanic
  };
}
