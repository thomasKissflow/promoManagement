// Trade Marketing's builder (Act 6, EXPERIENCE §4.3): one draft, six steps. The forecast and P&L, the envelope with this
// plan, the Budget Guardian's proposal, the bounce check and the approval route are computed by the 2C engines at render
// time. The Next-Cycle Planner's draft, the stored Budget Guardian run and the AI texts are records, shown as records
// ("at the time of the run"), next to the live values that must agree with them.
import {
  authorityForPromotion, budgetGuardian, defaultAgentPolicy, envelopeWithPlan, forecastPromotion, FORECAST_RANGE, isFreeGoodsMechanic, isPriceOffMechanic,
  isStoreTargetedMechanic, learnReturns, mechanicIdsWhere, predictBounce, reallocationCandidates, reallocationEffect, reviewablePromotionIds, thresholdsFromPolicy,
  upliftReview, type AuthorityDecision, type BounceReport, type EnvelopePosition, type Forecast, type GuardianDecision, type ReturnSource
} from "@/domain/engines";
import type { AgentRun, AiOutput, EnvelopeTone, Id, Promotion, PromotionStatus, RetailPartner, World } from "@/domain/types";
import { formatAed, formatDate, formatPct } from "@/lib/format";
import { addDays } from "@/lib/time";
import { STATUS_LABEL } from "./calendar.logic";
import { chartCeiling, formatCases, shortSkuName, signedPct, SOURCE_LABEL } from "./reviews.logic";

export const BUILDER_KEYS = [
  "promotions", "promotionLines", "mechanics", "skus", "categories", "brands", "retailPartners", "principals", "stores", "people", "supportEnvelopes", "claims",
  "claimLines", "settlements", "sellOut", "seasonalWindows", "nextCycleRecommendations", "agentRuns", "aiOutputs", "agentPolicies", "authorityRules", "policies"
] as const;
export type BuilderSlice = Pick<World, (typeof BUILDER_KEYS)[number]>;

export const BUILDER_STEPS = [
  { key: "proposal", label: "Proposal" },
  { key: "scope", label: "Scope" },
  { key: "lines", label: "Mechanics & lines" },
  { key: "forecast", label: "Forecast & P&L" },
  { key: "budget", label: "Budget check" },
  { key: "review", label: "Review & submit" }
] as const;
export type StepKey = (typeof BUILDER_STEPS)[number]["key"];

/** The step in the URL (?step=…), or the first one. */
export function stepFrom(v: string | null): StepKey {
  return BUILDER_STEPS.find((s) => s.key === v)?.key ?? "proposal";
}

export function neighbours(step: StepKey): { prev: (typeof BUILDER_STEPS)[number] | null; next: (typeof BUILDER_STEPS)[number] | null } {
  const i = BUILDER_STEPS.findIndex((s) => s.key === step);
  return { prev: BUILDER_STEPS[i - 1] ?? null, next: BUILDER_STEPS[i + 1] ?? null };
}

/** A plan can change only while it is a draft or sent back (BR4); after submission the builder is read-only. */
export const isEditable = (p: Pick<Promotion, "status">): boolean => p.status === "draft" || p.status === "sent_back";

/**
 * The draft "New promotion" opens: the newest one the Next-Cycle Planner drafted that still waits on Trade Marketing.
 * Null when none waits; the page then lists the drafts in progress.
 */
export function latestAgentDraftId(w: Pick<World, "promotions">): Id | null {
  return w.promotions.filter((p) => isEditable(p) && p.origin === "agent").sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))[0]?.id ?? null;
}

/** Drafts and sent-back plans, newest first (the "New promotion" page when no agent draft waits). */
export function draftsInProgress(w: Pick<World, "promotions" | "retailPartners">): Array<{ id: Id; name: string; partnerName: string; status: string; spend: number; agent: boolean }> {
  return w.promotions
    .filter(isEditable)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
    .map((p) => ({ id: p.id, name: p.name, partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId, status: STATUS_LABEL[p.status], spend: p.plannedSpend, agent: p.origin === "agent" }));
}

// ── View types ────────────────────────────────────────────────────────────────────

export interface Origin {
  recommendationId: Id;
  sourceId: Id;
  sourceName: string;
  /** The planner's stored run: its confidence was computed when it ran. */
  run: AgentRun | null;
  rationale: AiOutput | null;
  /** The planner's mix with its rule reasons (the AI rationale's facts, Phase 7). */
  mix: Array<{ mechanicId: Id; name: string; plannedSpend: number; reason: string }>;
}

export interface ProposalView {
  objective: string;
  successMetric: string;
  partnerCommitment: string | null;
  agreedAt: string | null;
  parties: Array<{ key: "distributor" | "principal" | "retail"; org: string; person: string; role: string }>;
  windowName: string | null;
  windowApprox: boolean;
  envelopePeriod: string;
  ownerName: string;
}

