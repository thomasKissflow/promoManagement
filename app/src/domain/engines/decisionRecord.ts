// The decisions of record of one promotion, in time order (close fix-B, D113): every reader of decision history and
// decision time (the approval trail, the Approver's History and average decision time, the Activity 360's decision
// notes, the cockpit's "reviewed before next" and the terms queue) reads them from here, so a level approval on the
// new spine counts wherever a legacy authority decision used to.
//
// A trade activity's decisions are its records, the same on both stores (the Kissflow reader maps them from the
// activity rows, Level_n_Approved_By / _On, Principal_Decision and the PG Posting Set):
//   funds review         the legacy funds entry (Funds_Approved_On / Funds_Decision_Note stay the funds decision of record)
//   level n              each activity.l<n>_approved row (never cleared: a resubmit or a send-back that runs the level
//                        again keeps the earlier pass on record, regress-02); a stamp levels[n].approvedById / approvedAt
//                        with no row of its own (a decision taken in the native form) is read as well
//   principal approval   each activity.principal_approved / _disputed row; principalDecision when it has no row
//   finance review       the activity's finance review rows (activity.finance_decided: who, when, the outcomes and
//                        the comments); a round from before the rebase has none, so its settlement (approvedBy /
//                        approvedAt) is its finance review of record. A set parked when a rework arm joins is parked
//                        by whoever closed the arm, so the set is not the finance review of an in-session round.
//   re-approval n        the activity's activity.r<n>_approved rows (ACT.R1–R4 after a finance change; Kissflow keeps no
//                        stamp for them, the PG Activity Log row is their record on both stores)
//   posting approval     the round's postedById / postedAt (posting approval stays human, D29)
//   principal acceptance acceptance.decidedById / decidedAt
// The legacy authority entries of a trade activity are left out: they name the pre-rebase approver, and the routing of
// record names who decided each level (review finding 12; the Activity 360 already read it so). A promotion off the
// spine keeps its legacy trail as it is.
import { CONFIG_LABELS, type Actor, type ApprovalEntry, type DisputeRouteReason, type Id, type IsoDateTime, type Promotion, type World } from "@/domain/types";
import { isTradeActivity } from "./activity";
import { hasApproval } from "./stagePredicates";

export type DecisionStep = "funds" | "authority" | "level" | "principal" | "finance_review" | "reapproval" | "posting" | "acceptance";
export type DecisionOutcome = ApprovalEntry["decision"] | "disputed";

export interface DecisionOfRecord {
  step: DecisionStep;
  /** The approval level, for a level decision or a re-approval. */
  level: number | null;
  outcome: DecisionOutcome;
  /** Who decided; null when the record does not say (a pre-rebase posting round has no posting approver of record). */
  by: Actor | null;
  at: IsoDateTime;
  note: string | null;
  /** The settlement (PG Posting Set) behind a finance review or posting decision. */
  ref: Id | null;
  /** The outcomes decided, in words, when the record says more than the outcome ("Insufficient proof + Send to posting"). */
  detail: string | null;
  /** The posting round, for finance review and posting decisions. */
  round: number | null;
  /** A round posted or reversed before the rebase (D54, D64): its posting approver is not on record. */
  preRebase: boolean;
}

const human = (personId: Id): Actor => ({ kind: "human", personId });

/** The approval-phase steps: funds review, authority (legacy), the levels and the principal's approval. */
export const APPROVAL_PHASE_STEPS: ReadonlySet<DecisionStep> = new Set(["funds", "authority", "level", "principal"]);

export type DecisionLog = Pick<World, "activity">;

const sameInstant = (a: IsoDateTime, b: IsoDateTime): boolean => Date.parse(a) === Date.parse(b);

/**
 * The instant the proof phase began: the activity's first ERP completion (activity.erp_completed, ACT.ERP → P_ACCEPT).
 * A principal row at or after it is the proof acceptance (accepted, or a proof dispute), never the plan approval at
 * ACT.PRINCIPAL, which only ever comes before the money moves. Null while nothing has posted.
 */
