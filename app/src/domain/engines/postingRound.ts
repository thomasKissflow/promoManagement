// Posting rounds on the trade activity (rebase design v2 §2.10, §3.5, §4 posting sets, D54, D67, D73). A round is the
// settled lines of one finance-review pass; the Phase 1 split (posting.ts) turns it into at most four documents. The
// fund check reads the principal's fund position with the pipeline excluding this item. Parking on entry to posting
// approval and posting on approval are idempotent by key; a send-back reverses the parked set first; a reversed set is
// never posted. Every ERP number is simulated. Claim packs and the money trail sum posted rounds only. Pure.
import type {
  Claim, ClaimLine, Id, IsoDateTime, ParkStatus, PostingLine, PostingSetFields, Promotion, PromotionLine, Settlement, TradeActivity, World
} from "@/domain/types";
import { ACTIVITY_STAGE_CODES } from "@/domain/types";
import { POLICY_DEFAULTS } from "./agents/policy";
import { round, sum } from "./common";
import { envelopePosition, type EnvelopeWorld } from "./envelope";
import { matchClaimLine, type MatchWorld } from "./matching";
import { postingSplit, principalMarginFor, type PostingConfig, type PostingInput, type PostingPreview } from "./posting";
import { lineTaxClass } from "./tax";

// ── The fund position (D73) ───────────────────────────────────────────────────────────────────────────────────────

/** Past ACT.APPROVED and not yet posting-approved: from customer acceptance up to and including posting approval. */
export const FUND_PIPELINE_STAGES = ACTIVITY_STAGE_CODES.slice(ACTIVITY_STAGE_CODES.indexOf("ACT.ACCEPT"), ACTIVITY_STAGE_CODES.indexOf("ACT.POST_APPR") + 1);

export type FundWorld = EnvelopeWorld & Pick<World, "supportEnvelopes" | "principalMargins">;

export interface FundPosition {
  envelopeId: Id;
  /** The envelope's available amount (cap − committed, the envelope engine). */
  available: number;
  /** R of the principal's other activities on the envelope in the pipeline stages, on their planned base (this item excluded). */
  pipeline: number;
  pipelineItems: Array<{ activityId: Id; recovery: number }>;
}

/** R = c × (1 − m) × planned base for an activity not yet posting-approved (the planned spend excludes tax). */
export function plannedRecovery(p: TradeActivity, margins: World["principalMargins"]): number {
  const m = principalMarginFor(margins, p.principalId, p.tradeActivity.activityTypeId, p.tradeActivity.activityClass).pct;
  return round(((p.tradeActivity.cofundingPct ?? 0) / 100) * (1 - m / 100) * p.plannedSpend, 2);
}

/**
 * D73 (proposed): the fund the activity draws on is its support envelope. Available = cap − committed (the envelope
 * engine); pipeline = the planned recovery of the principal's other activities on that envelope from ACT.ACCEPT to
 * ACT.POST_APPR. Committed already holds those plans, so the test is the stricter reading. Null when there is no
 * envelope (the fund check reads NA).
 */
export function fundPosition(activity: Pick<Promotion, "id" | "envelopeId" | "principalId">, w: FundWorld): FundPosition | null {
  const env = w.supportEnvelopes.find((e) => e.id === activity.envelopeId);
  if (env === undefined) return null;
  const pos = envelopePosition(env, w);
  const items = w.promotions
    .filter((p): p is TradeActivity => p.tradeActivity !== undefined && p.id !== activity.id && p.envelopeId === env.id && p.principalId === activity.principalId)
    .filter((p) => FUND_PIPELINE_STAGES.includes(p.tradeActivity.stageCode))
    .map((p) => ({ activityId: p.id, recovery: plannedRecovery(p, w.principalMargins) }));
  return { envelopeId: env.id, available: pos.available, pipeline: round(sum(items.map((x) => x.recovery)), 2), pipelineItems: items };
}

// ── The round's posting input ─────────────────────────────────────────────────────────────────────────────────────

export type PostingRoundData = PostingConfig & Pick<World, "principals" | "legalEntities" | "retailPartners">;

