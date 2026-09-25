// The rules halves of the two drafting agents that have no 2C engine function: the Principal Reporter (G4) and the
// Next-Cycle Planner (G5). Both always draft and never submit; their AI half (the narrative, the rationale) is a preview
// until Phase 7. Pure: the world and the policy in, a decision out (the runtime applies it through the services).
import { claimPackFigures, POLICY_DEFAULTS, policyValue, SWITCHED_OFF, upliftReview, YEAR_OFFSET_DAYS, type ClaimPackWorld, type DecisionBase, type UpliftWorld } from "@/domain/engines";
import { AGENTS, type AgentPolicy, type ClaimPack, type Id, type Promotion, type SupportEnvelope, type World } from "@/domain/types";
import { formatAed, formatPct } from "@/lib/format";
import { addDays } from "@/lib/time";
import type { LineInput } from "@/services/contracts";

// ── Principal Reporter ───────────────────────────────────────────────────────────

export type ReporterWorld = ClaimPackWorld & Pick<World, "supportEnvelopes">;

export interface ReporterDecision extends DecisionBase {
  promotionId: Id;
  action: "draft" | "skip";
  /** Settled spend on the promotion's live claims, computed now (the pack amount is fixed only at submission). */
  amount: number;
  evidenceCoverage: number;
  meetsCoveragePolicy: boolean;
  cadence: ClaimPack["cadence"];
}

/** A promotion is ready for its claim pack once its window has ended, something is settled on it and no pack holds it yet (a withdrawn one does not count). */
export function reporterCandidates(w: Pick<World, "promotions" | "claimPacks" | "claims" | "claimLines" | "settlements">, asOf: string): Promotion[] {
  const packed = new Set(w.claimPacks.filter((p) => p.status !== "withdrawn").flatMap((p) => p.promotionIds));
  const live = new Set(w.claims.filter((c) => c.status !== "void").map((c) => c.id));
  const settledLines = new Set(w.settlements.filter((s) => s.status !== "reversed").flatMap((s) => s.allocations.map((a) => a.lineId)));
  const settledPromotions = new Set(w.claimLines.filter((l) => live.has(l.claimId) && settledLines.has(l.id) && l.promotionId !== null).map((l) => l.promotionId as Id));
  return w.promotions
    .filter((p) => (p.status === "approved" || p.status === "closed") && addDays(p.end, 1) <= asOf && !packed.has(p.id) && settledPromotions.has(p.id))
    .sort((a, b) => a.end.localeCompare(b.end) || a.id.localeCompare(b.id));
}

export function principalReporterDecision(w: ReporterWorld, promotionId: Id, policy: AgentPolicy): ReporterDecision {
  const p = w.promotions.find((x) => x.id === promotionId);
  if (p === undefined) throw new Error(`promotion ${promotionId} not found`);
  const min = policyValue(policy, "minEvidenceCoverage", POLICY_DEFAULTS.principal_reporter.minEvidenceCoverage);
  const cadence = w.supportEnvelopes.find((e) => e.id === p.envelopeId)?.reportingCadence ?? "per_promotion";
  // The figures of the pack this would be: the claim-pack engine reads the pack's promotions and period.
  const probe: ClaimPack = { id: "__reporter_probe__", principalId: p.principalId, promotionIds: [p.id], cadence, periodStart: p.start, periodEnd: p.end, amount: null, status: "draft", draftedBy: { kind: "agent", agent: "principal_reporter" }, draftedAt: p.end, submittedAt: null, confirmedAt: null, confirmedById: null, statementNo: null, narrativeId: null };
  const f = claimPackFigures({ ...w, claimPacks: [...w.claimPacks, probe] }, probe.id, min);
  const base = { promotionId, amount: f.amount, evidenceCoverage: f.evidenceCoverage, meetsCoveragePolicy: f.meetsCoveragePolicy, cadence, policyApplied: { minEvidenceCoverage: min } };
  if (!policy.enabled) return { ...base, outcome: "skipped", action: "skip", reasons: [SWITCHED_OFF], escalatedTo: null };
  if (f.amount <= 0) return { ...base, outcome: "skipped", action: "skip", reasons: [`Nothing is settled on ${p.name} yet.`], escalatedTo: null };
  const coverage = `Evidence covers ${formatPct(f.evidenceCoverage)} of the settled spend`;
  return {
    ...base,
    outcome: "done",
    action: "draft",
    reasons: [
      `${p.name} has ended with ${formatAed(f.amount, { fils: true })} settled.`,
      f.meetsCoveragePolicy ? `${coverage}, inside the ${formatPct(min)} policy.` : `${coverage}, below the ${formatPct(min)} policy: the Claims Analyst adds proof before submitting.`
    ],
    // A draft always goes to the Claims Analyst to submit (AI-CATALOGUE G4).
    escalatedTo: AGENTS.principal_reporter.escalatesTo
  };
}

// ── Next-Cycle Planner ───────────────────────────────────────────────────────────

export type PlannerWorld = UpliftWorld & Pick<World, "supportEnvelopes" | "brands" | "scorecards">;

/** The planner's share of the target envelope's cap one next-cycle draft may take (policy maxEnvelopeShare). */
export const DEFAULT_MAX_ENVELOPE_SHARE = 0.3;