export function proofPhaseFrom(rows: ReadonlyArray<{ action: string; at: IsoDateTime }>): number | null {
  const erp = rows.filter((r) => r.action === "activity.erp_completed").map((r) => Date.parse(r.at));
  return erp.length === 0 ? null : Math.min(...erp);
}
const actorId = (a: Actor | null): Id | null => (a?.kind === "human" ? a.personId : null);

/**
 * The approval phase of record: funds review, the levels (or the legacy authority step off the spine) and the principal.
 * Levels and the principal come from their activity rows, which neither a resubmit nor a send-back clears, so every pass
 * stays on record; a stamp is read only when no row records that same decision (the same level, person and instant).
 */
export function approvalDecisionsOfRecord(p: Promotion, w: DecisionLog): DecisionOfRecord[] {
  const legacy = (a: ApprovalEntry): DecisionOfRecord => ({ step: a.step, level: null, outcome: a.decision, by: human(a.byId), at: a.at, note: a.note, detail: null, ref: null, round: null, preRebase: false });
  if (!isTradeActivity(p)) return p.approvals.map(legacy).sort(byTime);
  const ta = p.tradeActivity;
  const out: DecisionOfRecord[] = p.approvals.filter((a) => a.step === "funds").map(legacy);
  const rows = w.activity.filter((e) => e.recordRef.kind === "promotion" && e.recordRef.id === p.id);
  const proofFrom = proofPhaseFrom(rows);
  const acc = ta.acceptance;
  // A proof dispute logs activity.principal_disputed too: it is the acceptance decision (decisionsOfRecord), not the plan's.
  const isProofRow = (e: { at: IsoDateTime }) => (proofFrom !== null && Date.parse(e.at) >= proofFrom) || (acc?.decidedAt != null && sameInstant(e.at, acc.decidedAt));
  for (const e of rows) {
    const lv = /^activity\.l([1-4])_approved$/.exec(e.action);
    if (lv !== null) out.push({ step: "level", level: Number(lv[1]), outcome: "approved", by: e.actor, at: e.at, note: e.note, detail: null, ref: null, round: null, preRebase: false });
    else if ((e.action === "activity.principal_approved" || e.action === "activity.principal_disputed") && !isProofRow(e))
      out.push({ step: "principal", level: null, outcome: e.action === "activity.principal_approved" ? "approved" : "disputed", by: e.actor, at: e.at, note: e.note, detail: null, ref: null, round: null, preRebase: false });
  }
  const recorded = (step: DecisionStep, level: number | null, personId: Id, at: IsoDateTime) => out.some((d) => d.step === step && d.level === level && actorId(d.by) === personId && sameInstant(d.at, at));
  for (const slot of ta.levels) {
    if (slot.approvedById === null || slot.approvedAt === null || recorded("level", slot.level, slot.approvedById, slot.approvedAt)) continue;
    out.push({ step: "level", level: slot.level, outcome: "approved", by: human(slot.approvedById), at: slot.approvedAt, note: null, detail: null, ref: null, round: null, preRebase: false });
  }
  const pd = ta.principalDecision;
  if (pd !== null && !recorded("principal", null, pd.byId, pd.at)) out.push({ step: "principal", level: null, outcome: pd.outcome, by: human(pd.byId), at: pd.at, note: pd.reason, detail: null, ref: null, round: null, preRebase: false });
  return out.sort(byTime);
}

