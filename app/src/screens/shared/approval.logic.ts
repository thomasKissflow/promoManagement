// The facts at the point of an approval decision (Act 7, EXPERIENCE §4.4–4.5): the envelope with the plan, the funds risk
// score and its parts, the authority route, the bounce check, the rules verdict and the Budget Guardian's proposal. All of it
// is computed by the 2C engines at render time; approvals, the stored Guardian run and AI texts are records, shown as such.
import {
  authorityForPromotion, budgetGuardian, decisionsOfRecord, defaultAgentPolicy, disputeRate, envelopeWithPlan, forecastPromotion, FUNDS_RISK_WEIGHTS, fundsRiskForPromotion, hasApproval, isInPlanning, isTradeActivity, pendingStep, predictActivityBounce, predictBounce,
  reallocationCandidates, reallocationEffect, requestHistory, rulesVerdict, thresholdsFromPolicy, type AuthorityDecision, type EnvelopePosition, type FundsRisk, type GuardianDecision,
  type DecisionOfRecord, type RiskBand, type RulesVerdictResult
} from "@/domain/engines";
import type { AgentRun, AiOutput, ApprovalEntry, EnvelopeTone, Id, Promotion, World } from "@/domain/types";
import { formatAed, formatDate, formatPct } from "@/lib/format";
import { amountInText, bannerOf, belowPct, listText } from "../trade/builder.logic";
import { statusLabelOf } from "../trade/calendar.logic";
import { levelTitle, spineOf, type SpineStep } from "./activity.logic";
import { actorName, personName } from "./people";

export const APPROVAL_KEYS = [
  "promotions", "promotionLines", "mechanics", "skus", "categories", "brands", "retailPartners", "principals", "people", "stores", "supportEnvelopes", "claims", "claimLines",
  "settlements", "disputes", "sellOut", "agentRuns", "aiOutputs", "agentPolicies", "authorityRules", "policies", "nextCycleRecommendations",
  // The trade activity on the new spine (rebase T2.4): routing configuration, the stage map and the outbox.
  "approvalRules", "approverDirectory", "delegations", "stageMap", "policySettings", "salesUnits", "legalEntities", "activityTypes", "notificationLog", "notificationRules", "activity"
] as const;
export type ApprovalSlice = Pick<World, (typeof APPROVAL_KEYS)[number]>;

export const DECISION_LABEL: Record<ApprovalEntry["decision"], string> = { approved: "Approved", approved_with_note: "Approved with note", sent_back: "Sent back", rejected: "Rejected" };
export const BAND_LABEL: Record<RiskBand, string> = { low: "Low", medium: "Medium", high: "High" };
/** Plans not yet committing, by stage code (D62): they reach Commercial Finance when submitted (BR2). */
export const inProgress = (p: Promotion): boolean => isInPlanning(p);
/** Plans at an approval step (funds review, a level or the principal), by stage code: they already commit their envelope (BR2). */
export const atApproval = (p: Promotion): boolean => pendingStep(p) !== null;

/** "Halden FY27 H1 Support" → "Halden FY27 H1". */
export const envelopeShortName = (name: string): string => name.replace(/ Support$/, "");

export interface EnvelopeImpact {
  envelopeId: Id;
  name: string;
  shortName: string;
  position: EnvelopePosition;
  /** After submission the plan commits: the bar shows it as committed, not as a preview. */
  committedByPlan: boolean;
  /** Committed without this plan, and with it. */
  before: number;
  after: number;
  cap: number;
  /** "97%" of the cap with this plan. */
  pct: string;
  tone: EnvelopeTone;
  availableAfter: number;
}

export interface RiskPart {
  key: "inflation" | "headroom" | "disputes";
  label: string;
  fact: string;
  /** The part's points on the 0–100 score (component × weight), to one decimal. */
  points: number;
  max: number;
}

export interface RiskView {
  score: number;
  band: RiskBand;
  bandLabel: string;
  parts: RiskPart[];
  /** "Palmgate requests have historically run 18% above what was approved", inserted by code; null when they did not. */
  sentence: string | null;
  /** The partner's decided promotions the ratio comes from (every number drills to its records). */
  history: { requested: number; approved: number; promotions: Array<{ id: Id; name: string; requested: number; approved: number }> };
  dispute: { disputed: number; claimed: number };
}

