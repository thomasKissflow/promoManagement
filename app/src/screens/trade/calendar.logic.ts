// Trade Marketing's promotion calendar (EXPERIENCE §2, §4.3): promotions as bars by retailer or brand owner, seasonal
// windows shaded, and overlap warnings computed by rules (AI-CATALOGUE §1: "deliberately not AI"). Nothing here is
// stored: every warning is re-derived from the promotions, their lines and the catalogue at render time.
import type { Id, Promotion, PromotionStage, PromotionStatus, SeasonalWindow, World } from "@/domain/types";
import { formatDate } from "@/lib/format";
import { addDays, DAY_MS } from "@/lib/time";

export const CALENDAR_KEYS = ["promotions", "promotionLines", "skus", "brands", "categories", "retailPartners", "principals", "seasonalWindows"] as const;
export type CalendarSlice = Pick<World, (typeof CALENDAR_KEYS)[number]>;

/** Months shown at once, and how far "Earlier" / "Later" move the view. */
export const CALENDAR_SPAN_MONTHS = 9;
export const CALENDAR_STEP_MONTHS = 3;
/** The view opens this many months before the current one, so the promotions just closed stay in sight. */
export const CALENDAR_LEAD_MONTHS = 2;

export type CalendarGroup = "retailer" | "principal";

/** A rejected or withdrawn plan is off the calendar (the same rule as the summary's stage counts, 2B M6). */
export function onCalendar(p: Pick<Promotion, "status">): boolean {
  return p.status !== "rejected" && p.status !== "withdrawn";
}

/** Five phases for the bar colour: the 10 stages are too many hues for one chart (dataviz: ≤ 5 categories). */
export type Phase = "planning" | "approval" | "scheduled" | "in_market" | "after";
export const PHASES: readonly Phase[] = ["planning", "approval", "scheduled", "in_market", "after"];
export const PHASE_OF_STAGE: Record<PromotionStage, Phase> = {
  proposal: "planning",
  budget: "planning",
  build: "planning",
  approve: "approval",
  publish: "scheduled",
  readiness: "scheduled",
  execute: "in_market",
  claim: "after",
  settle: "after",
  review: "after",
  closed: "after"
};
export const PHASE_LABEL: Record<Phase, string> = { planning: "Planning", approval: "In approval", scheduled: "Scheduled", in_market: "In market", after: "Claim to review" };

export const STATUS_LABEL: Record<PromotionStatus, string> = {
  draft: "Draft",
  pending_funds: "Awaiting funds",
  pending_authority: "Awaiting authority",
  sent_back: "Sent back",
  approved: "Approved",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  closed: "Closed"
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Whole days from a to b; both are Dubai midnights in canonical form, so the difference is exact. */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);
}

/** Inclusive-day overlap of two windows (ends are the last day, stored as 00:00), or null when they do not meet. */
export function windowOverlap(a: Pick<Promotion, "start" | "end">, b: Pick<Promotion, "start" | "end">): { start: string; end: string; days: number } | null {
  const start = a.start > b.start ? a.start : b.start;
  const end = a.end < b.end ? a.end : b.end;
  if (start > end) return null;
  return { start, end, days: daysBetween(start, end) + 1 };
}

/** A window in short form, the year said once when both ends share it: "8 Feb to 9 Mar 2027", "10 Dec 2026 to 1 Jan 2027". */
export function windowLabel(start: string, end: string): string {
  const [ds, ms, ys] = formatDate(start).split(" ");
  const e = formatDate(end);
  return ys === e.split(" ")[2] ? `${ds} ${ms} to ${e}` : `${formatDate(start)} to ${e}`;
}

export interface CalendarMonth {
  key: string;
  /** "Jul"; the year is added on January and on the first month shown. */
  label: string;
  start: number;
  width: number;
}

export interface CalendarRange {
  /** First day shown, Dubai midnight. */
  start: string;
  /** The day after the last day shown. */
  endExclusive: string;
  days: number;
  months: CalendarMonth[];
  /** e.g. "Jul 2026 to Mar 2027". */
  label: string;
}

