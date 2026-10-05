// The copilot's tools (F11, Phase 10): typed functions over the current World and the 2C engines. Code computes every
// figure here; the model only picks a tool and phrases what it returns (D12, D18: code computes, AI explains). Each
// result carries its figures as display strings, a Rules summary (the answer when AI is off), an optional bar series
// for the in-house charts, the records it came from and at most two safe actions. Pure: world and context in.
import { envelopePosition, exceptionQueue, forecastPromotion, isTradeActivity, overClaimsByPartner, reviewablePromotionIds, upliftReview } from "@/domain/engines";
import { AGENTS, AGENT_KEYS, type AgentKey, type Id, type RoleKey, type World } from "@/domain/types";
import { pagePath, ROLES } from "@/app/roles";
import { ROLE_PERSON } from "@/app/identity";
import { formatAed, formatDate, formatPct, relativeTime } from "@/lib/format";
import { DAY_MS, toDubaiIso } from "@/lib/time";
import type { SummaryScope } from "@/services/contracts";
import type { BarDatum } from "@/ui/charts/BarList";
import { claimRecordView } from "../claims/claimRecord.logic";
import { OPEN_DISPUTE } from "../claims/desk.logic";
import { draftDispute } from "../claims/dispute.logic";
import { overnightWork } from "../shared/agentActivity.logic";
import { DISPUTE_STATUS_LABEL } from "../shared/labels";
import { recordHref, type LinkedKind } from "../shared/links";
import { mechanicReturns, returnsHeadline } from "../shared/returns.logic";
import { slaClock } from "../shared/sla";
import { statusLabelOf } from "../trade/calendar.logic";

export const COPILOT_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "settlements", "creditNotes", "disputes",
  "matchResults", "scorecards", "skus", "categories", "supportEnvelopes", "principals", "retailPartners", "agentRuns", "aiOutputs", "stores", "storeVisits", "people",
  "stageMap", "disputeRoutes", "brands"
] as const;
export type CopilotSlice = Pick<World, (typeof COPILOT_KEYS)[number]>;

export interface ToolContext {
  role: RoleKey;
  /** The engines' asOf (moves with the presenter's fast-forward). */
  asOf: string;
  /** Un-forwarded now: trailing windows and overnight agent work (M9/D70). */
  realAsOf: string;
  /** External roles see only their organisation's records (scopeFor). */
  scope: SummaryScope;
}

export type ToolName =
  | "over_claims_by_partner"
  | "envelope_position"
  | "exception_queue"
  | "promotion_summary"
  | "claim_status"
  | "disputes_due"
  | "agent_runs"
  | "top_mechanics_by_return";

export interface SourceRef {
  kind: LinkedKind | "envelope" | "agent";
  id: string;
  label: string;
  /** Where the chip opens (recordPath for records); null when this role has no page for it. */
  href: string | null;
}

export type CopilotAction =
  | { kind: "open"; id: string; label: string; confirm: string; href: string }
  | { kind: "draft_dispute"; id: string; label: string; confirm: string; href: string; claimId: string; lineIds: string[]; amount: number };

export interface ToolChart {
  label: string;
  data: BarDatum[];
  emphasisKey?: string;
}

export interface ToolResult {
  tool: ToolName;
  /** The arguments as the tool resolved them (defaults filled in). */
  args: Record<string, string | number>;
  ok: boolean;
  title: string;
  /** Rules: the answer in code-written sentences. Shown when AI is off; the model may rephrase it. */
  summary: string[];
  /** What the model reads: every figure as the display string the screen shows. */
  data: Record<string, unknown>;
  chart: ToolChart | null;
  sources: SourceRef[];
  /** At most two, and only safe ones: open a record, or pre-fill Draft dispute for a person to review and send. */
  actions: CopilotAction[];
}

type Args = Record<string, unknown>;

// ── Gemini function declarations (OpenAPI subset) ─────────────────────────────────────────────────────────────
const S = (description: string, extra: Record<string, unknown> = {}) => ({ type: "STRING", description, ...extra });