export interface RouteView {
  /** The rule that decided, short: "Above AED 500K". */
  why: string;
  /** "AED 610,000 is above AED 500,000, so the General Manager decides". */
  reason: string;
  /** What the funds step leads to: "Goes to the General Manager next: above AED 500,000". */
  next: string;
  approverName: string | null;
  approverTitle: string | null;
  approverId: Id | null;
}

export interface GuardianView {
  decision: GuardianDecision;
  proposal: {
    lineId: Id;
    promotionId: Id;
    promotionName: string;
    partnerName: string;
    mechanicName: string;
    lineNote: string | null;
    lineSpend: number;
    amount: number;
    unproven: boolean;
    /** The source plan is approved: moving support out of it needs an authorised revision (BR4). */
    sourceLocked: boolean;
    committedAfter: number;
    afterPct: string;
    below: string;
  } | null;
  /** The Guardian's stored run on this plan, "at the time of the run", and whether the live check still agrees. */
  stored: { run: AgentRun; lineId: Id | null; amount: number | null; agrees: boolean } | null;
  note: AiOutput | null;
  /** Envelope use with the plan, "102%" (the live explanation's fact, G6). */
  pctWithPlan: string;
}

export interface TrailEntry {
  /** The step decided: "Funds step", "Authority step" (off the spine), "Level 2 · Sales Manager", "Principal approval", "Finance review · round 1", … */
  step: string;
  decision: string;
  byName: string;
  at: string;
  note: string | null;
}

export interface ApprovalFacts {
  promotion: Promotion;
  statusLabel: string;
  /** The activity spine from PG Stage Map (D62); null for a record off the spine. */
  spine: SpineStep[] | null;
  partnerName: string;
  banner: string;
  brandName: string;
  principalName: string;
  ownerName: string;
  windowText: string;
  storeCount: number;
  mechanicNames: string[];
  envelope: EnvelopeImpact;
  risk: RiskView;
  authority: AuthorityDecision;
  route: RouteView;
  bounce: { blocking: string[]; advisory: string[] };
  verdict: RulesVerdictResult;
  guardian: GuardianView;
  trail: TrailEntry[];
  /** When the current approval step started: submission for funds; on the spine, when the activity entered its level or the principal's step; null otherwise. */
  waitingSince: string | null;
}

function thresholdsOf(w: Pick<World, "policies">) {
  return w.policies[0] === undefined ? undefined : thresholdsFromPolicy(w.policies[0]);
}

export function envelopeImpact(w: ApprovalSlice, p: Promotion): EnvelopeImpact {
  const position = envelopeWithPlan(p, w.supportEnvelopes, w, thresholdsOf(w));
  const committedByPlan = position.committingPromotionIds.includes(p.id);
  const name = w.supportEnvelopes.find((e) => e.id === p.envelopeId)?.name ?? p.envelopeId;
  return {
    envelopeId: p.envelopeId,
    name,
    shortName: envelopeShortName(name),
    position,
    committedByPlan,
    before: committedByPlan ? position.committed - p.plannedSpend : position.committed,
    after: position.committedWithPreview,
    cap: position.cap,
    pct: formatPct(position.utilisationWithPreview),
    tone: position.tone,
    availableAfter: position.availableWithPreview
  };
}

