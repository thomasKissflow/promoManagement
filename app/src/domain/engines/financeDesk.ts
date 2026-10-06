// The finance review desk's facts on the new spine (rebase design v2 §2.4 ACT.FIN, §4 matching / anomalies / Settler,
// §5 Claims Analyst; D29, D55, D63). One row per claimed line: on a deduction-claimed activity the lines of every
// deduction linked to it (D63), with their match status, confidence, checks and anomalies; on an activity claimed through
// execution its activity lines' own claims and proof. The rows feed the line-state → decision rules (financeReview.ts),
// the Settler's limit and the Exception Queue Worker's re-check, so the screen, the agent runtime and the tests read the
// same facts. Pure.
import type { ActivityStageCode, Claim, DisputeStatus, Id, MatchStatus, PolicySetting, ProofStatus, TradeActivity, World } from "@/domain/types";
import { activityLineAnomalies, deductionLineAnomalies, type SpineAnomalyWorld } from "./anomalies";
import { round, sum } from "./common";
import { financeLineState, settlerMayCompleteFinanceReview, type FinanceLineFacts, type FinanceLineState, type SettlerFinanceVerdict } from "./financeReview";
import { matchClaimLine, type MatchChecks, type MatchWorld } from "./matching";
import { claimFeedsActivity } from "./postingRound";

export type FinanceDeskWorld = MatchWorld & SpineAnomalyWorld & Pick<World, "disputes">;

/** A dispute still open (not resolved or written off). */
export const OPEN_DISPUTE_STATUSES: ReadonlySet<DisputeStatus> = new Set<DisputeStatus>(["raised", "with_retailer", "responded"]);

export interface FinanceLineRow extends FinanceLineFacts {
  source: "deduction" | "execution";
  /** The deduction the line belongs to; null on an execution claim. */
  claimId: Id | null;
  description: string;
  activityLineIds: Id[];
  recovered: number;
  writtenOff: number;
  /** Deduction lines: the matching engine's confidence and checks now (execution lines: null). */
  confidence: number | null;
  checks: MatchChecks | null;
  matchStatus: MatchStatus | null;
  matchReason: string | null;
  duplicateOfLineId: Id | null;
  /** The evidence gate's proven amount on the line (deduction lines), else null. */
  provenAmount: number | null;
  anomalies: Array<{ kind: string; message: string; amount: number }>;
  openDisputeIds: Id[];
  /** Execution lines: the proof reference and its status. */
  proofRef: string | null;
  proofStatus: ProofStatus | null;
  state: FinanceLineState;
}

const fils = (x: number) => round(x, 2);
const proofCounts = (s: ProofStatus | null, ref: string | null) => s === "submitted" || s === "verified" || (s !== "rejected" && (ref ?? "") !== "");

/** The deductions whose lines feed the activity: every non-void deduction linked to it (D63). */
export function linkedDeductions(w: Pick<World, "claims">, activityId: Id): Claim[] {
  return w.claims.filter((c) => c.deduction !== undefined && claimFeedsActivity(c, activityId));
}

/**
 * The claimed lines finance decides on. A deduction line is held while money on it is neither accepted, disputed,
 * recovered nor written off; an anomaly counts only while money on it is still undecided (an accepted line was cleared
 * by the Settler, which never clears an anomaly, or by a person who did). An execution line is accepted when its proof
 * is attached and held otherwise.
 */