export const TOOL_DECLARATIONS = [
  {
    name: "over_claims_by_partner",
    description: "Over-claims caught per retail partner (retailer): value challenged on decided claim lines (disputed, recovered, written off) plus value at risk on lines awaiting a decision. Ranked, largest first. Use for 'which retailer over-claimed most'.",
    parameters: { type: "OBJECT", properties: { period: S("last_90_days (also 'this quarter' or 'recently') or all_time. Default last_90_days.", { enum: ["last_90_days", "all_time"] }) } }
  },
  {
    name: "envelope_position",
    description: "Support envelope position (cap, committed, claimed, settled, available, share committed) by brand owner (principal) or one envelope. With no argument, every envelope the user may see.",
    parameters: { type: "OBJECT", properties: { brandOwner: S("A brand owner (principal) name, for example Halden Beverages."), envelope: S("An envelope id or name.") } }
  },
  {
    name: "exception_queue",
    description: "Claim lines awaiting a decision that the Straight-Through Settler would not clear for posting, ranked by value at risk, with the reasons code found."
  },
  {
    name: "promotion_summary",
    description: "One promotion: plan (partner, window, planned spend, mechanics), status and lifecycle stage, and the measured uplift once reviewed or else the forecast range.",
    parameters: { type: "OBJECT", properties: { promotion: S("The promotion id (PRM-…) or part of its name.") }, required: ["promotion"] }
  },
  {
    name: "claim_status",
    description: "Where a retailer's claim (deduction note) stands: claimed, accepted, settled, disputed, recovered and undecided, line by line. With no claim, the open claims.",
    parameters: { type: "OBJECT", properties: { claim: S("The claim or deduction note id, for example DN-PG-2291.") } }
  },
  {
    name: "disputes_due",
    description: "Open disputes ordered by when the reply is due (SLA), with amounts.",
    parameters: { type: "OBJECT", properties: { withinDays: { type: "INTEGER", description: "Only disputes due within this many days (overdue included). Omit for every open dispute." } } }
  },
  {
    name: "agent_runs",
    description: "What the agents did: overnight (since 18:00 yesterday) or the last 7 days, optionally for one agent. Runs per agent, outcomes and the latest notes.",
    parameters: {
      type: "OBJECT",
      properties: { window: S("overnight or last_7_days. Default overnight.", { enum: ["overnight", "last_7_days"] }), agent: S(`One agent: ${AGENT_KEYS.map((k) => AGENTS[k].name).join(", ")}.`) }
    }
  },
  {
    name: "top_mechanics_by_return",
    description: "Mechanics ranked by return across reviewed promotions: incremental cases per AED 1,000 (the headline measure) and margin-based ROI, which may be negative.",
    parameters: { type: "OBJECT", properties: { limit: { type: "INTEGER", description: "How many mechanics, 1 to 10. Default 5." } } }
  }
] as const;

export const TOOL_NAMES = TOOL_DECLARATIONS.map((d) => d.name) as readonly ToolName[];
export const isToolName = (x: unknown): x is ToolName => typeof x === "string" && (TOOL_NAMES as readonly string[]).includes(x);

// ── Scope: an external role's copilot reads only its organisation's records ───────────────────────────────────
export function scopeWorld<W extends CopilotSlice>(w: W, scope: SummaryScope): W {
  if (scope.partnerId === undefined && scope.principalId === undefined) return w;
  const keepPromo = (p: { partnerId: Id; principalId: Id }) => (scope.partnerId === undefined || p.partnerId === scope.partnerId) && (scope.principalId === undefined || p.principalId === scope.principalId);
  const promotions = w.promotions.filter(keepPromo);
  const promoIds = new Set(promotions.map((p) => p.id));
  const claims = w.claims.filter(keepPromo);
  const claimIds = new Set(claims.map((c) => c.id));
  return {
    ...w,
    promotions,
    promotionLines: w.promotionLines.filter((l) => promoIds.has(l.promotionId)),
    claims,
    claimLines: w.claimLines.filter((l) => claimIds.has(l.claimId)),
    settlements: w.settlements.filter((s) => s.claimId !== null && claimIds.has(s.claimId)),
    disputes: w.disputes.filter((d) => (d.claimId !== null && claimIds.has(d.claimId)) || (scope.principalId !== undefined && d.principalId === scope.principalId && d.claimLineId === null)),
    supportEnvelopes: scope.principalId === undefined ? [] : w.supportEnvelopes.filter((e) => e.principalId === scope.principalId),
    retailPartners: scope.partnerId === undefined ? w.retailPartners : w.retailPartners.filter((p) => p.id === scope.partnerId),
    agentRuns: []
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────────────────────────────────────
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const joinAnd = (xs: readonly string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const lc = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const str = (a: Args, k: string): string | undefined => (typeof a[k] === "string" && (a[k] as string).trim() !== "" ? (a[k] as string).trim() : undefined);
function int(a: Args, k: string, min: number, max: number): number | undefined {
  const v = typeof a[k] === "number" ? a[k] : typeof a[k] === "string" ? Number(a[k]) : NaN;
  return Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v as number))) : undefined;
}
const cases = (x: number) => `${Math.round(x).toLocaleString("en-US")} cases`;
const pageHref = (role: RoleKey, slug: string) => (ROLES[role].nav.some((p) => p.slug === slug) ? pagePath(role, slug) : null);
const claimSource = (role: RoleKey, id: string, label = id): SourceRef => ({ kind: "claim", id, label, href: recordHref(role, "claim", id) });
const promoSource = (role: RoleKey, id: string, label: string): SourceRef => ({ kind: "promotion", id, label, href: recordHref(role, "promotion", id) });

function openAction(src: SourceRef, what: string): CopilotAction[] {
  if (src.href === null) return [];
  return [{ kind: "open", id: `open-${src.id}`, label: `Open ${src.label}`, confirm: `Open ${what} ${src.id}? Ask stays open beside it.`, href: src.href }];
}