export interface ScopeStore {
  id: Id;
  /** Without the banner: "Al Ain". */
  name: string;
  tier: string;
  /** Display store-weeks planned here; null when no display line names the store. */
  storeWeeks: number | null;
  target: number | null;
  needsTarget: boolean;
}

export interface ScopeView {
  partner: RetailPartner;
  tierLabel: string;
  formatLabel: string;
  cities: Array<{ city: string; stores: ScopeStore[] }>;
  storeCount: number;
  skus: Array<{ id: Id; name: string; code: string; listPrice: number; unitCost: number; mechanics: string[] }>;
  days: number;
  weeks: number;
}

export interface LineRow {
  id: Id;
  mechanicId: Id;
  /** The store, the SKU or the line's own note. */
  item: string;
  detail: string;
  storeId: Id | null;
  skuId: Id | null;
  plannedQty: number;
  unitRate: number;
  plannedSpend: number;
  targetQty: number | null;
  note: string | null;
  /** A store-level display line: it carries a sell-out target. */
  targeted: boolean;
  needsTarget: boolean;
  /** Free goods are valued at the SKU's unit cost (bounce rule), so their rate is not edited. */
  rateLocked: boolean;
  /** Price-off: the discount as a share of the SKU's list price. */
  depth: number | null;
}

export interface MechanicGroup {
  mechanicId: Id;
  name: string;
  qtyUnit: string;
  lines: LineRow[];
  spend: number;
  share: number;
  /** What the planner proposed for this mechanic (the stored mix), and why. */
  planned: number | null;
  reason: string | null;
  /** The same mechanic's spend in the promotion the draft learned from. */
  lastCycle: number | null;
  change: "more" | "less" | "new" | "same" | null;
}

export interface LinesView {
  groups: MechanicGroup[];
  rows: LineRow[];
  total: number;
  plannerTotal: number | null;
}

export interface ForecastMechanic {
  mechanicId: Id;
  name: string;
  spend: number;
  casesPerThousand: number;
  source: ReturnSource;
  /** "No evidence" when no review on record measured the mechanic (source "none"). */
  sourceLabel: string;
  noEvidence: boolean;
  fromNames: string[];
  rangePct: number;
  low: number;
  point: number;
  high: number;
}

export interface Driver {
  key: "season" | "last_cycle" | "weather";
  label: string;
  value: string;
  note: string;
  /** A fallback value, not from a live feed: the screen labels it "demo value". */
  demo: boolean;
}

export interface ForecastView {
  f: Forecast;
  baselineText: string;
  drivers: Driver[];
  mechanics: ForecastMechanic[];
  figures: {
    baseline: string;
    incLow: string;
    incPoint: string;
    incHigh: string;
    upliftLow: string;
    upliftPoint: string;
    upliftHigh: string;
    volumeLow: string;
    volumePoint: string;
    volumeHigh: string;
    roi: string;
    roiLow: string;
    roiHigh: string;
  };
  chartMax: number;
  /** Incremental margin per AED 1 of spend at the point forecast. */
  marginPerAed: number;
  /** The margin return the source promotion actually made, from the uplift engine (null without a review). */
  lastCycle: { name: string; roi: number } | null;
}

export interface BudgetProposal {
  lineId: Id;
  promotionId: Id;
  promotionName: string;
  partnerName: string;
  mechanicName: string;
  lineNote: string | null;
  lineSpend: number;
  amount: number;
  /** Never measured at that brand owner × partner (ranked first by the Guardian). */
  unproven: boolean;
  committedAfter: number;
  utilisationAfter: number;
  afterPct: string;
  /** "below 96%". */
  below: string;
}

export interface BudgetView {
  envelopeName: string;
  position: EnvelopePosition;
  /** After submission the plan commits: the bar shows it as committed, not as a preview. */
  committedByPlan: boolean;
  before: number;
  after: number;
  pct: string;
  tone: EnvelopeTone;
  others: Array<{ id: Id; name: string; partnerName: string; spend: number; status: string }>;
  guardian: GuardianDecision;
  proposal: BudgetProposal | null;
  stored: { run: AgentRun; lineId: Id | null; amount: number | null; agrees: boolean } | null;
  note: AiOutput | null;
}

export type CheckState = "pass" | "blocking" | "advisory";
export interface CheckRow {
  key: string;
  label: string;
  state: CheckState;
  detail: string;
}

export interface TargetFix {
  storeId: Id;
  storeName: string;
  city: string;
  tier: string;
  lineIds: Id[];
  /** The target this store had in the promotion the draft learned from, if it had one. */
  suggestion: { qty: number; fromName: string } | null;
}