/** One settled deduction line of the round: its gross and the activity lines it claims against (their tax class applies). */
export interface RoundLine {
  lineId: Id;
  gross: number;
  activityLineIds: Id[];
}

/** The settled lines of a settlement (its allocations), with the activity lines each claim line points at. */
export function roundLinesOf(s: Pick<Settlement, "allocations">, claimLines: readonly Pick<ClaimLine, "id" | "promotionLineIds">[]): RoundLine[] {
  return s.allocations.map((a) => ({ lineId: a.lineId, gross: a.amount, activityLineIds: claimLines.find((l) => l.id === a.lineId)?.promotionLineIds ?? [] }));
}

/** The split's input for one round: the activity's co-funding, type, posting class, principal, entity, customer country and fund position. */
export function postingInputForRound(activity: TradeActivity, lines: readonly RoundLine[], activityLines: readonly PromotionLine[], data: PostingRoundData, fund: FundPosition | null): PostingInput {
  const ta = activity.tradeActivity;
  const principal = data.principals.find((p) => p.id === activity.principalId);
  const entity = data.legalEntities.find((e) => e.id === ta.legalEntityId);
  if (principal === undefined || entity === undefined) throw new Error(`posting round for ${activity.id}: principal or legal entity missing`);
  const partner = data.retailPartners.find((r) => r.id === activity.partnerId);
  return {
    itemId: activity.id,
    lines: lines.map((l) => {
      const al = activityLines.find((x) => l.activityLineIds.includes(x.id));
      return { id: l.lineId, amount: l.gross, classCode: al?.tradeLine?.taxClass ?? lineTaxClass({ entity }).classCode };
    }),
    cofundingPct: ta.cofundingPct ?? 0,
    activityTypeId: ta.activityTypeId,
    activityClass: ta.activityClass,
    postingClass: ta.postingClass,
    principal,
    entity,
    customerCountry: partner?.originCountry ?? entity.country,
    fund: fund === null ? null : { available: fund.available, pipeline: fund.pipeline }
  };
}

/** The four-document split of one round (Phase 1 engine on the round's settled lines). */
export function previewRound(activity: TradeActivity, lines: readonly RoundLine[], activityLines: readonly PromotionLine[], data: PostingRoundData, fund: FundPosition | null): PostingPreview {
  return postingSplit(postingInputForRound(activity, lines, activityLines, data, fund), data);
}

// ── Posting sets and lines (D67) ─────────────────────────────────────────────────────────────────────────────────

export type PostingOp = "park" | "post";

/** `<activity>:R<round>:A<attempt>:<op>`; a repeat with the same key writes nothing. */
export const postingIdempotencyKey = (activityId: Id, round: number, attempt: number, op: PostingOp): string => `${activityId}:R${round}:A${attempt}:${op}`;

const DOC_CODE: Record<PostingLine["document"], string> = { customer_credit_note: "CN", principal_debit_note: "DN", principal_fund_draw: "FD", distributor_share: "DS", margin_adjustment: "MA" };

/** Simulated ERP numbers: the credit note keeps the CN sequence; the other documents get "SIM-<code>-<set number>". */
export function simulatedErpNumber(setId: Id, document: PostingLine["document"], creditNoteId: Id | null): string {
  if (document === "customer_credit_note" && creditNoteId !== null) return creditNoteId;
  return `SIM-${DOC_CODE[document]}-${setId.replace(/^STL-/, "")}`;
}

export interface PostingSetOptions {
  setId: Id;
  activity: TradeActivity;
  round: number;
  attempt: number;
  parkStatus: ParkStatus;
  creditNoteId: Id | null;
  preRebase: boolean;
  parkedAt: IsoDateTime | null;
  postedAt: IsoDateTime | null;
  postedById: Id | null;
  reversal?: { reason: string; at: IsoDateTime };
  /** The customer's settlement account (the credit note's account). */
  customerAccount: string | null;
}