/** Pre-fills Draft dispute on the claim record (Claims Analyst only). Code picks the lines and amounts; a person sends. */
function disputeAction(w: CopilotSlice, ctx: ToolContext, claimId: string, onlyLineIds?: readonly string[]): CopilotAction[] {
  if (ctx.role !== "claims") return [];
  const me = w.people.find((p) => p.id === ROLE_PERSON.claims);
  const draft = me === undefined ? null : draftDispute(w, claimId, ctx.asOf, { name: me.name, title: me.title });
  const items = (draft?.items ?? []).filter((x) => onlyLineIds === undefined || onlyLineIds.includes(x.lineId));
  const href = recordHref("claims", "claim", claimId);
  if (items.length === 0 || href === null) return [];
  const amount = sum(items.map((x) => x.amount));
  const lines = items.map((x) => String(x.lineNo));
  return [
    {
      kind: "draft_dispute",
      id: `dispute-${claimId}`,
      label: `Draft a dispute for ${items.length === 1 ? "line" : "lines"} ${joinAnd(lines)}`,
      confirm: `Open Draft dispute on ${claimId} with ${items.length === 1 ? "line" : "lines"} ${joinAnd(lines)} picked (${formatAed(amount, { fils: true })})? Nothing is sent: you review the letter and send it yourself.`,
      href: `${href}?draft=${items.map((x) => encodeURIComponent(x.lineId)).join(",")}`,
      claimId,
      lineIds: items.map((x) => x.lineId),
      amount
    }
  ];
}

function refused(tool: ToolName, args: ToolResult["args"], title: string, message: string, extra: Record<string, unknown> = {}): ToolResult {
  return { tool, args, ok: false, title, summary: [message], data: { error: message, ...extra }, chart: null, sources: [], actions: [] };
}

// ── The eight tools ───────────────────────────────────────────────────────────────────────────────────────────
function overClaims(w: CopilotSlice, ctx: ToolContext, a: Args): ToolResult {
  const period = str(a, "period") === "all_time" ? "all_time" : "last_90_days";
  const from = period === "last_90_days" ? toDubaiIso(Date.parse(ctx.realAsOf) - 90 * DAY_MS) : undefined;
  const to = ctx.realAsOf;
  const label = period === "last_90_days" ? "last 90 days" : "all time";
  const title = `Over-claimed by retailer, ${label}`;
  // The same computation as the cockpit's list (cockpit.logic): the engine per partner, then the partner's largest claim.
  const queue = new Map(exceptionQueue(w).map((x) => [x.claimLineId, x.valueAtRisk]));
  const claimOver = (claimId: Id) => sum(w.claimLines.filter((l) => l.claimId === claimId).map((l) => l.disputedAmount + l.recoveredAmount + l.writtenOffAmount + (queue.get(l.id) ?? 0)));
  const rows = overClaimsByPartner(w, { from, to })
    .filter((x) => x.amount > 0)
    .map((x) => {
      const top = w.claims
        .filter((c) => c.partnerId === x.partnerId && c.status !== "void" && (from === undefined || c.receivedAt >= from) && c.receivedAt <= to)
        .map((c) => ({ id: c.id, amount: claimOver(c.id) }))
        .sort((p, q) => q.amount - p.amount)[0];
      return { partnerId: x.partnerId, name: w.retailPartners.find((p) => p.id === x.partnerId)?.name ?? x.partnerId, amount: x.amount, topClaimId: top !== undefined && top.amount > 0 ? top.id : null };
    });
  const args = { period };
  if (rows.length === 0) return { ...refused("over_claims_by_partner", args, title, `No over-claims in the ${label}.`), ok: true };
  const sources = rows.flatMap((r) => (r.topClaimId === null ? [] : [claimSource(ctx.role, r.topClaimId, `${r.topClaimId} · ${r.name}`)]));
  const [first, ...rest] = rows;
  return {
    tool: "over_claims_by_partner",
    args,
    ok: true,
    title,
    summary: [
      `${first.name} over-claimed most in the ${label}: ${formatAed(first.amount)}${rest.length > 0 ? `, then ${joinAnd(rest.map((r) => `${r.name} ${formatAed(r.amount)}`))}` : ""}.`,
      ...(first.topClaimId !== null ? [`The largest part is on ${first.topClaimId}.`] : [])
    ],
    data: {
      period: label,
      definition: "value challenged on decided lines (disputed, recovered, written off) plus value at risk on lines awaiting a decision",
      partners: rows.map((r, i) => ({ rank: i + 1, retailer: r.name, overClaimed: formatAed(r.amount), largestClaim: r.topClaimId })),
      retailers: rows.length,
      total: formatAed(sum(rows.map((r) => r.amount)))
    },
    chart: {
      label: title,
      emphasisKey: first.partnerId,
      data: rows.map((r) => ({ key: r.partnerId, label: r.name, value: r.amount, display: formatAed(r.amount), note: r.topClaimId !== null ? `Largest: ${r.topClaimId}` : undefined, to: r.topClaimId === null ? undefined : (recordHref(ctx.role, "claim", r.topClaimId) ?? undefined) }))
    },
    sources,
    actions: sources[0] === undefined ? [] : openAction(sources[0], "claim")
  };
}