export interface RouteStep {
  key: "submit" | "funds" | "authority" | "publish";
  label: string;
  person: string;
  role: string;
  why: string;
  state: "done" | "current" | "next";
}

export interface ReviewStepView {
  bounce: BounceReport;
  checks: CheckRow[];
  blocking: number;
  advisory: number;
  targets: TargetFix[];
  agreementMissing: boolean;
  commitmentMissing: boolean;
  authority: AuthorityDecision;
  route: RouteStep[];
  canSubmit: boolean;
  submitted: boolean;
}

export interface StepState {
  key: StepKey;
  label: string;
  summary: string;
  attention: boolean;
}

export interface BuilderView {
  promotion: Promotion;
  editable: boolean;
  statusLabel: string;
  brandName: string;
  partnerName: string;
  principalName: string;
  envelopeName: string;
  origin: Origin | null;
  proposal: ProposalView;
  scope: ScopeView;
  lines: LinesView;
  forecast: ForecastView;
  budget: BudgetView;
  review: ReviewStepView;
  steps: StepState[];
}

// ── Helpers ──────────────────────────────────────────────────────────────────────

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
/** "PRM-2027-0007-L12" → 12: lines keep their numbered order, so a save that replaces them keeps every id. */
export const lineNo = (id: string): number => Number(id.slice(id.lastIndexOf("-L") + 2)) || 0;
const TIER_LABEL = { strategic: "Strategic account", key: "Key account", standard: "Standard account" } as const;
const FORMAT_LABEL = { hypermarket: "Hypermarkets", supermarket: "Supermarkets", cash_and_carry: "Cash & carry" } as const;
/** Store names carry the retailer's banner ("Palmgate Al Ain"); inside the retailer's own scope the banner is noise. */
const withoutBanner = (name: string, partnerName: string) => {
  const banner = bannerOf(partnerName);
  return name.startsWith(`${banner} `) ? name.slice(banner.length + 1) : name;
};

