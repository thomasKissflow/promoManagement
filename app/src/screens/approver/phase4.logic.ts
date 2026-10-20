// The approver's Phase 4 queues (rebase T4.2; design §2.4 cancellation, §2.7 step 3; D121, D122, D123): the
// cancellations waiting at the finance controller or level 3, and the deductions waiting at the sales unit claim with
// the claim form's checks (the over-claim guard, the link or retroactive rules) and the retroactive draft the claim would
// create. The session acts as the step's holder (D30). Every figure is the engines'.
import {
  accountMatches, checkDeductionClaim, claimRemainder, isTradeActivity, linkRefusal, retroactiveDraft, stageAssignees, type RetroactiveDraft
} from "@/domain/engines";
import { DEMO_COLLAPSE_NOTE } from "../shared/activity.logic";
import { ACTIVITY_LABELS, CHANGE_LABELS, type Claim, type DeductionClaim, type DeductionFields, type Id, type TradeActivity, type World } from "@/domain/types";

export const PHASE4_KEYS = [
  "promotions", "promotionLines", "people", "claims", "claimLines", "changeRequests", "stageMap", "retailPartners", "brands", "activityTypes", "supportEnvelopes", "policySettings", "principals", "salesUnits"
] as const;
export type Phase4Slice = Pick<World, (typeof PHASE4_KEYS)[number]>;

const nameOf = (w: Pick<World, "people">, id: Id) => w.people.find((p) => p.id === id)?.name ?? id;
const stageLabel = (w: Pick<World, "stageMap">, code: string) => w.stageMap.find((r) => r.stageCode === code)?.label ?? code;

export interface ActingPerson {
  personId: Id;
  name: string;
  self: boolean;
  holds: string;
  note: string | null;
}

/** The session's own person when it holds the step, else the first holder with the one-account note (D30). */
function actingAsPerson(a: { personIds: readonly Id[]; label: string }, w: Pick<World, "people">, sessionPersonId: Id): ActingPerson | null {
  if (a.personIds.length === 0) return null;
  const self = a.personIds.includes(sessionPersonId);
  const id = self ? sessionPersonId : (a.personIds[0] as Id);
  return { personId: id, name: nameOf(w, id), self, holds: a.label, note: self ? null : DEMO_COLLAPSE_NOTE };
}

export interface CancellationItem {
  activity: TradeActivity;
  stage: string;
  phase: string;
  reason: string;
  raisedBy: string;
  raisedAt: string | null;
  requestId: Id | null;
  /** What comes after this step. */
  next: string;
  acting: ActingPerson | null;
}

export function cancellationQueue(w: Phase4Slice, sessionPersonId: Id): CancellationItem[] {
  return w.promotions
    .filter(isTradeActivity)
    .filter((p) => p.tradeActivity.stageCode === "ACT.CXL_FIN" || p.tradeActivity.stageCode === "ACT.CXL_L3")
    .map((p) => {
      const c = p.tradeActivity.cancellation;
      const code = p.tradeActivity.stageCode;
      return {
        activity: p, stage: stageLabel(w, code), phase: c.cancelPhase === null ? "" : ACTIVITY_LABELS.cancelPhase[c.cancelPhase], reason: c.cancellationReason ?? "", raisedBy: c.cancelRaisedById === null ? "" : nameOf(w, c.cancelRaisedById),
        raisedAt: c.cancelRaisedAt, requestId: c.cancelRequestId,
        next: code === "ACT.CXL_FIN" ? `then ${stageLabel(w, "ACT.CXL_L3")} (${c.cancelApproverIds.map((x) => nameOf(w, x)).join(" or ")})` : `then ${stageLabel(w, "ACT.CANCELLED")}: rejected in the same session with the reason`,
        acting: actingAsPerson(stageAssignees(p, w), w, sessionPersonId)
      };
    });
}

export interface ClaimItem {
  claim: Claim & { deduction: DeductionFields };
  partnerName: string;
  left: number;
  claimers: string;
  dueAt: string | null;
  acting: ActingPerson | null;
  /** Activities of the account a link may name (linkable, not cancelled). */
  linkable: Array<{ id: Id; name: string; stage: string }>;
  brands: Array<{ id: Id; name: string }>;
  types: Array<{ id: Id; name: string }>;
}

export function claimQueue(w: Phase4Slice, sessionPersonId: Id): ClaimItem[] {
  return w.claims
    .filter((c): c is Claim & { deduction: DeductionFields } => c.status !== "void" && c.deduction?.stageCode === "DED.UNIT_CLAIM")
    .map((c) => {
      const d = c.deduction;
      const holders = { personIds: d.claimerIds, roles: [], label: "Claimers (sales unit claim)" };
      return {
        claim: c, partnerName: w.retailPartners.find((r) => r.id === c.partnerId)?.name ?? c.partnerId, left: claimRemainder(d), claimers: d.claimerIds.map((x) => nameOf(w, x)).join(", "), dueAt: d.claimDueAt ?? null,
        acting: actingAsPerson(holders, w, sessionPersonId),
        linkable: w.promotions
          .filter(isTradeActivity)
          .filter((p) => linkRefusal(p) === null && !p.tradeActivity.cancellation.activityCancelled && accountMatches(w, c.partnerId, d.settlementAccount, p))
          .map((p) => ({ id: p.id, name: p.name, stage: stageLabel(w, p.tradeActivity.stageCode) })),
        brands: w.brands.filter((b) => b.principalId === c.principalId && b.delisted !== true).map((b) => ({ id: b.id, name: b.name })),
        types: w.activityTypes.filter((t) => t.status === "active").map((t) => ({ id: t.id, name: t.name }))
      };
    });
}

export interface ClaimForm {
  kind: "link" | "retroactive";
  amount: number;
  description: string;
  activityId: Id | null;
  brandId: Id | null;
  activityTypeId: Id | null;
  cofundingPct: number | null;
}

/** The claim's issues (the services' own checks) and, for a retroactive claim, the activity it would create. */
export function claimPreview(w: Phase4Slice, item: ClaimItem, f: ClaimForm, claimerId: Id, at: string): { issues: string[]; draft: RetroactiveDraft | null } {
  const claim: DeductionClaim = {
    kind: f.kind, claimerId, amount: f.amount, activityId: f.kind === "link" ? f.activityId : null, description: f.description, principalId: f.kind === "retroactive" ? item.claim.principalId : null,
    brandId: f.kind === "retroactive" ? f.brandId : null, activityTypeId: f.kind === "retroactive" ? f.activityTypeId : null, cofundingPct: f.kind === "retroactive" ? f.cofundingPct : null, at
  };
  const target = f.kind === "link" && f.activityId !== null ? ((w.promotions.find((p) => p.id === f.activityId) as TradeActivity | undefined) ?? null) : null;
  const issues = checkDeductionClaim({ deduction: item.claim, claim, target, targetLines: target === null ? [] : w.promotionLines.filter((l) => l.promotionId === target.id), world: w });
  if (f.kind !== "retroactive" || issues.length > 0) return { issues, draft: null };
  const r = retroactiveDraft(item.claim, w.claimLines, claim, w);
  return { issues: r.issues, draft: r.draft };
}

export const changeLabel = CHANGE_LABELS;