const TONE_WORDS = { normal: "within its limits", attention: "near its cap", critical: "above the hold share" } as const;

function envelopes(w: CopilotSlice, ctx: ToolContext, a: Args): ToolResult {
  const owner = str(a, "brandOwner");
  const env = str(a, "envelope");
  const args = { ...(owner !== undefined ? { brandOwner: owner } : {}), ...(env !== undefined ? { envelope: env } : {}) };
  const title = "Envelope position";
  const principals = owner === undefined ? w.principals : w.principals.filter((p) => lc(p.name).includes(lc(owner)) || lc(owner).includes(lc(p.name)) || p.id === owner);
  const list = w.supportEnvelopes
    .filter((e) => principals.some((p) => p.id === e.principalId))
    .filter((e) => env === undefined || e.id === env || lc(e.name).includes(lc(env)))
    .sort((x, y) => x.principalId.localeCompare(y.principalId) || x.periodStart.localeCompare(y.periodStart));
  if (list.length === 0)
    return refused("envelope_position", args, title, w.supportEnvelopes.length === 0 ? "No support envelopes are visible to this role." : "No envelope matches that. Brand owners with envelopes: " + joinAnd(w.principals.filter((p) => w.supportEnvelopes.some((e) => e.principalId === p.id)).map((p) => p.name)) + ".");
  const rows = list.map((e) => {
    const pos = envelopePosition(e, w);
    const principal = w.principals.find((p) => p.id === e.principalId)?.name ?? e.principalId;
    return { e, pos, principal };
  });
  const fullest = [...rows].sort((x, y) => y.pos.utilisation - x.pos.utilisation)[0];
  const href = pageHref(ctx.role, ctx.role === "principal" ? "overview" : ctx.role === "executive" ? "cockpit" : "funds") ?? pageHref(ctx.role, "envelopes");
  return {
    tool: "envelope_position",
    args,
    ok: true,
    title: owner !== undefined && principals.length === 1 ? `Envelope position, ${principals[0].name}` : title,
    summary: [
      ...rows.slice(0, 3).map((r) => `${r.e.name}: ${formatPct(r.pos.utilisation, 1)} committed, ${formatAed(r.pos.available)} available of ${formatAed(r.pos.cap)}.`),
      ...(rows.length > 3 ? [`${rows.length} envelopes in all; the fullest is ${fullest.e.name} at ${formatPct(fullest.pos.utilisation, 1)} committed.`] : [])
    ],
    data: {
      envelopes: rows.map((r) => ({
        envelope: r.e.name,
        id: r.e.id,
        brandOwner: r.principal,
        cap: formatAed(r.pos.cap),
        committed: formatAed(r.pos.committed),
        claimed: formatAed(r.pos.claimed),
        settled: formatAed(r.pos.settled),
        available: formatAed(r.pos.available),
        committedShare: formatPct(r.pos.utilisation, 1),
        position: TONE_WORDS[r.pos.tone]
      })),
      fullest: fullest.e.name
    },
    chart: {
      label: "Committed share of each envelope's cap",
      emphasisKey: fullest.e.id,
      data: rows.map((r) => ({ key: r.e.id, label: r.e.name, value: Math.max(0, r.pos.utilisation), display: `${formatPct(r.pos.utilisation, 1)} committed`, note: `${formatAed(r.pos.available)} available of ${formatAed(r.pos.cap)}`, to: href ?? undefined }))
    },
    sources: rows.slice(0, 4).map((r) => ({ kind: "envelope" as const, id: r.e.id, label: r.e.name, href })),
    actions: []
  };
}