/** "a", "a and b", "a, b and c". */
export function listText(xs: readonly string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** The retailer's short name, its store banner: "Palmgate Hypermarkets" → "Palmgate". */
export const bannerOf = (partnerName: string): string => partnerName.split(" ")[0];

/** The whole-number percent a share stays below: 0.9542 → "below 96%". */
export function belowPct(share: number): string {
  return `below ${Math.floor(share * 100) + 1}%`;
}

/** The amount a stored agent action names, e.g. "Proposed moving AED 40,000 from …" → 40000; null when none. */
export function amountInText(text: string): number | null {
  const m = /AED ([\d,]+(?:\.\d+)?)/.exec(text);
  return m === null ? null : Number(m[1].replace(/,/g, ""));
}

// ── The view ─────────────────────────────────────────────────────────────────────

function originOf(w: BuilderSlice, p: Promotion): Origin | null {
  const rec = w.nextCycleRecommendations.find((r) => r.id === p.sourceRecommendationId) ?? w.nextCycleRecommendations.find((r) => r.createdPromotionId === p.id);
  if (rec === undefined) return null;
  return {
    recommendationId: rec.id,
    sourceId: rec.sourcePromotionId,
    sourceName: w.promotions.find((x) => x.id === rec.sourcePromotionId)?.name ?? rec.sourcePromotionId,
    run: w.agentRuns.find((r) => r.id === rec.agentRunId) ?? null,
    rationale: w.aiOutputs.find((o) => o.id === rec.rationaleId) ?? null,
    mix: rec.proposedMix.map((m) => ({ mechanicId: m.mechanicId, name: w.mechanics.find((x) => x.id === m.mechanicId)?.shortName ?? m.mechanicId, plannedSpend: m.plannedSpend, reason: m.reason }))
  };
}

function linesOf(w: BuilderSlice, p: Promotion, origin: Origin | null): LinesView {
  const targeted = mechanicIdsWhere(w.mechanics, isStoreTargetedMechanic);
  const freeGoods = mechanicIdsWhere(w.mechanics, isFreeGoodsMechanic);
  const priceOff = mechanicIdsWhere(w.mechanics, isPriceOffMechanic);
  const partnerName = w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? "";
  const rows: LineRow[] = w.promotionLines
    .filter((l) => l.promotionId === p.id)
    .sort((a, b) => lineNo(a.id) - lineNo(b.id))
    .map((l) => {
      const store = l.storeId === null ? undefined : w.stores.find((s) => s.id === l.storeId);
      const sku = l.skuId === null ? undefined : w.skus.find((s) => s.id === l.skuId);
      const item = store !== undefined ? withoutBanner(store.name, partnerName) : sku !== undefined ? shortSkuName(w, sku.id) : (l.note ?? "Partner-wide");
      const detail = store !== undefined ? `${store.city} · tier ${store.tier}` : sku !== undefined ? `${sku.code} · list ${formatAed(sku.listPrice, { fils: true })} a case` : "All stores";
      const isTargeted = targeted.has(l.mechanicId) && l.storeId !== null;
      return {
        id: l.id, mechanicId: l.mechanicId, item, detail, storeId: l.storeId, skuId: l.skuId, plannedQty: l.plannedQty, unitRate: l.unitRate, plannedSpend: l.plannedSpend,
        targetQty: l.targetQty, note: l.note, targeted: isTargeted, needsTarget: isTargeted && l.targetQty === null, rateLocked: freeGoods.has(l.mechanicId),
        depth: priceOff.has(l.mechanicId) && sku !== undefined && sku.listPrice > 0 ? l.unitRate / sku.listPrice : null
      };
    });
  const total = sum(rows.map((r) => r.plannedSpend));
  const rec = origin === null ? undefined : w.nextCycleRecommendations.find((r) => r.id === origin.recommendationId);
  const sourceLines = origin === null ? [] : w.promotionLines.filter((l) => l.promotionId === origin.sourceId);
  const order = [...new Set(rows.map((r) => r.mechanicId))];
  const groups: MechanicGroup[] = order.map((mechanicId) => {
    const m = w.mechanics.find((x) => x.id === mechanicId);
    const lines = rows.filter((r) => r.mechanicId === mechanicId);
    const spend = sum(lines.map((r) => r.plannedSpend));
    const mix = rec?.proposedMix.find((x) => x.mechanicId === mechanicId);
    const last = origin === null ? null : sum(sourceLines.filter((l) => l.mechanicId === mechanicId).map((l) => l.plannedSpend));
    const change: MechanicGroup["change"] = last === null ? null : last === 0 ? "new" : spend > last ? "more" : spend < last ? "less" : "same";
    return { mechanicId, name: m?.shortName ?? mechanicId, qtyUnit: m?.claimRule.qtyUnit ?? "units", lines, spend, share: total > 0 ? spend / total : 0, planned: mix?.plannedSpend ?? null, reason: mix?.reason ?? null, lastCycle: last, change };
  });
  return { groups, rows, total, plannerTotal: rec === undefined ? null : sum(rec.proposedMix.map((x) => x.plannedSpend)) };
}

function proposalOf(w: BuilderSlice, p: Promotion): ProposalView {
  const partner = w.retailPartners.find((r) => r.id === p.partnerId);
  const env = w.supportEnvelopes.find((e) => e.id === p.envelopeId);
  const sw = p.seasonalWindowId === null ? undefined : w.seasonalWindows.find((s) => s.id === p.seasonalWindowId);
  const person = (id: Id | null | undefined) => w.people.find((x) => x.id === id);
  const principalLead = w.people.find((x) => x.role === "principal" && x.orgId === p.principalId);
  const owner = person(p.ownerId);
  return {
    objective: p.objective,
    successMetric: p.successMetric,
    partnerCommitment: p.partnerCommitment,
    agreedAt: p.proposalAgreedAt,
    parties: [
      { key: "distributor", org: "Crescent Bay Distribution", person: owner?.name ?? p.ownerId, role: owner?.title ?? "Owner" },
      { key: "principal", org: w.principals.find((x) => x.id === p.principalId)?.name ?? p.principalId, person: principalLead?.name ?? "Brand owner", role: principalLead?.title ?? "Brand owner" },
      { key: "retail", org: partner?.name ?? p.partnerId, person: person(partner?.contactId)?.name ?? "Retail partner", role: person(partner?.contactId)?.title ?? "Retail partner" }
    ],
    windowName: sw?.name ?? null,
    windowApprox: sw?.approximate ?? false,
    envelopePeriod: env === undefined ? "" : `${formatDate(env.periodStart)} to ${formatDate(env.periodEnd)}`,
    ownerName: owner?.name ?? p.ownerId
  };
}

function scopeOf(w: BuilderSlice, p: Promotion, lines: LinesView): ScopeView {
  const partner = w.retailPartners.find((r) => r.id === p.partnerId) as RetailPartner;
  const stores = w.stores.filter((s) => p.storeIds.includes(s.id));
  const cityOrder = [...new Set(stores.map((s) => s.city))];
  const cities = cityOrder.map((city) => ({
    city,
    stores: stores
      .filter((s) => s.city === city)
      .map((s) => {
        const display = lines.rows.filter((r) => r.targeted && r.storeId === s.id);
        return {
          id: s.id,
          name: withoutBanner(s.name, partner.name),
          tier: s.tier,
          storeWeeks: display.length === 0 ? null : sum(display.map((r) => r.plannedQty)),
          target: display.find((r) => r.targetQty !== null)?.targetQty ?? null,
          needsTarget: display.some((r) => r.needsTarget)
        };
      })
  }));
  const skuIds = [...new Set(lines.rows.filter((r) => r.skuId !== null).map((r) => r.skuId as Id))];
  const days = Math.round((Date.parse(addDays(p.end, 1)) - Date.parse(p.start)) / 86_400_000);
  return {
    partner,
    tierLabel: TIER_LABEL[partner.tier],
    formatLabel: FORMAT_LABEL[partner.format],
    cities,
    storeCount: stores.length,
    skus: skuIds.map((id) => {
      const s = w.skus.find((x) => x.id === id);
      const mechs = [...new Set(lines.rows.filter((r) => r.skuId === id).map((r) => w.mechanics.find((m) => m.id === r.mechanicId)?.shortName ?? r.mechanicId))];
      return { id, name: shortSkuName(w, id), code: s?.code ?? id, listPrice: s?.listPrice ?? 0, unitCost: s?.unitCost ?? 0, mechanics: mechs };
    }),
    days,
    weeks: Math.round(days / 7)
  };
}

function forecastOf(w: BuilderSlice, p: Promotion, asOf: string, origin: Origin | null): ForecastView {
  const returns = learnReturns(w, p.id, asOf);
  const f = forecastPromotion(w, p.id, { asOf, returns });
  const mech = (id: Id) => w.mechanics.find((m) => m.id === id)?.shortName ?? id;
  const promoName = (id: Id) => w.promotions.find((x) => x.id === id)?.name ?? id;
  const mechanics: ForecastMechanic[] = f.byMechanic.map((m) => {
    const learned = returns.find((r) => r.mechanicId === m.mechanicId);
    return {
      mechanicId: m.mechanicId, name: mech(m.mechanicId), spend: m.spend, casesPerThousand: m.casesPerThousand, source: m.source, sourceLabel: SOURCE_LABEL[m.source],
      noEvidence: m.source === "none", fromNames: [...new Set(learned?.promotionIds ?? [])].map(promoName), rangePct: FORECAST_RANGE[m.source],
      low: m.incremental.low, point: m.incremental.point, high: m.incremental.high
    };
  });
  // "Display 21.35 and Price-off 15.97 from Summer Chill; Free goods 10.94 from Souqline Summer Bulk".
  const bySource = new Map<string, string[]>();
  for (const m of mechanics.filter((x) => !x.noEvidence)) bySource.set(m.fromNames.join(", "), [...(bySource.get(m.fromNames.join(", ")) ?? []), `${m.name} ${formatCases(m.casesPerThousand)}`]);
  const none = mechanics.filter((x) => x.noEvidence).map((x) => x.name);
  const learnedNote = [...[...bySource.entries()].map(([from, parts]) => `${listText(parts)} from ${from}`), ...(none.length > 0 ? [`no evidence for ${listText(none)}`] : [])].join("; ");
  const lyWeeks = f.windowWeeks;
  const whole = (x: number) => formatCases(Math.round(x));
  let lastCycle: ForecastView["lastCycle"] = null;
  if (origin !== null && reviewablePromotionIds(w, asOf).includes(origin.sourceId)) lastCycle = { name: origin.sourceName, roi: upliftReview(w, origin.sourceId).roi };
  return {
    f,
    baselineText: f.baselineSource === "last_year" ? `the same ${lyWeeks} weeks last year` : "the clean run-rate of recent weeks (no history for this window)",
    drivers: [
      { key: "season", label: "Season", value: signedPct(f.drivers.season), note: f.baselineSource === "last_year" ? "Last year's window against the clean run-rate" : "No history for this window: no seasonal lift applied", demo: false },
      { key: "last_cycle", label: "Last cycle", value: signedPct(f.drivers.lastCycle), note: `Incremental cases per AED 1,000 learned from reviews: ${learnedNote}`, demo: false },
      { key: "weather", label: "Weather", value: `×${f.drivers.weather.toFixed(2)}`, note: "No weather feed is connected; the factor is a fixed demo value", demo: true }
    ],
    mechanics,
    figures: {
      baseline: whole(f.baselineUnits),
      incLow: whole(f.incrementalUnits.low),
      incPoint: whole(f.incrementalUnits.point),
      incHigh: whole(f.incrementalUnits.high),
      upliftLow: signedPct(f.upliftPct.low),
      upliftPoint: signedPct(f.upliftPct.point),
      upliftHigh: signedPct(f.upliftPct.high),
      volumeLow: whole(f.volume.low),
      volumePoint: whole(f.volume.point),
      volumeHigh: whole(f.volume.high),
      roi: signedPct(f.roi.point),
      roiLow: signedPct(f.roi.low),
      roiHigh: signedPct(f.roi.high)
    },
    chartMax: chartCeiling(f.volume.high),
    marginPerAed: f.spend > 0 ? f.incrementalMargin.point / f.spend : 0,
    lastCycle
  };
}

function budgetOf(w: BuilderSlice, p: Promotion, asOf: string): BudgetView {
  const thresholds = w.policies[0] === undefined ? undefined : thresholdsFromPolicy(w.policies[0]);
  const position = envelopeWithPlan(p, w.supportEnvelopes, w, thresholds);
  const committedByPlan = position.committingPromotionIds.includes(p.id);
  const policy = w.agentPolicies.find((x) => x.agent === "budget_guardian") ?? defaultAgentPolicy("budget_guardian");
  const candidates = reallocationCandidates(w, p.id, asOf);
  const guardian = budgetGuardian({ position, candidates, policy });
  const partner = (id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  let proposal: BudgetProposal | null = null;
  if (guardian.proposal !== null) {
    const g = guardian.proposal;
    const line = w.promotionLines.find((l) => l.id === g.lineId);
    const src = w.promotions.find((x) => x.id === g.promotionId);
    const effect = reallocationEffect(position, g.amount);
    proposal = {
      lineId: g.lineId, promotionId: g.promotionId, promotionName: src?.name ?? g.promotionId, partnerName: src === undefined ? "" : partner(src.partnerId),
      mechanicName: w.mechanics.find((m) => m.id === line?.mechanicId)?.shortName ?? "", lineNote: line?.note ?? null, lineSpend: line?.plannedSpend ?? 0, amount: g.amount,
      unproven: candidates.find((c) => c.lineId === g.lineId)?.casesPerThousand === null, committedAfter: effect.committedAfter, utilisationAfter: effect.utilisationAfter,
      afterPct: formatPct(effect.utilisationAfter, 1), below: belowPct(effect.utilisationAfter)
    };
  }
  const run = w.agentRuns
    .filter((r) => r.agent === "budget_guardian" && r.recordsTouched.some((t) => t.kind === "promotion" && t.id === p.id))
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  let stored: BudgetView["stored"] = null;
  if (run !== undefined) {
    const lineId = run.recordsTouched.find((t) => t.kind === "promotionLine")?.id ?? null;
    const amount = run.actions.map(amountInText).find((x) => x !== null) ?? null;
    stored = { run, lineId, amount, agrees: proposal !== null && lineId === proposal.lineId && amount === proposal.amount };
  }
  return {
    envelopeName: w.supportEnvelopes.find((e) => e.id === p.envelopeId)?.name ?? p.envelopeId,
    position,
    committedByPlan,
    before: committedByPlan ? position.committed - p.plannedSpend : position.committed,
    after: position.committedWithPreview,
    pct: formatPct(position.utilisationWithPreview),
    tone: position.tone,
    others: w.promotions
      .filter((x) => position.committingPromotionIds.includes(x.id) && x.id !== p.id)
      .sort((a, b) => b.plannedSpend - a.plannedSpend || a.id.localeCompare(b.id))
      .map((x) => ({ id: x.id, name: x.name, partnerName: partner(x.partnerId), spend: x.plannedSpend, status: STATUS_LABEL[x.status] })),
    guardian,
    proposal,
    stored,
    note: w.aiOutputs.find((o) => o.kind === "reallocation_note" && o.recordRef.kind === "promotion" && o.recordRef.id === p.id) ?? null
  };
}

/**
 * Why the authority step applies, from the strictest matched row of the matrix: "AED 610,000 is above AED 500,000, so
 * the General Manager decides". A row bounded by mechanic or account tier says so; no matching row says so too.
 */
export function authorityReason(w: Pick<World, "authorityRules" | "mechanics">, p: Pick<Promotion, "plannedSpend" | "mechanicIds">, a: AuthorityDecision): string {
  // Only an authority step asks why, and it always names its approver (routeAuthority fails safe to the General Manager).
  const who = `the ${a.approverTitle ?? "General Manager"}`;
  if (a.fallback) return `No authority rule matched, so ${who} decides`;
  const rule = w.authorityRules.find((r) => a.matchedRuleIds.includes(r.id) && r.approverLevel === a.requiredLevel);
  if (rule === undefined) return a.label;
  if (rule.mechanicIds.length > 0) {
    const names = rule.mechanicIds.filter((id) => p.mechanicIds.includes(id)).map((id) => w.mechanics.find((m) => m.id === id)?.shortName ?? id);
    return `${listText(names)} in the plan ${names.length === 1 ? "needs" : "need"} at least ${who}`;
  }
  const amount = formatAed(p.plannedSpend);
  const band = rule.maxAmount === null ? `above ${formatAed(Math.max(0, rule.minAmount - 1))}` : `between ${formatAed(rule.minAmount)} and ${formatAed(rule.maxAmount)}`;
  const tier = rule.partnerTiers.length > 0 ? ` at a ${listText(rule.partnerTiers)} account` : "";
  return `${amount} is ${band}${tier}, so ${who} decides`;
}

function reviewOf(w: BuilderSlice, p: Promotion, lines: LinesView, origin: Origin | null): ReviewStepView {
  const bounce = predictBounce(w, p.id);
  const partnerName = w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId;
  const principalName = w.principals.find((x) => x.id === p.principalId)?.name ?? p.principalId;
  const storeName = (id: Id) => w.stores.find((s) => s.id === id)?.name ?? id;
  const missing = (field: string) => bounce.flags.find((f) => f.code === "missing_field" && f.refs[0] === field);
  const checks: CheckRow[] = [];
  const agreement = missing("proposalAgreedAt");
  checks.push(
    agreement !== undefined
      ? { key: "agreement", label: "Three-party agreement not recorded", state: "blocking", detail: `Record the day Crescent Bay, ${principalName} and ${partnerName} agreed the proposal.` }
      : { key: "agreement", label: "Three-party agreement recorded", state: "pass", detail: p.proposalAgreedAt === null ? "" : `Agreed on ${formatDate(p.proposalAgreedAt)}` }
  );
  for (const field of ["objective", "successMetric"] as const) {
    const f = missing(field);
    if (f !== undefined) checks.push({ key: field, label: field === "objective" ? "Objective missing" : "Success metric missing", state: f.severity, detail: f.message });
  }
  if (missing("objective") === undefined && missing("successMetric") === undefined) checks.push({ key: "objective", label: "Objective and success metric set", state: "pass", detail: p.successMetric });
  const withoutTarget = bounce.flags.filter((f) => f.code === "store_without_target");
  const displayStores = new Set(lines.rows.filter((r) => r.targeted).map((r) => r.storeId));
  if (withoutTarget.length === 0) {
    if (displayStores.size > 0) checks.push({ key: "targets", label: "Every display store has a sell-out target", state: "pass", detail: `${displayStores.size} of ${displayStores.size} stores` });
  } else {
    for (const f of withoutTarget) checks.push({ key: `target-${f.refs[0]}`, label: `${storeName(f.refs[0])} has no sell-out target`, state: f.severity, detail: "A display store needs a target in cases before the plan can be approved." });
  }
  const commitment = missing("partnerCommitment");
  checks.push(
    commitment !== undefined
      ? { key: "commitment", label: `${bannerOf(partnerName)}'s slots not committed`, state: commitment.severity, detail: `Record ${partnerName}' commitment (slots or quantities). Advisory: it does not stop the submission.` }
      : { key: "commitment", label: `${bannerOf(partnerName)}'s slots committed`, state: "pass", detail: p.partnerCommitment ?? "" }
  );
  for (const f of bounce.flags.filter((x) => x.code === "missing_field" && (x.refs[0] === "lines" || x.refs[0] === "storeIds"))) checks.push({ key: f.refs[0], label: f.message, state: f.severity, detail: "" });
  const mismatches = bounce.flags.filter((f) => f.code === "mechanic_mismatch");
  if (mismatches.length === 0) checks.push({ key: "mechanics", label: "Every line fits its mechanic", state: "pass", detail: "SKUs, stores and free-goods values match their mechanic's claim rule" });
  else for (const f of mismatches) checks.push({ key: `mismatch-${f.refs[0]}`, label: f.message, state: f.severity, detail: `Line ${f.refs[0]}` });
  const outlier = bounce.flags.find((f) => f.code === "spend_outlier");
  checks.push(outlier !== undefined ? { key: "spend", label: "Spend far from similar promotions", state: outlier.severity, detail: outlier.message } : { key: "spend", label: "No spend outlier flagged", state: "pass", detail: "Compared with decided promotions at this retailer" });

  // A store the draft learned from may have had a target there: offer it as the suggestion, named as such.
  const sourceTargets = origin === null ? [] : w.promotionLines.filter((l) => l.promotionId === origin.sourceId && l.storeId !== null && l.targetQty !== null);
  const targets: TargetFix[] = bounce.storesWithoutTargets.map((storeId) => {
    const s = w.stores.find((x) => x.id === storeId);
    const prior = sourceTargets.find((l) => l.storeId === storeId);
    return {
      storeId,
      storeName: s?.name ?? storeId,
      city: s?.city ?? "",
      tier: s?.tier ?? "",
      lineIds: lines.rows.filter((r) => r.storeId === storeId && r.needsTarget).map((r) => r.id),
      suggestion: prior === undefined || origin === null ? null : { qty: prior.targetQty as number, fromName: origin.sourceName }
    };
  });

  const authority = authorityForPromotion(p, w);
  const submitted = !isEditable(p);
  const person = (pred: (x: BuilderSlice["people"][number]) => boolean) => w.people.find(pred);
  const finance = person((x) => x.role === "finance");
  const approver = person((x) => x.role === "approver" && x.approverLevel === authority.requiredLevel);
  const owner = person((x) => x.id === p.ownerId);
  const at: Record<PromotionStatus, RouteStep["key"] | null> = { draft: "submit", sent_back: "submit", pending_funds: "funds", pending_authority: "authority", approved: "publish", closed: null, rejected: null, withdrawn: null };
  const order: RouteStep["key"][] = ["submit", "funds", ...(authority.next === "authority" ? (["authority"] as const) : []), "publish"];
  const current = at[p.status];
  const stateOf = (k: RouteStep["key"]): RouteStep["state"] => (current === null ? "done" : order.indexOf(k) < order.indexOf(current) ? "done" : k === current ? "current" : "next");
  const route: RouteStep[] = [
    { key: "submit", label: "Submit", person: owner?.name ?? p.ownerId, role: "Trade Marketing", why: `${formatAed(p.plannedSpend)} from ${w.supportEnvelopes.find((e) => e.id === p.envelopeId)?.name ?? p.envelopeId}`, state: stateOf("submit") },
    { key: "funds", label: "Funds approval", person: finance?.name ?? "Commercial Finance", role: "Commercial Finance", why: "Checks the envelope, the Budget Guardian's proposal and the funds risk", state: stateOf("funds") }
  ];
  if (authority.next === "authority") {
    const title = authority.approverTitle ?? "Approver";
    route.push({ key: "authority", label: `Authority approval · level ${authority.requiredLevel}`, person: approver?.name ?? title, role: title, why: authorityReason(w, p, authority), state: stateOf("authority") });
  }
  route.push({ key: "publish", label: "Publish", person: `Trade terms to ${partnerName}`, role: "Retail partner", why: "The plan is locked and the retailer confirms its slots and store quantities", state: stateOf("publish") });

  const blocking = bounce.flags.filter((f) => f.severity === "blocking").length;
  return {
    bounce,
    checks,
    blocking,
    advisory: bounce.flags.length - blocking,
    targets,
    agreementMissing: agreement !== undefined,
    commitmentMissing: commitment !== undefined,
    authority,
    route,
    canSubmit: !submitted && !bounce.willBounce && p.plannedSpend > 0,
    submitted
  };
}

export function builderView(w: BuilderSlice, promotionId: Id, asOf: string): BuilderView | null {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) return null;
  const origin = originOf(w, p);
  const lines = linesOf(w, p, origin);
  const forecast = forecastOf(w, p, asOf, origin);
  const budget = budgetOf(w, p, asOf);
  const review = reviewOf(w, p, lines, origin);
  const proposal = proposalOf(w, p);
  const scope = scopeOf(w, p, lines);
  const steps: StepState[] = BUILDER_STEPS.map((s) => {
    switch (s.key) {
      // The summary rail carries the figures; each step says where it stands.
      case "proposal":
        return { ...s, summary: p.proposalAgreedAt === null ? "Agreement not recorded" : `Agreed ${formatDate(p.proposalAgreedAt)}`, attention: review.agreementMissing };
      case "scope":
        return { ...s, summary: `${scope.storeCount} stores · ${scope.skus.length} SKUs`, attention: false };
      case "lines":
        return { ...s, summary: `${lines.groups.length} mechanics · ${lines.rows.length} lines`, attention: false };
      case "forecast":
        return { ...s, summary: `Baseline ${forecast.figures.baseline} cases`, attention: false };
      case "budget":
        return { ...s, summary: budget.guardian.action === "hold" ? "Held by the Guardian" : budget.guardian.action === "warn" ? "Guardian warns" : "Within the envelope", attention: budget.guardian.action !== "none" };
      case "review":
        return { ...s, summary: review.submitted ? STATUS_LABEL[p.status] : review.blocking > 0 ? `${review.blocking} to fix` : "Ready to submit", attention: !review.submitted && review.blocking > 0 };
    }
  });
  return {
    promotion: p,
    editable: isEditable(p),
    statusLabel: STATUS_LABEL[p.status],
    brandName: w.brands.find((b) => b.id === p.brandId)?.name ?? p.brandId,
    partnerName: w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId,
    principalName: w.principals.find((x) => x.id === p.principalId)?.name ?? p.principalId,
    envelopeName: budget.envelopeName,
    origin,
    proposal,
    scope,
    lines,
    forecast,
    budget,
    review,
    steps
  };
}
