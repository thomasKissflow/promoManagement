// Trade Marketing's post-event review (Act 5, "was the lift real?"). Every figure comes from the 2C uplift engine at
// render time (baseline, incremental, cannibalisation, dip, return by mechanic) and learnReturns (what the next cycle
// learns). The scorecard, the AI verdict, the Next-Cycle Planner's recommendation and its run are stored records.
import { learnReturns, reviewablePromotionIds, upliftReview, type ReturnSource, type UpliftReview } from "@/domain/engines";
import type { AgentRun, AiOutput, Id, NextCycleRecommendation, Promotion, Scorecard, World } from "@/domain/types";
import { formatDate, formatPct } from "@/lib/format";
import { niceCeil } from "@/ui/charts/geometry";

export const REVIEW_KEYS = [
  "promotions", "promotionLines", "mechanics", "skus", "categories", "sellOut", "brands", "retailPartners", "principals", "scorecards", "nextCycleRecommendations", "aiOutputs", "agentRuns"
] as const;
export type ReviewSlice = Pick<World, (typeof REVIEW_KEYS)[number]>;

const cases = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** Cases as the engine returns them (to 2 decimals), without trailing zeros: 2,551.27 · 860.3 · 7,610.96. */
export function formatCases(x: number): string {
  return cases.format(x);
}

/** A signed share with 2 decimals: +33.94% · −72.65%. */
export function signedPct(x: number, digits = 2): string {
  return `${x < 0 ? "−" : x > 0 ? "+" : ""}${formatPct(Math.abs(x), digits)}`;
}

/** A SKU's name without its brand, e.g. "Halden Chill Orange 1L" → "Orange 1L". */
export function shortSkuName(w: Pick<World, "skus" | "brands">, skuId: Id): string {
  const sku = w.skus.find((s) => s.id === skuId);
  if (sku === undefined) return skuId;
  const brand = w.brands.find((b) => b.id === sku.brandId)?.name;
  return brand !== undefined && sku.name.startsWith(`${brand} `) ? sku.name.slice(brand.length + 1) : sku.name;
}

export const SOURCE_LABEL: Record<ReturnSource, string> = {
  comparable: "Same brand owner and retailer",
  principal: "Same brand owner",
  portfolio: "Whole portfolio",
  none: "No evidence"
};

export const SCORECARD_LABEL = { final: "Review final", draft: "Review in draft", none: "Review not opened" } as const;
export type ScorecardState = keyof typeof SCORECARD_LABEL;

/**
 * The review Trade Marketing lands on: of the reviews that can be computed (ended, with a complete sell-out series),
 * the one whose scorecard opened most recently; with no scorecard at all, the promotion that ended last.
 */
export function defaultReviewId(w: ReviewSlice, asOf: string): Id | null {
  const ids = reviewablePromotionIds(w, asOf);
  if (ids.length === 0) return null;
  const opened = w.scorecards.filter((s) => ids.includes(s.promotionId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))[0];
  if (opened !== undefined) return opened.promotionId;
  const byEnd = ids.map((id) => w.promotions.find((p) => p.id === id) as Promotion).sort((a, b) => b.end.localeCompare(a.end) || b.id.localeCompare(a.id));
  return byEnd[0].id;
}

export interface WeekPoint {
  week: string;
  /** "6 Jul". */
  label: string;
  /** The month's name on the first week of each month (the chart's axis), e.g. "Jul". */
  month?: string;
  phase: "pre" | "window" | "post";
  /** Sell-out of the promoted SKUs at the retailer that week. */
  actual: number;
  /** The seasonal baseline (window) or the post-window baseline; null in the baseline period itself. */
  baseline: number | null;
}

export interface DecompositionStep {
  key: "base" | "incremental" | "cannibalised" | "dip" | "net";
  label: string;
  from: number;
  to: number;
  display: string;
  note?: string;
}

export interface MechanicRow {
  mechanicId: Id;
  name: string;
  spend: number;
  incrementalUnits: number;
  casesPerThousand: number;
  roi: number;
}

export interface OtherReview {
  promotionId: Id;
  name: string;
  partnerName: string;
  end: string;
  upliftPct: number;
  netIncrementalUnits: number;
  roi: number;
  scorecard: ScorecardState;
}

export interface NextCycle {
  recommendation: NextCycleRecommendation;
  draft: Promotion;
  /** The stored run: its confidence is the one computed when it ran. */
  run: AgentRun | null;
  mix: Array<{ mechanicId: Id; name: string; plannedSpend: number; reason: string }>;
  /** learnReturns for the draft, at render: the returns its mechanics are ranked on. */
  learned: Array<{ mechanicId: Id; name: string; casesPerThousand: number; source: ReturnSource; sourceLabel: string; fromNames: string[] }>;
  rationale: AiOutput | null;
}