function exceptions(w: CopilotSlice, ctx: ToolContext): ToolResult {
  const queue = exceptionQueue(w);
  const title = "Exception queue by value at risk";
  const partner = (id: Id) => w.retailPartners.find((p) => p.id === id)?.name ?? id;
  if (queue.length === 0) return { ...refused("exception_queue", {}, title, "The exception queue is empty: every line awaiting a decision would settle straight through."), ok: true };
  const total = sum(queue.map((x) => x.valueAtRisk));
  const top = queue.slice(0, 8);
  const claimIds = [...new Set(top.map((x) => x.claimId))];
  const sources = claimIds.slice(0, 4).map((id) => claimSource(ctx.role, id, `${id} · ${partner(w.claims.find((c) => c.id === id)?.partnerId ?? "")}`));
  const first = top[0];
  const topClaimLines = queue.filter((x) => x.claimId === first.claimId).map((x) => x.claimLineId);
  return {
    tool: "exception_queue",
    args: {},
    ok: true,
    title,
    summary: [
      `${queue.length} ${queue.length === 1 ? "line awaits" : "lines await"} a decision with ${formatAed(total)} at risk: ${joinAnd(top.slice(0, 4).map((x) => `${x.claimLineId} (${formatAed(x.valueAtRisk)})`))}.`,
      ...(first.reasons[0] !== undefined ? [`${first.claimLineId}: ${first.reasons[0]}`] : [])
    ],
    data: {
      lines: queue.length,
      totalAtRisk: formatAed(total),
      items: top.map((x) => ({
        line: x.claimLineId,
        claim: x.claimId,
        retailer: partner(x.partnerId),
        description: w.claimLines.find((l) => l.id === x.claimLineId)?.description ?? x.claimLineId,
        valueAtRisk: formatAed(x.valueAtRisk),
        confidence: formatPct(x.confidence),
        reasons: x.reasons.slice(0, 3)
      }))
    },
    chart: {
      label: title,
      emphasisKey: first.claimLineId,
      data: top.map((x) => ({ key: x.claimLineId, label: `${x.claimLineId} · ${w.claimLines.find((l) => l.id === x.claimLineId)?.description ?? ""}`, value: x.valueAtRisk, display: formatAed(x.valueAtRisk), note: partner(x.partnerId), to: recordHref(ctx.role, "claim", x.claimId) ?? undefined }))
    },
    sources,
    actions: [...openAction(sources[0], "claim"), ...disputeAction(w, ctx, first.claimId, topClaimLines)].slice(0, 2)
  };
}

function findPromotion(w: CopilotSlice, q: string) {
  const exact = w.promotions.find((p) => lc(p.id) === lc(q) || lc(p.name) === lc(q));
  if (exact !== undefined) return [exact];
  const words = lc(q).split(" ").filter((x) => x.length > 2);
  return w.promotions.filter((p) => lc(p.name).includes(lc(q)) || (words.length > 0 && words.every((x) => lc(p.name).includes(x))));
}

function promotionSummary(w: CopilotSlice, ctx: ToolContext, a: Args): ToolResult {
  const q = str(a, "promotion") ?? "";
  const title = "Promotion summary";
  const found = q === "" ? [] : findPromotion(w, q);
  if (found.length !== 1) {
    const listed = (found.length > 1 ? found : w.promotions).slice(0, 6).map((p) => `${p.name} (${p.id})`);
    return refused("promotion_summary", { promotion: q }, title, found.length > 1 ? `Several promotions match: ${joinAnd(listed)}.` : `No promotion matches "${q}". Some promotions: ${joinAnd(listed)}.`);
  }
  const p = found[0];
  const partner = w.retailPartners.find((x) => x.id === p.partnerId)?.name ?? p.partnerId;
  const principal = w.principals.find((x) => x.id === p.principalId)?.name ?? p.principalId;
  // Where it stands on the spine: PG Stage Map's label for its stage code (D62).
  const stage = isTradeActivity(p) ? (w.stageMap.find((r) => r.stageCode === p.tradeActivity.stageCode && r.status === "active")?.label ?? p.tradeActivity.stageCode) : "Retired";
  const mechanics = p.mechanicIds.map((id) => w.mechanics.find((m) => m.id === id)?.name ?? id);
  const reviewed = reviewablePromotionIds(w, ctx.asOf).includes(p.id);
  let outcome: Record<string, unknown> = { measured: "not yet: the promotion has not run and ended with a full sell-out series" };
  let line: string;
  if (reviewed) {
    const r = upliftReview(w, p.id);
    outcome = { measured: "uplift review (sell-out against baseline)", uplift: formatPct(r.upliftPct, 1), netUplift: formatPct(r.netUpliftPct, 1), netIncremental: cases(r.netIncrementalUnits), spend: formatAed(r.spend), incrementalMargin: formatAed(r.incrementalMargin), roi: formatPct(r.roi, 1) };
    line = `Measured uplift ${formatPct(r.upliftPct, 1)} (${formatPct(r.netUpliftPct, 1)} net), ${cases(r.netIncrementalUnits)} net incremental, ROI ${formatPct(r.roi, 1)}.`;
  } else {
    try {
      const f = forecastPromotion(w, p.id, { asOf: ctx.asOf });
      if (!(f.baselineUnits > 0)) throw new Error("no baseline");
      outcome = {
        forecast: "range from the seasonal baseline and learned mechanic returns, without a weather adjustment",
        incrementalLow: cases(f.incrementalUnits.low),
        incrementalPoint: cases(f.incrementalUnits.point),
        incrementalHigh: cases(f.incrementalUnits.high),
        upliftPoint: formatPct(f.upliftPct.point, 1),
        roiPoint: formatPct(f.roi.point, 1)
      };
      line = `Forecast ${cases(f.incrementalUnits.point)} incremental (${Math.round(f.incrementalUnits.low).toLocaleString("en-US")} to ${Math.round(f.incrementalUnits.high).toLocaleString("en-US")}), uplift ${formatPct(f.upliftPct.point, 1)}, ROI ${formatPct(f.roi.point, 1)}.`;
    } catch {
      line = "No uplift or forecast yet: there is no sell-out baseline for its products.";
    }
  }
  const src = promoSource(ctx.role, p.id, p.name);
  return {
    tool: "promotion_summary",
    args: { promotion: q },
    ok: true,
    title: p.name,
    summary: [`${p.name} (${p.id}) with ${partner}: ${statusLabelOf(p).toLowerCase()}, at ${stage.toLowerCase()}, ${formatAed(p.plannedSpend)} planned from ${formatDate(p.start)} to ${formatDate(p.end)}.`, line],
    data: { id: p.id, name: p.name, retailer: partner, brandOwner: principal, status: statusLabelOf(p), stage, window: `${formatDate(p.start)} to ${formatDate(p.end)}`, plannedSpend: formatAed(p.plannedSpend), mechanics, stores: p.storeIds.length, ...outcome },
    chart: null,
    sources: [src],
    actions: openAction(src, "promotion")
  };
}