export function decisionsOfRecord(p: Promotion, w: Pick<World, "settlements" | "activity">): DecisionOfRecord[] {
  const out = approvalDecisionsOfRecord(p, w);
  if (!isTradeActivity(p)) return out;
  const ta = p.tradeActivity;
  const prefix = `Finance review of ${p.name}: `;
  for (const e of w.activity) {
    if (e.action !== "activity.finance_decided" || e.recordRef.kind !== "promotion" || e.recordRef.id !== p.id) continue;
    const detail = e.summary.startsWith(prefix) ? (e.summary.slice(prefix.length).split(";")[0]?.trim() ?? null) : null;
    out.push({ step: "finance_review", level: null, outcome: "approved", by: e.actor, at: e.at, note: e.note, detail, ref: null, round: null, preRebase: false });
  }
  out.push(...reapprovalDecisions(p, w));
  for (const s of w.settlements) {
    const ps = s.postingSet;
    if (ps === undefined || ps.activityId !== p.id) continue;
    const reversed = ps.reversed ? `Round reversed${ps.reversalReason === null ? "" : `: ${ps.reversalReason}`}` : null;
    if (ps.preRebase) out.push({ step: "finance_review", level: null, outcome: "approved", by: s.approvedBy, at: s.approvedAt, note: reversed, detail: null, ref: s.id, round: ps.round, preRebase: true });
    if (ps.postedAt !== null) out.push({ step: "posting", level: null, outcome: "approved", by: ps.postedById === null ? null : human(ps.postedById), at: ps.postedAt, note: reversed, detail: null, ref: s.id, round: ps.round, preRebase: ps.preRebase });
  }
  const acc = ta.acceptance;
  if (acc !== undefined && acc.outcome !== null && acc.decidedById !== null && acc.decidedAt !== null)
    out.push({ step: "acceptance", level: null, outcome: acc.outcome === "accepted" ? "approved" : "disputed", by: human(acc.decidedById), at: acc.decidedAt, note: acc.disputeReason === null ? null : (CONFIG_LABELS.disputeReason[acc.disputeReason as DisputeRouteReason] ?? acc.disputeReason), detail: null, ref: null, round: null, preRebase: false });
  return out.sort(byTime);
}

/** The re-approvals after a finance change (ACT.R1–R4): the activity's activity.r<n>_approved rows. */
export function reapprovalDecisions(p: Promotion, w: Pick<World, "activity">): DecisionOfRecord[] {
  return w.activity.flatMap((e): DecisionOfRecord[] => {
    const r = /^activity\.r([1-4])_approved$/.exec(e.action);
    if (r === null || e.recordRef.kind !== "promotion" || e.recordRef.id !== p.id) return [];
    return [{ step: "reapproval", level: Number(r[1]), outcome: "approved", by: e.actor, at: e.at, note: e.note, detail: null, ref: null, round: null, preRebase: false }];
  });
}

function byTime(a: DecisionOfRecord, b: DecisionOfRecord): number {
  return a.at.localeCompare(b.at) || STEP_ORDER.indexOf(a.step) - STEP_ORDER.indexOf(b.step) || (a.level ?? 0) - (b.level ?? 0) || (a.round ?? 0) - (b.round ?? 0);
}
const STEP_ORDER: readonly DecisionStep[] = ["funds", "authority", "level", "principal", "finance_review", "reapproval", "posting", "acceptance"];

const approving = (d: DecisionOfRecord): boolean => d.outcome === "approved" || d.outcome === "approved_with_note";

/**
 * The authority decisions a person made (approved, sent back or rejected), each with when its step reached them: a
 * level approval on the spine, else a legacy authority entry. The step reached the approver when the decision before
 * it in the approval chain was taken: funds review for the first level (as the legacy authority step counted from the
 * funds decision), the level below for the next one; with neither on record (no funds review ran) it has no start.
 */
export function authorityDecisionsBy(p: Promotion, personId: Id, w: DecisionLog): Array<{ decision: DecisionOfRecord; since: IsoDateTime | null }> {
  const all = approvalDecisionsOfRecord(p, w);
  const funds = [...all].reverse().find((d) => d.step === "funds" && approving(d)) ?? null;
  return all
    .filter((d) => (d.step === "level" || d.step === "authority") && d.by?.kind === "human" && d.by.personId === personId)
    .map((d) => {
      if (d.step === "authority") return { decision: d, since: funds?.at ?? null };
      const below = all.filter((x) => x.step === "level" && (x.level ?? 0) < (d.level ?? 0) && x.at <= d.at).at(-1);
      return { decision: d, since: below?.at ?? funds?.at ?? null };
    });
}

/**
 * When the plan was finally approved: the last approving decision of the approval phase (the principal's approval, the
 * last level, else funds review). Null until the plan is approved.
 */
export function finalApprovalAt(p: Promotion, w: DecisionLog): IsoDateTime | null {
  if (!hasApproval(p)) return null;
  return approvalDecisionsOfRecord(p, w).filter(approving).map((d) => d.at).sort().at(-1) ?? null;
}