export function riskView(w: ApprovalSlice, p: Promotion): RiskView {
  const risk: FundsRisk = fundsRiskForPromotion(w, p.id, thresholdsOf(w));
  const banner = bannerOf(w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId);
  const hist = requestHistory(w, p.partnerId, p.id);
  const disp = disputeRate(w, p.partnerId);
  const points = (c: number, weight: number) => Math.round(c * weight * 1000) / 10;
  const f = risk.facts;
  const parts: RiskPart[] = [
    {
      key: "inflation",
      label: "Request inflation",
      fact: f.requestInflationPct > 0 ? `${banner} requests ran ${f.requestInflationPct}% above approved` : `${banner} requests ran at or below approved`,
      points: points(risk.components.inflation, FUNDS_RISK_WEIGHTS.inflation),
      max: FUNDS_RISK_WEIGHTS.inflation * 100
    },
    { key: "headroom", label: "Envelope headroom", fact: `${f.utilisationAfterPct}% of the envelope with this plan`, points: points(risk.components.headroom, FUNDS_RISK_WEIGHTS.headroom), max: FUNDS_RISK_WEIGHTS.headroom * 100 },
    { key: "disputes", label: "Dispute rate", fact: `${f.disputeRatePct}% of ${banner}'s claimed value disputed`, points: points(risk.components.disputes, FUNDS_RISK_WEIGHTS.disputes), max: FUNDS_RISK_WEIGHTS.disputes * 100 }
  ];
  return {
    score: risk.score,
    band: risk.band,
    bandLabel: BAND_LABEL[risk.band],
    parts,
    sentence: f.requestInflationPct > 0 ? `${banner} requests have historically run ${f.requestInflationPct}% above what was approved` : null,
    history: {
      requested: hist.requested,
      approved: hist.approved,
      promotions: hist.promotionIds.map((id) => {
        const x = w.promotions.find((q) => q.id === id) as Promotion;
        return { id, name: x.name, requested: x.requestedSpend ?? 0, approved: x.plannedSpend };
      })
    },
    dispute: { disputed: disp.disputed, claimed: disp.claimed }
  };
}

/** The matrix row that set the level (the strictest match), or null for the safe default. */
function decidingRule(w: Pick<World, "authorityRules">, a: AuthorityDecision) {
  return w.authorityRules.find((r) => a.matchedRuleIds.includes(r.id) && r.approverLevel === a.requiredLevel) ?? null;
}

export function routeView(w: Pick<World, "authorityRules" | "mechanics" | "people" | "retailPartners">, p: Pick<Promotion, "plannedSpend" | "mechanicIds" | "partnerId">, a: AuthorityDecision): RouteView {
  const approver = a.next === "authority" ? w.people.find((x) => x.role === "approver" && x.approverLevel === a.requiredLevel) : undefined;
  const title = a.approverTitle ?? "General Manager";
  const rule = decidingRule(w, a);
  if (a.next === "none") {
    const band = rule !== null && rule.maxAmount !== null ? `below ${formatAed(rule.maxAmount + 1)}` : "no authority step";
    return { why: a.label.split(":")[0], reason: `${formatAed(p.plannedSpend)} needs the funds step only`, next: `The funds step is the last one: ${band}`, approverName: null, approverTitle: null, approverId: null };
  }
  let band: string;
  let reason: string;
  if (a.fallback || rule === null) {
    band = "no authority rule matched";
    reason = `No authority rule matched, so the ${title} decides`;
  } else if (rule.mechanicIds.length > 0) {
    const names = rule.mechanicIds.filter((id) => p.mechanicIds.includes(id)).map((id) => w.mechanics.find((m) => m.id === id)?.shortName ?? id);
    band = `${listText(names).toLowerCase()} in the plan`;
    reason = `${listText(names)} in the plan ${names.length === 1 ? "needs" : "need"} at least the ${title}`;
  } else {
    const range = rule.maxAmount === null ? `above ${formatAed(Math.max(0, rule.minAmount - 1))}` : `between ${formatAed(rule.minAmount)} and ${formatAed(rule.maxAmount)}`;
    // The partner's own tier when the row names it ("at a key account"), else the row's tiers.
    const own = w.retailPartners.find((r) => r.id === p.partnerId)?.tier;
    const tiers = own !== undefined && rule.partnerTiers.includes(own) ? [own] : rule.partnerTiers;
    const tier = tiers.length > 0 ? ` at a ${tiers.join(" or ")} account` : "";
    band = `${range}${tier}`;
    reason = `${formatAed(p.plannedSpend)} is ${range}${tier}, so the ${title} decides`;
  }
  return { why: a.label.split(":")[0], reason, next: `Goes to the ${title} next: ${band}`, approverName: approver?.name ?? null, approverTitle: title, approverId: approver?.id ?? null };
}