function claimStatus(w: CopilotSlice, ctx: ToolContext, a: Args): ToolResult {
  const q = str(a, "claim");
  const title = "Claim status";
  const partner = (id: Id) => w.retailPartners.find((p) => p.id === id)?.name ?? id;
  const claim = q === undefined ? undefined : w.claims.find((c) => lc(c.id) === lc(q));
  if (claim === undefined) {
    const open = w.claims.filter((c) => c.status === "open").map((c) => ({ c, undecided: sum(w.claimLines.filter((l) => l.claimId === c.id).map((l) => Math.max(0, l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount))) }));
    const listed = open.map((o) => `${o.c.id} (${partner(o.c.partnerId)}, ${formatAed(o.undecided)} undecided)`);
    const msg = q === undefined ? (open.length === 0 ? "No claims are open." : `${open.length} open ${open.length === 1 ? "claim" : "claims"}: ${joinAnd(listed)}.`) : `No claim ${q} is visible. Open claims: ${listed.length === 0 ? "none" : joinAnd(listed)}.`;
    const res = refused("claim_status", q === undefined ? {} : { claim: q }, title, msg, { openClaims: open.map((o) => ({ claim: o.c.id, retailer: partner(o.c.partnerId), undecided: formatAed(o.undecided) })) });
    return { ...res, ok: q === undefined, sources: open.slice(0, 4).map((o) => claimSource(ctx.role, o.c.id, `${o.c.id} · ${partner(o.c.partnerId)}`)) };
  }
  const v = claimRecordView(w, claim.id);
  if (v === null) return refused("claim_status", { claim: claim.id }, title, `Claim ${claim.id} could not be read.`);
  const t = v.totals;
  const src = claimSource(ctx.role, claim.id);
  const bars = ([["accepted", "Accepted", t.accepted], ["disputed", "Disputed", t.disputed], ["recovered", "Recovered", t.recovered], ["writtenOff", "Written off", t.writtenOff], ["undecided", "Undecided", t.undecided]] as const).filter(([, , x]) => x > 0);
  return {
    tool: "claim_status",
    args: { claim: claim.id },
    ok: true,
    title: `${claim.id} · ${v.partnerName}`,
    summary: [
      `${claim.id} from ${v.partnerName}${v.promotion !== null ? ` for ${v.promotion.name}` : ""} is ${claim.status}: ${formatAed(t.claimed)} claimed, ${formatAed(t.accepted)} accepted (${formatAed(t.settled)} settled), ${formatAed(t.disputed)} disputed, ${formatAed(t.recovered)} recovered and ${formatAed(t.undecided)} undecided.`
    ],
    data: {
      claim: claim.id,
      retailer: v.partnerName,
      promotion: v.promotion?.name ?? null,
      received: formatDate(claim.receivedAt),
      status: claim.status,
      claimed: formatAed(t.claimed),
      accepted: formatAed(t.accepted),
      settled: formatAed(t.settled),
      disputed: formatAed(t.disputed),
      recovered: formatAed(t.recovered),
      writtenOff: formatAed(t.writtenOff),
      undecided: formatAed(t.undecided),
      lines: v.lines.map((l) => ({ line: l.line.lineNo, description: l.line.description, claimed: formatAed(l.amounts.claimed), accepted: formatAed(l.amounts.accepted), disputed: formatAed(l.amounts.disputed), undecided: formatAed(l.amounts.undecided), confidence: formatPct(l.match.confidence) }))
    },
    chart: { label: `Where ${claim.id} stands`, data: bars.map(([key, label, x]) => ({ key, label, value: x, display: formatAed(x), to: src.href ?? undefined })) },
    sources: [src, ...(v.promotion !== null ? [promoSource(ctx.role, v.promotion.id, v.promotion.name)] : [])],
    actions: [...openAction(src, "claim"), ...disputeAction(w, ctx, claim.id)].slice(0, 2)
  };
}