/** A PG Posting Set and its PG Posting Lines (one per document) from the split. ERP numbers only once parked. */
export function postingSetFrom(preview: PostingPreview, o: PostingSetOptions): PostingSetFields {
  const numbered = o.parkStatus === "parked" || o.parkStatus === "posted" || (o.parkStatus === "reversed" && o.parkedAt !== null);
  const lines: PostingLine[] = preview.documents.map((d, i) => ({
    id: `${o.setId}-D${i + 1}`,
    postingSetId: o.setId,
    document: d.kind,
    docType: d.documentType,
    postingKey: d.postingKey,
    taxCode: d.taxCode,
    taxCalculated: d.tax > 0,
    account: d.kind === "customer_credit_note" ? o.customerAccount : d.account,
    amountBase: d.net,
    taxAmount: d.tax,
    amountGross: d.amount,
    activityLineId: null,
    erpDocNo: numbered ? simulatedErpNumber(o.setId, d.kind, o.creditNoteId) : null,
    status: o.parkStatus
  }));
  return {
    source: "activity",
    activityId: o.activity.id,
    round: o.round,
    attempt: o.attempt,
    legalEntityId: o.activity.tradeActivity.legalEntityId,
    currency: o.activity.tradeActivity.currency,
    totalGross: preview.totals.gross,
    totalBase: preview.totals.base,
    totalTax: preview.totals.tax,
    recoveryMethod: preview.method,
    fundCheck: preview.fundCheck,
    parkStatus: o.parkStatus,
    erpDocNumbers: numbered ? lines.map((l) => l.erpDocNo).join(" · ") : null,
    preRebase: o.preRebase,
    idempotencyKey: postingIdempotencyKey(o.activity.id, o.round, o.attempt, o.parkStatus === "posted" ? "post" : "park"),
    parkedAt: o.parkedAt,
    postedAt: o.postedAt,
    postedById: o.postedById,
    reversed: o.reversal !== undefined,
    reversalReason: o.reversal?.reason ?? null,
    reversedAt: o.reversal?.at ?? null,
    lines
  };
}

/**
 * The next round and attempt for an activity (D67): after a reversed set of a round not yet posted, the same round with
 * attempt + 1; otherwise the round after the last posted one, attempt 1.
 */
export function nextPostingRound(sets: readonly PostingSetFields[], activityId: Id): { round: number; attempt: number } {
  const own = sets.filter((s) => s.activityId === activityId);
  const posted = own.filter((s) => s.parkStatus === "posted").map((s) => s.round);
  const lastPosted = posted.length === 0 ? 0 : Math.max(...posted);
  const open = own.filter((s) => s.round > lastPosted);
  if (open.length === 0) return { round: lastPosted + 1, attempt: 1 };
  const round = Math.min(...open.map((s) => s.round));
  return { round, attempt: Math.max(...open.filter((s) => s.round === round).map((s) => s.attempt)) + 1 };
}

export type ParkDecision = { action: "park"; key: string } | { action: "repeat"; key: string; set: PostingSetFields } | { action: "refuse"; reason: string };

/** Park on entry to posting approval: a set with the same key already parked or posted is a repeat that writes nothing. */
export function parkDecision(sets: readonly PostingSetFields[], activityId: Id, round: number, attempt: number): ParkDecision {
  const key = postingIdempotencyKey(activityId, round, attempt, "park");
  const same = sets.find((s) => s.activityId === activityId && s.round === round && s.attempt === attempt);
  if (same === undefined) return { action: "park", key };
  if (same.parkStatus === "reversed") return { action: "refuse", reason: `Round ${round} attempt ${attempt} was reversed: the next entry parks attempt ${attempt + 1}.` };
  return { action: "repeat", key, set: same };
}

export type PostDecision = { action: "post"; key: string } | { action: "repeat"; key: string } | { action: "refuse"; reason: string };