export function financeLinesOf(w: FinanceDeskWorld, activity: TradeActivity): FinanceLineRow[] {
  const deductions = linkedDeductions(w, activity.id);
  if (activity.tradeActivity.deduction.claimSource === "deduction" || deductions.length > 0) {
    const ids = new Set(deductions.map((c) => c.id));
    return w.claimLines
      .filter((l) => ids.has(l.claimId))
      .sort((a, b) => a.claimId.localeCompare(b.claimId) || a.lineNo - b.lineNo)
      .map((l): FinanceLineRow => {
        const m = matchClaimLine(w, l.id);
        const anomalies = deductionLineAnomalies(w, l.id).map((a) => ({ kind: a.kind, message: a.message, amount: a.amount }));
        const held = Math.max(0, fils(l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount));
        const duplicate = l.match?.matchStatus === "duplicate";
        const open = w.disputes.filter((d) => d.claimLineId === l.id && OPEN_DISPUTE_STATUSES.has(d.status));
        const facts: FinanceLineFacts = {
          lineId: l.id, claimed: l.claimedAmount, accepted: l.acceptedAmount, held, disputed: l.disputedAmount, duplicate, claimChange: false,
          anomaly: anomalies.some((a) => a.kind !== "duplicate") && held > 0,
          proofDisputed: fils(sum(open.filter((d) => d.reason === "missing_evidence").map((d) => d.amount)))
        };
        return {
          ...facts,
          source: "deduction",
          claimId: l.claimId,
          description: l.description,
          activityLineIds: l.promotionLineIds,
          recovered: l.recoveredAmount,
          writtenOff: l.writtenOffAmount,
          confidence: m.confidence,
          checks: m.checks,
          matchStatus: l.match?.matchStatus ?? null,
          matchReason: l.match?.matchReason ?? null,
          duplicateOfLineId: l.match?.duplicateOfLineId ?? m.duplicateOfLineId,
          provenAmount: m.gate.provenAmount,
          anomalies,
          openDisputeIds: open.map((d) => d.id),
          proofRef: null,
          proofStatus: null,
          state: financeLineState(facts)
        };
      });
  }
  const lines = w.promotionLines.filter((l) => l.promotionId === activity.id && (l.tradeLine?.claim.claimAmountGross ?? 0) > 0);
  const anomalies = activityLineAnomalies(activity, w.promotionLines, w);
  return lines.map((l): FinanceLineRow => {
    const c = l.tradeLine?.claim;
    const gross = c?.claimAmountGross ?? 0;
    const ok = proofCounts(c?.proofStatus ?? null, c?.proofRef ?? null);
    const own = anomalies.filter((a) => a.activityLineId === l.id).map((a) => ({ kind: a.kind, message: a.message, amount: a.amount }));
    const facts: FinanceLineFacts = { lineId: l.id, claimed: gross, accepted: ok ? gross : 0, held: ok ? 0 : gross, disputed: 0, duplicate: false, claimChange: false, anomaly: own.length > 0 };
    return {
      ...facts,
      source: "execution", claimId: null, description: l.tradeLine?.description ?? l.note ?? l.id, activityLineIds: [l.id], recovered: 0, writtenOff: 0, confidence: null, checks: null,
      matchStatus: null, matchReason: null, duplicateOfLineId: null, provenAmount: null, anomalies: own, openDisputeIds: [], proofRef: c?.proofRef ?? null, proofStatus: c?.proofStatus ?? null,
      state: financeLineState(facts)
    };
  });
}

export interface FinanceLineTotals {
  claimed: number;
  accepted: number;
  held: number;
  disputed: number;
  /** Of `disputed`, the amount in open missing-evidence disputes (proof still awaited; story-04). */
  proofDisputed: number;
  recovered: number;
  /** Lines in each state. */
  byState: Record<FinanceLineState, number>;
}

export function financeLineTotals(rows: readonly FinanceLineRow[]): FinanceLineTotals {
  const byState: Record<FinanceLineState, number> = { accepted: 0, held: 0, disputed: 0, changed: 0, open: 0 };
  for (const r of rows) byState[r.state] += 1;
  return {
    claimed: fils(sum(rows.map((r) => r.claimed))), accepted: fils(sum(rows.map((r) => r.accepted))), held: fils(sum(rows.map((r) => r.held))),
    disputed: fils(sum(rows.map((r) => r.disputed))), proofDisputed: fils(sum(rows.map((r) => r.proofDisputed ?? 0))), recovered: fils(sum(rows.map((r) => r.recovered))), byState
  };
}

/**
 * The Settler's verdict on an activity at finance review: the deduction lines linked to it (an activity claimed through
 * execution has none, so the Settler never completes it), each with every anomaly on it and its open disputes. The
 * services, the agent runtime and the desk all ask this one function. "Send to posting" only; it clears, it never posts
 * (D29, D55).
 */
export function settlerFinanceVerdict(
  w: FinanceDeskWorld,
  activity: TradeActivity,
  settings: readonly PolicySetting[],
  limits: { minConfidence: number; valueLimit: number },
  stage: ActivityStageCode = activity.tradeActivity.stageCode
): SettlerFinanceVerdict {
  const rows = financeLinesOf(w, activity).filter((r) => r.source === "deduction");
  // The Settler reads every anomaly on the line, cleared money or not, and every open dispute (D55: nothing disputed or anomalous).
  const lines = rows.map((r): FinanceLineFacts => ({ ...r, anomaly: r.anomalies.some((a) => a.kind !== "duplicate"), openDispute: r.openDisputeIds.length > 0 }));
  return settlerMayCompleteFinanceReview({ stageCode: stage, settings, minConfidence: limits.minConfidence, valueLimit: limits.valueLimit, lines, confidences: rows.map((r) => r.confidence ?? 0) });
}