function disputesDue(w: CopilotSlice, ctx: ToolContext, a: Args): ToolResult {
  const within = int(a, "withinDays", 0, 365);
  const args: ToolResult["args"] = within === undefined ? {} : { withinDays: within };
  const title = "Open disputes by reply due";
  const party = (d: World["disputes"][number]) => (d.partnerId !== null ? (w.retailPartners.find((p) => p.id === d.partnerId)?.name ?? d.partnerId) : (w.principals.find((p) => p.id === d.principalId)?.name ?? "Brand owner"));
  const limit = within === undefined ? Number.POSITIVE_INFINITY : Date.parse(ctx.asOf) + within * DAY_MS;
  const open = w.disputes
    .filter((d) => OPEN_DISPUTE.has(d.status) && Date.parse(d.slaDueAt) <= limit)
    .sort((x, y) => x.slaDueAt.localeCompare(y.slaDueAt) || x.id.localeCompare(y.id))
    .map((d) => ({ d, clock: slaClock(d.slaDueAt, ctx.asOf) }));
  if (open.length === 0) return { ...refused("disputes_due", args, title, within === undefined ? "No disputes are open." : `No open dispute is due within ${within} days.`), ok: true };
  const sources: SourceRef[] = open.slice(0, 4).map(({ d, clock }) => ({ kind: "dispute", id: d.id, label: `${d.id} · ${clock.label}`, href: recordHref(ctx.role, "dispute", d.id) }));
  const first = open[0];
  return {
    tool: "disputes_due",
    args,
    ok: true,
    title,
    summary: [
      `${open.length} open ${open.length === 1 ? "dispute" : "disputes"} worth ${formatAed(sum(open.map((o) => o.d.amount)))}. The soonest: ${first.d.id} with ${party(first.d)}, ${formatAed(first.d.amount)}, ${first.clock.label.toLowerCase()}.`
    ],
    data: {
      open: open.length,
      total: formatAed(sum(open.map((o) => o.d.amount))),
      disputes: open.map(({ d, clock }) => ({ dispute: d.id, with: party(d), amount: formatAed(d.amount), status: DISPUTE_STATUS_LABEL[d.status], reply: clock.label, about: d.claimLineId ?? d.claimPackId }))
    },
    chart: { label: "Open disputes by amount, soonest reply first", emphasisKey: first.d.id, data: open.map(({ d, clock }) => ({ key: d.id, label: `${d.id} · ${party(d)}`, value: d.amount, display: formatAed(d.amount), note: clock.label, to: recordHref(ctx.role, "dispute", d.id) ?? undefined })) },
    sources,
    actions: openAction(sources[0], "dispute")
  };
}

function agentKeyFrom(q: string | undefined): AgentKey | null | undefined {
  if (q === undefined) return undefined;
  const k = AGENT_KEYS.find((x) => x === q || lc(AGENTS[x].name) === lc(q) || lc(AGENTS[x].name).includes(lc(q)) || lc(q).includes(lc(AGENTS[x].name)));
  return k ?? null;
}

function agentRuns(w: CopilotSlice, ctx: ToolContext, a: Args): ToolResult {
  const window = str(a, "window") === "last_7_days" ? "last_7_days" : "overnight";
  const agentQ = str(a, "agent");
  const args = { window, ...(agentQ !== undefined ? { agent: agentQ } : {}) };
  const title = window === "overnight" ? "Agent runs overnight" : "Agent runs, last 7 days";
  if (ROLES[ctx.role].side === "external") return refused("agent_runs", args, title, "Agent activity is internal to Crescent Bay Distribution.");
  const agent = agentKeyFrom(agentQ);
  if (agent === null) return refused("agent_runs", args, title, `No agent is called "${agentQ}". The agents: ${joinAnd(AGENT_KEYS.map((k) => AGENTS[k].name))}.`);
  const night = overnightWork(w, ctx.realAsOf);
  const since = window === "overnight" ? night.since : toDubaiIso(Date.parse(ctx.realAsOf) - 7 * DAY_MS);
  const runs = w.agentRuns.filter((r) => r.at >= since && r.at <= ctx.realAsOf && (agent === undefined || r.agent === agent)).sort((x, y) => y.at.localeCompare(x.at) || y.id.localeCompare(x.id));
  const by = AGENT_KEYS.map((k) => ({ k, rs: runs.filter((r) => r.agent === k) })).filter((x) => x.rs.length > 0);
  const most = [...by].sort((x, y) => y.rs.length - x.rs.length)[0];
  const nowMs = Date.parse(ctx.realAsOf);
  const claimIds = [...new Set(runs.flatMap((r) => r.recordsTouched.filter((t) => t.kind === "claim").map((t) => t.id)))];
  const sources = claimIds.slice(0, 4).map((id) => claimSource(ctx.role, id));
  const agentsPage = pageHref(ctx.role, "agents");
  return {
    tool: "agent_runs",
    args,
    ok: true,
    title: agent === undefined ? title : `${title}: ${AGENTS[agent].name}`,
    summary: [
      window === "overnight" && agent === undefined ? `${night.sentence}.` : `${runs.length} ${runs.length === 1 ? "run" : "runs"}${agent !== undefined ? ` by ${AGENTS[agent].name}` : ""} ${window === "overnight" ? "since 18:00 yesterday" : "in the last 7 days"}.`,
      ...(most !== undefined && agent === undefined && window !== "overnight" ? [`Most active: ${AGENTS[most.k].name}, ${most.rs.length} ${most.rs.length === 1 ? "run" : "runs"}.`] : [])
    ],
    data: {
      window: window === "overnight" ? "since 18:00 yesterday" : "last 7 days",
      ...(window === "overnight" ? { overnight: night.sentence } : {}),
      runs: runs.length,
      byAgent: by.map(({ k, rs }) => ({ agent: AGENTS[k].name, tag: AGENTS[k].tag, runs: rs.length, done: rs.filter((r) => r.outcome === "done").length, escalated: rs.filter((r) => r.outcome === "escalated").length, skipped: rs.filter((r) => r.outcome === "skipped").length })),
      latest: runs.slice(0, 5).map((r) => ({ agent: AGENTS[r.agent].name, outcome: r.outcome, when: relativeTime(r.at, nowMs), note: r.note }))
    },
    chart: by.length === 0 ? null : { label: `${title} by agent`, data: by.map(({ k, rs }) => ({ key: k, label: `${AGENTS[k].name} · ${AGENTS[k].tag}`, value: rs.length, display: `${rs.length} ${rs.length === 1 ? "run" : "runs"}`, to: agentsPage ?? undefined })) },
    sources: sources.length > 0 ? sources : agentsPage === null ? [] : [{ kind: "agent", id: "agents", label: "Agent runs", href: agentsPage }],
    actions: []
  };
}

