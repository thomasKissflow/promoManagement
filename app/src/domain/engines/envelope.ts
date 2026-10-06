// Envelope maths (BR1, BR2). Committed, claimed, settled and available are never stored; they are derived here.
import type { EnvelopeTone, Id, Policy, Promotion, Settlement, SupportEnvelope, World } from "@/domain/types";
import { round, sum } from "./common";
import { isCommitted, isInPlanning } from "./stagePredicates";

export type EnvelopeWorld = Pick<World, "promotions" | "claims" | "claimLines" | "settlements">;

export interface EnvelopePosition {
  envelopeId: Id;
  cap: number;
  /** BR2: plannedSpend of activities from funds review to completed (isCommitted, by stage code; completed ones keep consuming). */
  committed: number;
  /** Claimed by retail partners on those promotions, net of amounts the partner conceded (recovered). Void claims excluded. */
  claimed: number;
  /** Settlement allocations that are not reversed. */
  settled: number;
  /** cap − committed (negative when over-committed). */
  available: number;
  /** committed ÷ cap, unrounded: the tone, the Budget Guardian and the rules verdict compare it with their thresholds. */
  utilisation: number;
  /** A plan being built, not yet committing (0 when none). */
  preview: number;
  committedWithPreview: number;
  availableWithPreview: number;
  utilisationWithPreview: number;
  tone: EnvelopeTone;
  committingPromotionIds: Id[];
}

export interface EnvelopeThresholds {
  /** Policy.envelopeWarnPct: attention from this share (inclusive). */
  warnPct: number;
  /** Policy.envelopeHoldPct: critical above this share (exclusive). */
  holdPct: number;
}

export const DEFAULT_ENVELOPE_THRESHOLDS: EnvelopeThresholds = { warnPct: 0.9, holdPct: 1 };

export const thresholdsFromPolicy = (p: Pick<Policy, "envelopeWarnPct" | "envelopeHoldPct">): EnvelopeThresholds => ({ warnPct: p.envelopeWarnPct, holdPct: p.envelopeHoldPct });

/** Same rule as the EnvelopeBar geometry and the Budget Guardian: attention at ≥ warn, critical above hold. */
export function envelopeTone(usedShare: number, t: EnvelopeThresholds = DEFAULT_ENVELOPE_THRESHOLDS): EnvelopeTone {
  if (usedShare > t.holdPct) return "critical";
  if (usedShare >= t.warnPct) return "attention";
  return "normal";
}

/**
 * A settlement that settles money: not reversed, and not a posting set reversed before posting (D67, whatever its legacy
 * projection reads, D74). Every "settled" figure counts only these (envelopes, the money trail, claim packs, the
 * Kissflow derived Settled_Amount): the six overnight sets reversed before posting keep status "approved" (D62; story-01, D116).
 */
export const settlesMoney = (s: Pick<Settlement, "status" | "postingSet">): boolean => s.status !== "reversed" && s.postingSet?.parkStatus !== "reversed";

/** BR2 on the activity spine (D62/D95): from funds review to completed, never cancelled or retired. */
export const isCommitting = (p: Promotion): boolean => isCommitted(p);

/** What a promotion would add to its envelope if it were submitted now: 0 when it already commits or can no longer commit. */
export function previewAmount(p: Promotion): number {
  return isInPlanning(p) ? p.plannedSpend : 0;
}

export function envelopePosition(env: SupportEnvelope, w: EnvelopeWorld, opts: { preview?: number; thresholds?: EnvelopeThresholds } = {}): EnvelopePosition {
  const onEnvelope = w.promotions.filter((p) => p.envelopeId === env.id);
  const committing = onEnvelope.filter(isCommitting);
  const promoIds = new Set(onEnvelope.map((p) => p.id));
  const liveClaims = new Set(w.claims.filter((c) => c.status !== "void").map((c) => c.id));
  const lines = w.claimLines.filter((l) => l.promotionId !== null && promoIds.has(l.promotionId) && liveClaims.has(l.claimId));
  const lineIds = new Set(lines.map((l) => l.id));
  // Money rounds to the fils; the utilisation shares stay unrounded (rounding them would move threshold decisions).
  const committed = round(sum(committing.map((p) => p.plannedSpend)), 2);
  const claimed = round(sum(lines.map((l) => l.claimedAmount - l.recoveredAmount)), 2);
  const settled = round(sum(w.settlements.filter(settlesMoney).flatMap((s) => s.allocations).filter((a) => lineIds.has(a.lineId)).map((a) => a.amount)), 2);
  const preview = round(Math.max(0, opts.preview ?? 0), 2);
  const withPreview = round(committed + preview, 2);
  const utilisationWithPreview = env.cap > 0 ? withPreview / env.cap : 0;
  return {
    envelopeId: env.id,
    cap: env.cap,
    committed,
    claimed,
    settled,
    available: round(env.cap - committed, 2),
    utilisation: env.cap > 0 ? committed / env.cap : 0,
    preview,
    committedWithPreview: withPreview,
    availableWithPreview: round(env.cap - withPreview, 2),
    utilisationWithPreview,
    tone: envelopeTone(utilisationWithPreview, opts.thresholds),
    committingPromotionIds: committing.map((p) => p.id)
  };
}

/** The position of a promotion's envelope "with this plan" (the builder's live budget bar). */
export function envelopeWithPlan(p: Promotion, envelopes: readonly SupportEnvelope[], w: EnvelopeWorld, thresholds?: EnvelopeThresholds): EnvelopePosition {
  const env = envelopes.find((e) => e.id === p.envelopeId);
  if (env === undefined) throw new Error(`envelope ${p.envelopeId} not found`);
  return envelopePosition(env, w, { preview: previewAmount(p), thresholds });
}