export interface ReviewView {
  promotion: Promotion;
  brandName: string;
  partnerName: string;
  principalName: string;
  review: UpliftReview;
  scorecard: Scorecard | null;
  scorecardState: ScorecardState;
  verdict: AiOutput | null;
  /** The literals the storyline asserts, formatted from the engine's numbers. */
  figures: { grossPct: string; baseline: string; gross: string; cannibalised: string; cannibalisedNames: string[]; dip: string; net: string; netPct: string; roi: string; seasonalIndex: string };
  weeks: WeekPoint[];
  chartMax: number;
  skus: Array<{ skuId: Id; name: string; baselineUnits: number; actualUnits: number; incrementalUnits: number; upliftPct: number; dipUnits: number }>;
  decomposition: DecompositionStep[];
  decompositionMax: number;
  mechanics: MechanicRow[];
  /** e.g. "Display returned 21.35 incremental cases per AED 1,000; price-off 15.97." */
  headline: string | null;
  next: NextCycle | null;
  others: OtherReview[];
}

/** An axis top a little above the highest value, on a round step (5,100 → 6,000), so a line chart fills its height. */
export function chartCeiling(max: number): number {
  if (!(max > 0)) return 1;
  const step = niceCeil(max / 5);
  return Math.ceil(max / step) * step;
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const round2 = (x: number) => Math.round(x * 100) / 100;

function scorecardState(s: Scorecard | undefined): ScorecardState {
  return s === undefined ? "none" : s.status;
}

/** Summer Chill's review (or any computable one). Null when the promotion has not ended or its sell-out is incomplete. */
export function reviewView(w: ReviewSlice, promotionId: Id, asOf: string): ReviewView | null {
  const reviewable = reviewablePromotionIds(w, asOf);
  if (!reviewable.includes(promotionId)) return null;
  const p = w.promotions.find((x) => x.id === promotionId) as Promotion;
  const r = upliftReview(w, promotionId);
  const partner = (id: Id) => w.retailPartners.find((x) => x.id === id)?.name ?? id;
  const mechanicName = (id: Id) => w.mechanics.find((m) => m.id === id)?.shortName ?? id;
  const skuName = (id: Id) => shortSkuName(w, id);
  const scorecard = w.scorecards.find((s) => s.promotionId === p.id);

  // Weekly sell-out of the promoted SKUs; the baseline line is the engine's per-week baseline over the window and the
  // same pre-period rate moved by the post-window seasonal index afterwards (where the dip shows).
  const promoted = new Set(r.skus.map((s) => s.skuId));
  const rows = w.sellOut.filter((x) => x.partnerId === p.partnerId && promoted.has(x.skuId));
  const actualIn = (week: string) => sum(rows.filter((x) => x.weekStart === week).map((x) => x.units));
  const windowBase = round2(sum(r.skus.map((s) => s.baselinePerWeek)));
  const postBase = r.seasonalIndex > 0 ? round2((windowBase / r.seasonalIndex) * r.postSeasonalIndex) : null;
  const series: Array<Omit<WeekPoint, "label" | "month">> = [
    ...r.preWeeks.map((week) => ({ week, phase: "pre" as const, actual: actualIn(week), baseline: null })),
    ...r.windowWeeks.map((week) => ({ week, phase: "window" as const, actual: actualIn(week), baseline: windowBase })),
    ...r.postWeeks.map((week) => ({ week, phase: "post" as const, actual: actualIn(week), baseline: postBase }))
  ];
  const weeks: WeekPoint[] = series.map((x, i) => {
    const [d, mon] = formatDate(x.week).split(" ");
    const newMonth = i === 0 || series[i - 1].week.slice(0, 7) !== x.week.slice(0, 7);
    return { ...x, label: `${d} ${mon}`, ...(newMonth ? { month: mon } : {}) };
  });

  const base = r.baselineUnits;
  const actual = r.actualUnits;
  const afterCannibal = round2(actual - r.cannibalisedUnits);
  const afterDip = round2(afterCannibal - r.dipUnits);
  const cannibalisedNames = r.cannibalisedSkuIds.map(skuName);
  const decomposition: DecompositionStep[] = [
    { key: "base", label: "Seasonal baseline", from: 0, to: base, display: formatCases(base), note: `${r.preWeeks.length} weeks before, × season ${r.seasonalIndex.toFixed(2)}` },
    { key: "incremental", label: "Incremental, gross", from: base, to: actual, display: `+${formatCases(r.grossIncrementalUnits)}`, note: `${formatCases(actual)} sold in the window` },
    { key: "cannibalised", label: "Cannibalised", from: afterCannibal, to: actual, display: `−${formatCases(r.cannibalisedUnits)}`, note: cannibalisedNames.length > 0 ? cannibalisedNames.join(", ") : "No sister SKU lost volume" },
    { key: "dip", label: "Post-promotion dip", from: afterDip, to: afterCannibal, display: `−${formatCases(r.dipUnits)}`, note: `${r.postWeeks.length} weeks after the window` },
    { key: "net", label: "Net incremental", from: base, to: round2(base + r.netIncrementalUnits), display: formatCases(r.netIncrementalUnits), note: `${signedPct(r.netUpliftPct)} over the baseline` }
  ];

  const mechanics: MechanicRow[] = r.byMechanic
    .map((m) => ({ mechanicId: m.mechanicId, name: mechanicName(m.mechanicId), spend: m.spend, incrementalUnits: m.incrementalUnits, casesPerThousand: m.casesPerThousand, roi: m.roi }))
    .sort((a, b) => b.casesPerThousand - a.casesPerThousand || a.name.localeCompare(b.name));
  const [best, second] = mechanics;
  const headline =
    best === undefined ? null : `${best.name} returned ${formatCases(best.casesPerThousand)} incremental cases per AED 1,000${second !== undefined ? `; ${second.name.toLowerCase()} ${formatCases(second.casesPerThousand)}` : ""}.`;

  const recommendation = w.nextCycleRecommendations.find((x) => x.sourcePromotionId === p.id && x.createdPromotionId !== null);
  const draft = recommendation === undefined ? undefined : w.promotions.find((x) => x.id === recommendation.createdPromotionId);
  let next: NextCycle | null = null;
  if (recommendation !== undefined && draft !== undefined) {
    const promoName = (id: Id) => w.promotions.find((x) => x.id === id)?.name ?? id;
    next = {
      recommendation,
      draft,
      run: w.agentRuns.find((x) => x.id === recommendation.agentRunId) ?? null,
      mix: recommendation.proposedMix.map((m) => ({ mechanicId: m.mechanicId, name: mechanicName(m.mechanicId), plannedSpend: m.plannedSpend, reason: m.reason })),
      learned: learnReturns(w, draft.id, asOf).map((l) => ({ mechanicId: l.mechanicId, name: mechanicName(l.mechanicId), casesPerThousand: l.casesPerThousand, source: l.source, sourceLabel: SOURCE_LABEL[l.source], fromNames: [...new Set(l.promotionIds)].map(promoName) })),
      rationale: w.aiOutputs.find((o) => o.id === recommendation.rationaleId) ?? null
    };
  }

  const others: OtherReview[] = reviewable
    .filter((id) => id !== p.id)
    .map((id) => {
      const q = w.promotions.find((x) => x.id === id) as Promotion;
      const rq = upliftReview(w, id);
      return { promotionId: id, name: q.name, partnerName: partner(q.partnerId), end: q.end, upliftPct: rq.upliftPct, netIncrementalUnits: rq.netIncrementalUnits, roi: rq.roi, scorecard: scorecardState(w.scorecards.find((s) => s.promotionId === id)) };
    })
    .sort((a, b) => b.end.localeCompare(a.end) || a.promotionId.localeCompare(b.promotionId));

  return {
    promotion: p,
    brandName: w.brands.find((b) => b.id === p.brandId)?.name ?? p.brandId,
    partnerName: partner(p.partnerId),
    principalName: w.principals.find((x) => x.id === p.principalId)?.name ?? p.principalId,
    review: r,
    scorecard: scorecard ?? null,
    scorecardState: scorecardState(scorecard),
    verdict: w.aiOutputs.find((o) => o.id === scorecard?.verdictId) ?? null,
    figures: {
      grossPct: signedPct(r.upliftPct),
      baseline: formatCases(r.baselineUnits),
      gross: formatCases(r.grossIncrementalUnits),
      cannibalised: formatCases(r.cannibalisedUnits),
      cannibalisedNames,
      dip: formatCases(r.dipUnits),
      net: formatCases(r.netIncrementalUnits),
      netPct: signedPct(r.netUpliftPct),
      roi: signedPct(r.roi),
      seasonalIndex: r.seasonalIndex.toFixed(2)
    },
    weeks,
    chartMax: chartCeiling(Math.max(0, ...weeks.map((x) => Math.max(x.actual, x.baseline ?? 0)))),
    skus: r.skus.map((s) => ({ skuId: s.skuId, name: skuName(s.skuId), baselineUnits: s.baselineUnits, actualUnits: s.actualUnits, incrementalUnits: s.incrementalUnits, upliftPct: s.upliftPct, dipUnits: s.dipUnits })),
    decomposition,
    decompositionMax: niceCeil(Math.max(actual, base)),
    mechanics,
    headline,
    next,
    others
  };
}
