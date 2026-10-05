// Principal disputes under review (rebase T3.4, design v2 §2.4 ACT.P_DISPUTE / _INIT / _L3 / _EXTRA, §3.8; D59): the
// principal disputed the proof at acceptance, and the reason's PG Dispute Route sent it to Finance, the initiator, the
// level-3 dispute approver, then (when the route asks) the level-4 extra approval. Each review writes the response and
// goes back to the principal (or on to the extra approval). Who acts in this session follows D30.
import { isTradeActivity, stageAssigneesAt } from "@/domain/engines";
import { ACTIVITY_LABELS, CONFIG_LABELS, type ActivityStageCode, type DisputeRouteReason, type Id, type TradeActivity, type World } from "@/domain/types";
import { addDays } from "@/lib/time";
import { actingAs, stageLabel, type ActingAs } from "./activity.logic";

export const PROOF_DISPUTE_KEYS = ["promotions", "people", "principals", "retailPartners", "stageMap", "activity", "disputeRoutes"] as const;
export type ProofDisputeSlice = Pick<World, (typeof PROOF_DISPUTE_KEYS)[number]>;

export const PROOF_DISPUTE_STAGES: readonly ActivityStageCode[] = ["ACT.P_DISPUTE", "ACT.P_DISPUTE_INIT", "ACT.P_DISPUTE_L3", "ACT.P_DISPUTE_EXTRA"];

export interface ProofDisputeItem {
  activity: TradeActivity;
  stage: ActivityStageCode;
  stageLabel: string;
  principalName: string;
  partnerName: string;
  reason: string;
  route: string;
  extra: boolean;
  /** The principal's note (from the dispute's activity entry). */
  note: string | null;
  disputedBy: string | null;
  disputedAt: string | null;
  dueAt: string | null;
  /** Who holds this review, in words. */
  holders: string;
  acting: ActingAs | null;
  /** What a response does next. */
  next: string;
}

const reasonLabel = (r: string | null): string => (r === null ? "No reason" : (CONFIG_LABELS.disputeReason[r as DisputeRouteReason] ?? r));

/** The disputes waiting at the given review steps, oldest first. */
export function proofDisputes(w: ProofDisputeSlice, stages: readonly ActivityStageCode[], sessionPersonId: Id): ProofDisputeItem[] {
  return w.promotions
    .filter(isTradeActivity)
    .filter((p) => stages.includes(p.tradeActivity.stageCode))
    .map((p): ProofDisputeItem => {
      const ta = p.tradeActivity;
      const acc = ta.acceptance;
      const entry = w.activity.filter((a) => a.recordRef.kind === "promotion" && a.recordRef.id === p.id && a.action === "activity.principal_disputed").sort((a, b) => b.at.localeCompare(a.at))[0];
      const holders = stageAssigneesAt(p, ta.stageCode, w);
      const extraNext = acc?.requiresExtraApproval === true && ta.stageCode !== "ACT.P_DISPUTE_EXTRA";
      return {
        activity: p,
        stage: ta.stageCode,
        stageLabel: stageLabel(w, ta.stageCode),
        principalName: w.principals.find((x) => x.id === p.principalId)?.name ?? p.principalId,
        partnerName: w.retailPartners.find((x) => x.id === p.partnerId)?.name ?? p.partnerId,
        reason: reasonLabel(acc?.disputeReason ?? null),
        route: acc?.disputeRouteTo === null || acc?.disputeRouteTo === undefined ? "Finance" : ACTIVITY_LABELS.disputeRouteTo[acc.disputeRouteTo],
        extra: acc?.requiresExtraApproval === true,
        note: entry?.note ?? null,
        disputedBy: acc?.decidedById === null || acc?.decidedById === undefined ? null : (w.people.find((x) => x.id === acc.decidedById)?.name ?? acc.decidedById),
        disputedAt: acc?.decidedAt ?? null,
        dueAt: acc?.decidedAt !== null && acc?.decidedAt !== undefined && acc.disputeSlaDays !== null ? addDays(acc.decidedAt, acc.disputeSlaDays) : null,
        holders: `${holders.personIds.map((x) => w.people.find((y) => y.id === x)?.name ?? x).join(" or ") || "nobody"} (${holders.label.toLowerCase()})`,
        acting: actingAs(p, w, sessionPersonId),
        next: extraNext ? `Then the extra approval (${stageLabel(w, "ACT.P_DISPUTE_EXTRA")}), then back to the principal.` : "Then back to the principal, who accepts or disputes again."
      };
    })
    .sort((a, b) => (a.disputedAt ?? "").localeCompare(b.disputedAt ?? "") || a.activity.id.localeCompare(b.activity.id));
}