const monthStart = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-01T00:00:00+04:00`;
function addMonths(y: number, m: number, k: number): [number, number] {
  const idx = y * 12 + (m - 1) + k;
  return [Math.floor(idx / 12), (idx % 12) + 1];
}

/** The months in view: CALENDAR_LEAD_MONTHS before asOf's month, moved by `shift` months, CALENDAR_SPAN_MONTHS long. */
export function calendarRange(asOf: string, shift = 0, span = CALENDAR_SPAN_MONTHS): CalendarRange {
  const [y0, m0] = addMonths(Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7)), shift - CALENDAR_LEAD_MONTHS);
  const [yEnd, mEnd] = addMonths(y0, m0, span);
  const start = monthStart(y0, m0);
  const endExclusive = monthStart(yEnd, mEnd);
  const days = daysBetween(start, endExclusive);
  const months: CalendarMonth[] = [];
  for (let i = 0; i < span; i++) {
    const [y, m] = addMonths(y0, m0, i);
    const [yn, mn] = addMonths(y, m, 1);
    const from = daysBetween(start, monthStart(y, m));
    const len = daysBetween(monthStart(y, m), monthStart(yn, mn));
    months.push({ key: `${y}-${String(m).padStart(2, "0")}`, label: i === 0 || m === 1 ? `${MONTHS[m - 1]} ${y}` : MONTHS[m - 1], start: from / days, width: len / days });
  }
  const [yl, ml] = addMonths(y0, m0, span - 1);
  return { start, endExclusive, days, months, label: `${MONTHS[m0 - 1]} ${y0} to ${MONTHS[ml - 1]} ${yl}` };
}

/** Where a window sits on the track (shares 0–1), clipped to the view; null when it is outside the view. */
export function trackSpan(range: CalendarRange, start: string, end: string): { start: number; width: number; clippedStart: boolean; clippedEnd: boolean } | null {
  const from = daysBetween(range.start, start);
  const to = daysBetween(range.start, addDays(end, 1));
  if (to <= 0 || from >= range.days) return null;
  const a = Math.max(0, from);
  const b = Math.min(range.days, to);
  return { start: a / range.days, width: (b - a) / range.days, clippedStart: from < 0, clippedEnd: to > range.days };
}

// ── Rules ────────────────────────────────────────────────────────────────────────────────────────────────────────

export type WarningKind = "cannibalisation" | "channel";
export type WarningTiming = "ended" | "now" | "upcoming";

export const WARNING_RULE: Record<WarningKind, { title: string; rule: string }> = {
  cannibalisation: { title: "Cannibalisation risk", rule: "Same retailer, same category, overlapping windows" },
  channel: { title: "Channel overlap", rule: "The same SKUs on promotion at two retailers in overlapping windows" }
};

export interface CalendarWarning {
  id: string;
  kind: WarningKind;
  promotionIds: [Id, Id];
  names: [string, string];
  partnerNames: string[];
  /** The shared category (cannibalisation), e.g. "Snacks". */
  categoryName: string | null;
  /** SKUs both promotions discount or support. */
  sharedSkuNames: string[];
  overlapStart: string;
  overlapEnd: string;
  days: number;
  timing: WarningTiming;
  /** The rule's finding in one sentence (a template over counts, not AI). */
  text: string;
}

/**
 * The retailer's category for a promotion: the parent of its brand's category (Juices → Beverages), the level a
 * category buyer manages and the one the uplift engine draws its control SKUs from.
 */
export function promotionCategoryId(w: Pick<World, "brands" | "categories">, p: Pick<Promotion, "brandId">): Id | null {
  const leaf = w.brands.find((b) => b.id === p.brandId)?.categoryId ?? null;
  if (leaf === null) return null;
  return w.categories.find((c) => c.id === leaf)?.parentId ?? leaf;
}

function timingOf(start: string, end: string, asOf: string): WarningTiming {
  if (asOf >= addDays(end, 1)) return "ended";
  if (asOf >= start) return "now";
  return "upcoming";
}

const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

/**
 * Every pair of calendar promotions a rule flags. Cannibalisation: same retailer and category with overlapping windows.
 * Channel overlap: at different retailers, sharing a promoted SKU, with overlapping windows. Upcoming and live
 * warnings come first (soonest first), then ended ones (most recent first).
 */
export function overlapWarnings(w: CalendarSlice, asOf: string): CalendarWarning[] {
  const promos = w.promotions.filter(onCalendar).sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  const partner = (id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  const skuName = (id: Id) => w.skus.find((s) => s.id === id)?.name ?? id;
  const skusOf = new Map(promos.map((p) => [p.id, new Set(w.promotionLines.filter((l) => l.promotionId === p.id && l.skuId !== null).map((l) => l.skuId as Id))]));
  const out: CalendarWarning[] = [];
  for (let i = 0; i < promos.length; i++) {
    for (let j = i + 1; j < promos.length; j++) {
      const a = promos[i];
      const b = promos[j];
      const o = windowOverlap(a, b);
      if (o === null) continue;
      const shared = [...(skusOf.get(a.id) ?? [])].filter((s) => skusOf.get(b.id)?.has(s)).sort();
      const sharedSkuNames = shared.map(skuName);
      const base = { promotionIds: [a.id, b.id] as [Id, Id], names: [a.name, b.name] as [string, string], sharedSkuNames, overlapStart: o.start, overlapEnd: o.end, days: o.days, timing: timingOf(o.start, o.end, asOf) };
      if (a.partnerId === b.partnerId) {
        const cat = promotionCategoryId(w, a);
        if (cat === null || cat !== promotionCategoryId(w, b)) continue;
        const categoryName = w.categories.find((c) => c.id === cat)?.name ?? cat;
        const skuNote = shared.length > 0 ? `, ${plural(shared.length, "SKU", "SKUs")} in both` : "";
        out.push({
          ...base,
          id: `cannibalisation:${a.id}:${b.id}`,
          kind: "cannibalisation",
          partnerNames: [partner(a.partnerId)],
          categoryName,
          text: `Both promote ${categoryName.toLowerCase()} at ${partner(a.partnerId)} for ${plural(o.days, "day", "days")}${skuNote}: shoppers buy one instead of both.`
        });
      } else if (shared.length > 0) {
        const first = sharedSkuNames[0];
        const more = shared.length > 1 ? ` and ${plural(shared.length - 1, "more SKU", "more SKUs")} are` : " is";
        out.push({
          ...base,
          id: `channel:${a.id}:${b.id}`,
          kind: "channel",
          partnerNames: [partner(a.partnerId), partner(b.partnerId)],
          categoryName: null,
          text: `${first}${more} on promotion at ${partner(a.partnerId)} and ${partner(b.partnerId)} at the same time for ${plural(o.days, "day", "days")}: each retailer sees the other's price, and discounted stock can move between them.`
        });
      }
    }
  }
  const rank = (x: CalendarWarning) => (x.timing === "ended" ? 1 : 0);
  return out.sort((x, y) => rank(x) - rank(y) || (rank(x) === 0 ? x.overlapStart.localeCompare(y.overlapStart) : y.overlapStart.localeCompare(x.overlapStart)) || x.id.localeCompare(y.id));
}