/** Post on approval: a reversed set is refused; a posted one is a no-op that returns the same ERP numbers. */
export function postDecision(set: Pick<PostingSetFields, "activityId" | "round" | "attempt" | "parkStatus">): PostDecision {
  const key = postingIdempotencyKey(set.activityId, set.round, set.attempt, "post");
  if (set.parkStatus === "reversed") return { action: "refuse", reason: "A reversed posting set cannot be posted (D67)." };
  if (set.parkStatus === "posted") return { action: "repeat", key };
  if (set.parkStatus !== "parked") return { action: "refuse", reason: "Only a parked posting set can be posted." };
  return { action: "post", key };
}

/** A send-back from posting approval reverses the parked set first (documents kept); a posted set cannot be reversed (D36). */
export function reverseDecision(set: Pick<PostingSetFields, "parkStatus">): { ok: boolean; reason: string } {
  if (set.parkStatus === "posted") return { ok: false, reason: "A posted set cannot be reversed: cancel after posting is not allowed (D36)." };
  if (set.parkStatus === "reversed") return { ok: false, reason: "Already reversed." };
  return { ok: true, reason: "Reversed before posting: the documents are kept, nothing posts." };
}

// ── Posted rounds: claim packs and the money trail ────────────────────────────────────────────────────────────────

export type PostedWorld = MatchWorld & Pick<World, "claimPacks" | "settlements">;

export interface PostedRoundFigures {
  claimPackId: Id;
  /** Σ Total_Gross of the pack's activities' posted rounds (never parked or reversed). */
  amount: number;
  byMechanic: Array<{ mechanicId: Id; amount: number }>;
  /** Posted amount backed by proof ÷ posted amount (1 when nothing is posted). */
  evidenceCoverage: number;
  meetsCoveragePolicy: boolean;
  postingSetIds: Id[];
  rounds: Array<{ postingSetId: Id; activityId: Id; round: number; gross: number; preRebase: boolean }>;
}

/** Posted posting sets of some activities. */
export function postedSets(settlements: readonly Settlement[], activityIds: readonly Id[]): Array<Settlement & { postingSet: PostingSetFields }> {
  return settlements.filter((s): s is Settlement & { postingSet: PostingSetFields } => s.postingSet !== undefined && s.postingSet.parkStatus === "posted" && activityIds.includes(s.postingSet.activityId));
}

/** Claim pack figures from posted rounds (D54, T3.2-10): CP-2026-014 = Round 1 22,800 + Round 2 421,400 after Act 3. */
export function postedRoundFigures(w: PostedWorld, claimPackId: Id, minEvidenceCoverage: number = POLICY_DEFAULTS.principal_reporter.minEvidenceCoverage): PostedRoundFigures {
  const pack = w.claimPacks.find((p) => p.id === claimPackId);
  if (pack === undefined) throw new Error(`claim pack ${claimPackId} not found`);
  const sets = postedSets(w.settlements, pack.promotionIds).sort((a, b) => a.postingSet.activityId.localeCompare(b.postingSet.activityId) || a.postingSet.round - b.postingSet.round);
  const byMech = new Map<Id, number>();
  let covered = 0;
  for (const s of sets) {
    for (const a of s.allocations) {
      const line = w.claimLines.find((l) => l.id === a.lineId);
      if (line !== undefined) {
        byMech.set(line.mechanicId, round((byMech.get(line.mechanicId) ?? 0) + a.amount, 2));
        covered += Math.min(a.amount, matchClaimLine(w, line.id).gate.provenAmount);
        continue;
      }
      // A round claimed through execution (D79) allocates by activity line: its mechanic is the line's, and it is proven
      // when the line's proof is attached or verified (the proof gate passed at submit).
      const own = w.promotionLines.find((l) => l.id === a.lineId && l.promotionId === s.postingSet.activityId);
      if (own === undefined) continue;
      byMech.set(own.mechanicId, round((byMech.get(own.mechanicId) ?? 0) + a.amount, 2));
      const c = own.tradeLine?.claim;
      const proven = c !== undefined && c.proofStatus !== "rejected" && (c.proofStatus === "submitted" || c.proofStatus === "verified" || (c.proofRef ?? "") !== "");
      if (proven) covered += a.amount;
    }
  }
  const amount = round(sum(sets.map((s) => s.postingSet.totalGross)), 2);
  const evidenceCoverage = amount > 0 ? round(covered / amount, 4) : 1;
  return {
    claimPackId,
    amount,
    byMechanic: [...byMech.entries()].map(([mechanicId, v]) => ({ mechanicId, amount: v })),
    evidenceCoverage,
    meetsCoveragePolicy: evidenceCoverage >= minEvidenceCoverage,
    postingSetIds: sets.map((s) => s.id),
    rounds: sets.map((s) => ({ postingSetId: s.id, activityId: s.postingSet.activityId, round: s.postingSet.round, gross: s.postingSet.totalGross, preRebase: s.postingSet.preRebase }))
  };
}