export function guardianView(w: ApprovalSlice, p: Promotion, env: EnvelopePosition, asOf: string): GuardianView {
  const policy = w.agentPolicies.find((x) => x.agent === "budget_guardian") ?? defaultAgentPolicy("budget_guardian");
  const candidates = reallocationCandidates(w, p.id, asOf);
  const decision = budgetGuardian({ position: env, candidates, policy });
  const partner = (id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  let proposal: GuardianView["proposal"] = null;
  if (decision.proposal !== null) {
    const g = decision.proposal;
    const line = w.promotionLines.find((l) => l.id === g.lineId);
    const src = w.promotions.find((x) => x.id === g.promotionId);
    const effect = reallocationEffect(env, g.amount);
    proposal = {
      lineId: g.lineId,
      promotionId: g.promotionId,
      promotionName: src?.name ?? g.promotionId,
      partnerName: src === undefined ? "" : partner(src.partnerId),
      mechanicName: w.mechanics.find((m) => m.id === line?.mechanicId)?.shortName ?? "",
      lineNote: line?.note ?? null,
      lineSpend: line?.plannedSpend ?? 0,
      amount: g.amount,
      unproven: candidates.find((c) => c.lineId === g.lineId)?.casesPerThousand === null,
      sourceLocked: src !== undefined && hasApproval(src),
      committedAfter: effect.committedAfter,
      afterPct: formatPct(effect.utilisationAfter, 1),
      below: belowPct(effect.utilisationAfter)
    };
  }
  const run = w.agentRuns
    .filter((r) => r.agent === "budget_guardian" && r.recordsTouched.some((t) => t.kind === "promotion" && t.id === p.id))
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  let stored: GuardianView["stored"] = null;
  if (run !== undefined) {
    const lineId = run.recordsTouched.find((t) => t.kind === "promotionLine")?.id ?? null;
    const amount = run.actions.map(amountInText).find((x) => x !== null) ?? null;
    stored = { run, lineId, amount, agrees: proposal !== null && lineId === proposal.lineId && amount === proposal.amount };
  }
  const note = w.aiOutputs.find((o) => o.kind === "reallocation_note" && o.recordRef.kind === "promotion" && o.recordRef.id === p.id) ?? null;
  return { decision, proposal, stored, note, pctWithPlan: formatPct(env.utilisationWithPreview) };
}

function bounceOf(w: ApprovalSlice, p: Promotion, banner: string): ApprovalFacts["bounce"] {
  const report = bounceReport(w, p);
  const say = (f: (typeof report.flags)[number]) => {
    if (f.code === "missing_field" && f.refs[0] === "partnerCommitment") return `${banner}'s slots not committed`;
    if (f.code === "store_without_target") return `${w.stores.find((x) => x.id === f.refs[0])?.name ?? f.refs[0]} has no sell-out target`;
    return f.message.replace(/\.$/, "");
  };
  return { blocking: report.flags.filter((f) => f.severity === "blocking").map(say), advisory: report.flags.filter((f) => f.severity === "advisory").map(say) };
}

export const OUTCOME_LABEL: Record<DecisionOfRecord["outcome"], string> = { ...DECISION_LABEL, disputed: "Disputed" };

/** The step a decision of record was taken at, for people ("Level 2 · Sales Manager", "Posting approval · round 1"). */
export function decisionStepLabel(w: Pick<World, "stageMap">, d: DecisionOfRecord): string {
  const round = d.round === null ? "" : ` · round ${d.round}`;
  switch (d.step) {
    case "funds": return "Funds step";
    case "authority": return "Authority step";
    case "level": return `Level ${d.level} · ${levelTitle(w, d.level as 1 | 2 | 3 | 4)}`;
    case "principal": return "Principal approval";
    case "finance_review": return `Finance review${round}`;
    case "reapproval": return `Re-approval · level ${d.level} · ${levelTitle(w, d.level as 1 | 2 | 3 | 4)}`;
    case "posting": return `Posting approval${round}`;
    case "acceptance": return "Principal acceptance";
  }
}

/** The decision's outcome in words: a finance review reads its outcomes ("Insufficient proof + Send to posting"; a pre-rebase round "Sent to posting"), an acceptance "Accepted". */
export function decisionOutcomeLabel(d: DecisionOfRecord): string {
  if (d.step === "finance_review") return d.detail ?? "Sent to posting";
  if (d.step === "posting") return "Approved and posted";
  if (d.step === "acceptance") return d.outcome === "disputed" ? "Disputed" : "Accepted";
  return OUTCOME_LABEL[d.outcome];
}

/** Who decided; a pre-rebase posting round has no posting approver of record. */
export const decidedBy = (w: Pick<World, "people">, d: DecisionOfRecord): string => (d.by !== null ? actorName(w.people, d.by) : d.preRebase ? "an approver not on record (pre-rebase)" : "an approver not on record");

/**
 * The approval trail: every decision of record in time order (engines/decisionRecord.ts, D113). On the spine that is
 * funds review, each level's approver of record, the principal's decision and, once the activity is in finance, the
 * finance review and posting approval of each round and the principal's acceptance, on either store.
 */
export function trailOf(w: Pick<World, "people" | "stageMap" | "settlements" | "activity">, p: Promotion): TrailEntry[] {
  return decisionsOfRecord(p, w).map((d) => ({ step: decisionStepLabel(w, d), decision: decisionOutcomeLabel(d), byName: decidedBy(w, d), at: d.at, note: d.note }));
}

/** When the current approval step started: submission for funds review; on the spine, when the activity entered its level or the principal's step. */
export function waitingSince(p: Promotion): string | null {
  const step = pendingStep(p);
  if (step === "funds") return p.submittedAt;
  if (step === "authority") return (isTradeActivity(p) ? p.tradeActivity.stageEnteredAt : null) ?? [...p.approvals].reverse().find((a) => a.step === "funds")?.at ?? p.submittedAt;
  return null;
}

/** A trade activity runs the activity bounce checks (rebase T2.4: brands, references, co-funding; the pre-plan agreement only where asked). */
function bounceReport(w: ApprovalSlice, p: Promotion) {
  return isTradeActivity(p) ? predictActivityBounce(w, p.id) : predictBounce(w, p.id);
}

export function approvalFacts(w: ApprovalSlice, id: Id, asOf: string): ApprovalFacts | null {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined) return null;
  const partnerName = w.retailPartners.find((r) => r.id === p.partnerId)?.name ?? p.partnerId;
  const banner = bannerOf(partnerName);
  const envelope = envelopeImpact(w, p);
  const risk = riskView(w, p);
  const authority = authorityForPromotion(p, w);
  const bounce = bounceOf(w, p, banner);
  const verdict = rulesVerdict({ envelope: envelope.position, risk: fundsRiskForPromotion(w, p.id, thresholdsOf(w)), bounce: bounceReport(w, p), authority, partnerName: banner, thresholds: thresholdsOf(w) });
  return {
    promotion: p,
    statusLabel: statusLabelOf(p),
    spine: isTradeActivity(p) ? spineOf(p, w) : null,
    partnerName,
    banner,
    brandName: w.brands.find((b) => b.id === p.brandId)?.name ?? p.brandId,
    principalName: w.principals.find((x) => x.id === p.principalId)?.name ?? p.principalId,
    ownerName: personName(w.people, p.ownerId),
    windowText: `${formatDate(p.start)} to ${formatDate(p.end)}`,
    storeCount: p.storeIds.length,
    mechanicNames: p.mechanicIds.map((m) => w.mechanics.find((x) => x.id === m)?.shortName ?? m),
    envelope,
    risk,
    authority,
    route: routeView(w, p, authority),
    bounce,
    verdict,
    guardian: guardianView(w, p, envelope.position, asOf),
    trail: trailOf(w, p),
    waitingSince: waitingSince(p)
  };
}

export interface BriefForecast {
  baseline: number;
  incLow: number;
  incPoint: number;
  incHigh: number;
  roi: number;
}

/** The forecast facts the approval brief cites; null when the engine has nothing to forecast from. */
export function briefForecast(w: ApprovalSlice, id: Id, asOf: string): BriefForecast | null {
  try {
    const f = forecastPromotion(w, id, { asOf });
    if (!(f.baselineUnits > 0)) return null;
    return { baseline: Math.round(f.baselineUnits), incLow: Math.round(f.incrementalUnits.low), incPoint: Math.round(f.incrementalUnits.point), incHigh: Math.round(f.incrementalUnits.high), roi: f.roi.point };
  } catch {
    return null;
  }
}

/** Mean days between two instants over a list of pairs, to one decimal; null when there are none. */
export function meanDays(pairs: ReadonlyArray<readonly [string, string]>): number | null {
  if (pairs.length === 0) return null;
  const total = pairs.reduce((a, [from, to]) => a + (Date.parse(to) - Date.parse(from)) / 86_400_000, 0);
  return Math.round((total / pairs.length) * 10) / 10;
}