function topMechanics(w: CopilotSlice, ctx: ToolContext, a: Args): ToolResult {
  const limit = int(a, "limit", 1, 10) ?? 5;
  const title = "Return by mechanic, reviewed promotions";
  const ids = reviewablePromotionIds(w, ctx.asOf);
  const rows = mechanicReturns(w, ids).slice(0, limit);
  if (rows.length === 0) return { ...refused("top_mechanics_by_return", { limit }, title, "No reviewed promotions yet, so there is no measured return by mechanic."), ok: true };
  const promos = [...new Set(rows.flatMap((r) => r.promotionIds))];
  const headline = returnsHeadline(rows);
  return {
    tool: "top_mechanics_by_return",
    args: { limit },
    ok: true,
    title,
    summary: [...(headline !== null ? [headline] : []), `Margin-based ROI: ${joinAnd(rows.map((r) => `${r.name.toLowerCase()} ${formatPct(r.roi, 1)}`))}.`],
    data: {
      measure: "incremental cases per AED 1,000 of spend (headline); ROI is margin-based and may be negative",
      reviewedPromotions: ids.length,
      mechanics: rows.map((r, i) => ({ rank: i + 1, mechanic: r.name, casesPerAed1000: r.casesPerThousand.toFixed(1), roi: formatPct(r.roi, 1), spend: formatAed(r.spend), promotions: r.promotionIds.length }))
    },
    chart: { label: "Incremental cases per AED 1,000, by mechanic", emphasisKey: rows[0].mechanicId, data: rows.map((r) => ({ key: r.mechanicId, label: r.name, value: r.casesPerThousand, display: `${r.casesPerThousand.toFixed(1)} per AED 1,000`, note: `ROI ${formatPct(r.roi, 1)} · ${formatAed(r.spend)} spent` })) },
    sources: promos.slice(0, 4).map((id) => promoSource(ctx.role, id, w.promotions.find((p) => p.id === id)?.name ?? id)),
    actions: []
  };
}

const IMPL: Record<ToolName, (w: CopilotSlice, ctx: ToolContext, a: Args) => ToolResult> = {
  over_claims_by_partner: overClaims,
  envelope_position: envelopes,
  exception_queue: (w, ctx) => exceptions(w, ctx),
  promotion_summary: promotionSummary,
  claim_status: claimStatus,
  disputes_due: disputesDue,
  agent_runs: agentRuns,
  top_mechanics_by_return: topMechanics
};

/** Runs one tool on the role's scoped world. An unknown tool or a failure comes back as a refusal the model can read. */
export function runTool(name: string, args: unknown, w: CopilotSlice, ctx: ToolContext): ToolResult {
  const a: Args = args !== null && typeof args === "object" && !Array.isArray(args) ? (args as Args) : {};
  if (!isToolName(name)) return refused("exception_queue", {}, "Unknown tool", `There is no tool called ${String(name)}.`);
  try {
    return IMPL[name](scopeWorld(w, ctx.scope), ctx, a);
  } catch (e) {
    return refused(name, {}, "Tool failed", `The ${name.replace(/_/g, " ")} tool failed: ${e instanceof Error ? e.message : "error"}.`);
  }
}

/** What the model reads for a result: the title and the figures, never the links. */
export function modelView(r: ToolResult): Record<string, unknown> {
  return { ok: r.ok, title: r.title, ...r.data, records: r.sources.map((s) => s.id) };
}