export interface PlannerDecision extends DecisionBase {
  scorecardId: Id;
  sourcePromotionId: Id;
  action: "draft" | "escalate" | "skip";
  envelopeId: Id | null;
  /** Next year's window: the source's dates 364 days on, so the weekdays line up. */
  start: string;
  end: string;
  lines: LineInput[];
  plannedSpend: number;
}

/** Reviews that have closed (final) on promotions with no next-cycle recommendation yet. */
export function plannerCandidates(w: Pick<World, "scorecards" | "nextCycleRecommendations">): World["scorecards"] {
  const planned = new Set(w.nextCycleRecommendations.map((r) => r.sourcePromotionId));
  return w.scorecards.filter((s) => s.status === "final" && !planned.has(s.promotionId)).sort((a, b) => a.id.localeCompare(b.id));
}

function coveringEnvelope(envelopes: readonly SupportEnvelope[], p: Promotion, start: string, end: string): SupportEnvelope | null {
  return envelopes.find((e) => e.status === "approved" && e.principalId === p.principalId && e.brandIds.includes(p.brandId) && e.periodStart <= start && end <= e.periodEnd) ?? null;
}

/**
 * The next cycle of a reviewed promotion: its mix carried forward to next year's window, keeping the mechanics that
 * returned incremental cases (or were not measured) and dropping those that did not, scaled to the policy's share of the
 * envelope. No approved envelope for next year's window, or nothing worth repeating, goes to Trade Marketing instead.
 */
export function nextCyclePlannerDecision(w: PlannerWorld, scorecardId: Id, policy: AgentPolicy): PlannerDecision {
  const sc = w.scorecards.find((s) => s.id === scorecardId);
  if (sc === undefined) throw new Error(`scorecard ${scorecardId} not found`);
  const p = w.promotions.find((x) => x.id === sc.promotionId);
  if (p === undefined) throw new Error(`promotion ${sc.promotionId} not found`);
  const share = policyValue(policy, "maxEnvelopeShare", DEFAULT_MAX_ENVELOPE_SHARE);
  const start = addDays(p.start, YEAR_OFFSET_DAYS);
  const end = addDays(p.end, YEAR_OFFSET_DAYS);
  const base = { scorecardId, sourcePromotionId: p.id, start, end, policyApplied: { maxEnvelopeShare: share } };
  const none = { envelopeId: null, lines: [], plannedSpend: 0 };
  if (!policy.enabled) return { ...base, ...none, outcome: "skipped", action: "skip", reasons: [SWITCHED_OFF], escalatedTo: null };
  const brand = w.brands.find((b) => b.id === p.brandId)?.name ?? p.brandId;
  const env = coveringEnvelope(w.supportEnvelopes, p, start, end);
  if (env === null) {
    return { ...base, ...none, outcome: "escalated", action: "escalate", reasons: [`No approved ${brand} envelope covers next year's window for ${p.name}; Trade Marketing plans the next cycle once one is approved.`], escalatedTo: AGENTS.next_cycle_planner.escalatesTo };
  }
  const returns = new Map(upliftReview(w, p.id).byMechanic.map((m) => [m.mechanicId, m.casesPerThousand]));
  const mechanicName = (id: Id) => w.mechanics.find((m) => m.id === id)?.shortName ?? id;
  const source = w.promotionLines.filter((l) => l.promotionId === p.id);
  const keep = source.filter((l) => (returns.get(l.mechanicId) ?? 1) > 0);
  const dropped = [...new Set(source.filter((l) => !keep.includes(l)).map((l) => l.mechanicId))];
  if (keep.length === 0) {
    return { ...base, ...none, envelopeId: env.id, outcome: "escalated", action: "escalate", reasons: [`No mechanic in ${p.name} returned incremental cases, so Trade Marketing decides the next cycle.`], escalatedTo: AGENTS.next_cycle_planner.escalatesTo };
  }
  const carried = keep.reduce((a, l) => a + l.plannedSpend, 0);
  const cap = share * env.cap;
  const factor = carried > cap ? cap / carried : 1;
  const lines: LineInput[] = keep.map((l) => ({ mechanicId: l.mechanicId, skuId: l.skuId, storeId: l.storeId, plannedQty: Math.floor(l.plannedQty * factor), unitRate: l.unitRate, targetQty: null, note: `Carried from ${p.id}` }));
  const plannedSpend = lines.reduce((a, l) => a + l.plannedQty * l.unitRate, 0);
  const ranked = [...new Set(keep.map((l) => l.mechanicId))].sort((a, b) => (returns.get(b) ?? -Infinity) - (returns.get(a) ?? -Infinity));
  const reasons = [
    `Carries ${ranked.map((m) => (returns.has(m) ? `${mechanicName(m)} (${(returns.get(m) ?? 0).toFixed(2)} incremental cases per AED 1,000)` : `${mechanicName(m)} (not measured)`)).join(", ")} into next year's window.`,
    ...(dropped.length > 0 ? [`Drops ${dropped.map(mechanicName).join(", ")}: no incremental cases in the review.`] : []),
    ...(factor < 1 ? [`Scaled to ${formatAed(plannedSpend)}, ${formatPct(share)} of ${env.name}.`] : [])
  ];
  return { ...base, envelopeId: env.id, lines, plannedSpend, outcome: "done", action: "draft", reasons, escalatedTo: AGENTS.next_cycle_planner.escalatesTo };
}