// ── The next round's lines (T3.3) ─────────────────────────────────────────────────────────────────────────────────

export type RoundWorld = Pick<World, "claims" | "claimLines" | "settlements" | "promotionLines">;

/** A deduction feeds an activity's rounds once its link is applied (D63); a legacy claim through its promotion. A void claim never. */
export function claimFeedsActivity(c: Pick<Claim, "status" | "promotionId" | "deduction">, activityId: Id): boolean {
  if (c.status === "void") return false;
  return c.deduction === undefined ? c.promotionId === activityId : c.deduction.linkedActivityIds.includes(activityId);
}

/** A settlement that settles money: not reversed, and not a posting set reversed before posting (D67, whatever its legacy projection reads, D74). */
export const settlesMoney = (s: Pick<Settlement, "status" | "postingSet">): boolean => s.status !== "reversed" && s.postingSet?.parkStatus !== "reversed";

/** What is already settled on a line (a claim line, or an activity line for an execution round). */
export function settledOnLine(settlements: readonly Settlement[], lineId: Id): number {
  return round(sum(settlements.filter(settlesMoney).flatMap((s) => s.allocations).filter((a) => a.lineId === lineId).map((a) => a.amount)), 2);
}

export interface OpenRound {
  /** The deduction the round's settlement row names: the one whose link moved the activity, else the first with money; null for an execution round. */
  claimId: Id | null;
  source: "deduction" | "execution";
  lines: RoundLine[];
  gross: number;
}

/**
 * The lines the next posting round settles (D54, D63): on a deduction-claimed activity, the accepted and not yet settled
 * amount of every line of the deductions linked to it (a duplicate or disputed amount is never accepted, so it never
 * posts); on an activity claimed through execution, each activity line's claimed gross not yet settled. Pure.
 */
export function openRoundLines(w: RoundWorld, activity: TradeActivity): OpenRound {
  const ta = activity.tradeActivity;
  const claims = w.claims.filter((c) => claimFeedsActivity(c, activity.id));
  if (ta.deduction.claimSource === "deduction" || claims.length > 0) {
    const lines: Array<RoundLine & { claimId: Id }> = [];
    for (const c of claims)
      for (const l of w.claimLines.filter((x) => x.claimId === c.id).sort((a, b) => a.lineNo - b.lineNo)) {
        const open = round(l.acceptedAmount - settledOnLine(w.settlements, l.id), 2);
        if (open > 0) lines.push({ lineId: l.id, gross: open, activityLineIds: l.promotionLineIds, claimId: c.id });
      }
    const primary = lines.some((l) => l.claimId === ta.deduction.deductionId) ? ta.deduction.deductionId : (lines[0]?.claimId ?? ta.deduction.deductionId ?? null);
    return { claimId: primary, source: "deduction", lines: lines.map(({ claimId: _c, ...l }) => l), gross: round(sum(lines.map((l) => l.gross)), 2) };
  }
  const lines: RoundLine[] = w.promotionLines
    .filter((l) => l.promotionId === activity.id && (l.tradeLine?.claim.claimAmountGross ?? 0) > 0)
    .map((l) => ({ lineId: l.id, gross: round((l.tradeLine?.claim.claimAmountGross ?? 0) - settledOnLine(w.settlements, l.id), 2), activityLineIds: [l.id] }))
    .filter((l) => l.gross > 0);
  return { claimId: null, source: "execution", lines, gross: round(sum(lines.map((l) => l.gross)), 2) };
}
