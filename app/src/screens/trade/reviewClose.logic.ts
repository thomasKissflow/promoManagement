// Closing the review on the new spine (rebase T3.4, design v2 §2.4 ACT.REVIEW → ACT.DONE; D61): reviews list the
// review-required activities from principal acceptance on (the review content is data), and Close review is enabled
// only at ACT.REVIEW, as the initiator (D30 in the one-account demo).
import { isTradeActivity } from "@/domain/engines";
import type { ActivityStageCode, Id, TradeActivity, World } from "@/domain/types";
import { formatDate } from "@/lib/format";
import { actingAs, stageLabel, type ActingAs } from "../shared/activity.logic";

export const REVIEW_CLOSE_KEYS = ["promotions", "people", "stageMap", "nextCycleRecommendations"] as const;
export type ReviewCloseSlice = Pick<World, (typeof REVIEW_CLOSE_KEYS)[number]>;

const BEFORE_REVIEW: readonly ActivityStageCode[] = ["ACT.ERP", "ACT.P_ACCEPT", "ACT.P_DISPUTE", "ACT.P_DISPUTE_INIT", "ACT.P_DISPUTE_L3", "ACT.P_DISPUTE_EXTRA"];

export interface ReviewCloseView {
  activity: TradeActivity;
  stageLabel: string;
  /** Close review runs here (ACT.REVIEW). */
  canClose: boolean;
  acting: ActingAs | null;
  /** Why it cannot close yet, or that it is closed; null when it can close. */
  note: string | null;
  nextCycleId: Id | null;
}

export function reviewCloseView(w: ReviewCloseSlice, id: Id, sessionPersonId: Id): ReviewCloseView | null {
  const p = w.promotions.find((x) => x.id === id);
  if (p === undefined || !isTradeActivity(p) || !p.tradeActivity.reviewRequired) return null;
  const ta = p.tradeActivity;
  const canClose = ta.stageCode === "ACT.REVIEW";
  const closedBy = ta.reviewClosedById === null || ta.reviewClosedById === undefined ? null : (w.people.find((x) => x.id === ta.reviewClosedById)?.name ?? ta.reviewClosedById);
  const note = canClose
    ? null
    : ta.stageCode === "ACT.DONE"
      ? ta.reviewClosedAt !== null && ta.reviewClosedAt !== undefined
        ? `Review closed on ${formatDate(ta.reviewClosedAt)}${closedBy === null ? "" : ` by ${closedBy}`}: the activity is completed.`
        : "Completed: the review was closed before the rebase."
      : BEFORE_REVIEW.includes(ta.stageCode)
        ? `At ${stageLabel(w, ta.stageCode)}: Close review is enabled once the activity reaches ${stageLabel(w, "ACT.REVIEW")} (after the principal accepts).`
        : `At ${stageLabel(w, ta.stageCode)}: the review is closed after posting and principal acceptance.`;
  return {
    activity: p, stageLabel: stageLabel(w, ta.stageCode), canClose, acting: canClose ? actingAs(p, w, sessionPersonId) : null, note,
    nextCycleId: w.nextCycleRecommendations.find((n) => n.sourcePromotionId === p.id && n.createdPromotionId !== null)?.createdPromotionId ?? null
  };
}