// ── The view ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface CalendarRow {
  id: Id;
  name: string;
  /** The other party: the brand when grouped by retailer, the retailer when grouped by brand owner. */
  subtitle: string;
  stage: PromotionStage;
  status: PromotionStatus;
  statusLabel: string;
  phase: Phase;
  start: string;
  end: string;
  span: NonNullable<ReturnType<typeof trackSpan>>;
  /** Warnings (not yet ended) this promotion is part of. */
  warnings: number;
}

export interface CalendarLane {
  id: Id;
  name: string;
  rows: CalendarRow[];
}

export interface CalendarBand {
  window: SeasonalWindow;
  span: NonNullable<ReturnType<typeof trackSpan>>;
}

export interface CalendarView {
  range: CalendarRange;
  group: CalendarGroup;
  lanes: CalendarLane[];
  bands: CalendarBand[];
  /** Today's position on the track, or null when today is outside the view. */
  today: number | null;
  inView: number;
  /** Calendar promotions outside the months shown. */
  outOfView: number;
  warnings: CalendarWarning[];
  /** Phases present in the view, for the legend. */
  phases: Phase[];
  counts: { total: number; retailers: number; principals: number; inMarket: number; openWarnings: number };
}

export function calendarView(w: CalendarSlice, asOf: string, opts: { group?: CalendarGroup; shift?: number } = {}): CalendarView {
  const group = opts.group ?? "retailer";
  const range = calendarRange(asOf, opts.shift ?? 0);
  const promos = w.promotions.filter(onCalendar);
  const warnings = overlapWarnings(w, asOf);
  const open = warnings.filter((x) => x.timing !== "ended");
  const brand = (id: Id) => w.brands.find((b) => b.id === id)?.name ?? id;
  const partner = (id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  const laneSource = group === "retailer" ? w.retailPartners.map((r) => ({ id: r.id, name: r.name })) : w.principals.map((p) => ({ id: p.id, name: p.name }));
  const rows: Array<CalendarRow & { lane: Id }> = [];
  for (const p of promos) {
    const span = trackSpan(range, p.start, p.end);
    if (span === null) continue;
    rows.push({
      lane: group === "retailer" ? p.partnerId : p.principalId,
      id: p.id,
      name: p.name,
      subtitle: group === "retailer" ? brand(p.brandId) : partner(p.partnerId),
      stage: p.stage,
      status: p.status,
      statusLabel: STATUS_LABEL[p.status],
      phase: PHASE_OF_STAGE[p.stage],
      start: p.start,
      end: p.end,
      span,
      warnings: open.filter((x) => x.promotionIds.includes(p.id)).length
    });
  }
  const lanes = laneSource
    .map((l) => ({ ...l, rows: rows.filter((r) => r.lane === l.id).sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id)).map(({ lane: _lane, ...r }) => r) }))
    .filter((l) => l.rows.length > 0);
  const bands = w.seasonalWindows
    .map((sw) => ({ window: sw, span: trackSpan(range, sw.start, sw.end) }))
    .filter((b): b is CalendarBand => b.span !== null)
    .sort((a, b) => a.window.start.localeCompare(b.window.start));
  const todayDay = `${asOf.slice(0, 10)}T00:00:00+04:00`;
  const todaySpan = trackSpan(range, todayDay, todayDay);
  const inWindow = (p: Promotion) => p.status === "approved" && p.start <= asOf && asOf < addDays(p.end, 1);
  return {
    range,
    group,
    lanes,
    bands,
    today: todaySpan === null ? null : todaySpan.start + ((Date.parse(asOf) - Date.parse(todayDay)) / DAY_MS) * todaySpan.width,
    inView: rows.length,
    outOfView: promos.length - rows.length,
    warnings,
    phases: PHASES.filter((ph) => rows.some((r) => r.phase === ph)),
    counts: { total: promos.length, retailers: new Set(promos.map((p) => p.partnerId)).size, principals: new Set(promos.map((p) => p.principalId)).size, inMarket: promos.filter(inWindow).length, openWarnings: open.length }
  };
}
