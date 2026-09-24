import type { Aed, Id, IsoDateTime } from "./common";

/**
 * The review record. Baseline, uplift, cannibalisation, dip and ROI are computed by the 2C engines
 * from sell-out and claims; only the review's status and its AI verdict are stored.
 */
export interface Scorecard {
  id: Id;
  promotionId: Id;
  status: "draft" | "final";
  createdAt: IsoDateTime;
  finalisedAt: IsoDateTime | null;
  finalisedById: Id | null;
  verdictId: Id | null;
}

/** The Next-Cycle Planner's stored decision. */
export interface NextCycleRecommendation {
  id: Id;
  scorecardId: Id;
  sourcePromotionId: Id;
  createdPromotionId: Id | null;
  createdAt: IsoDateTime;
  agentRunId: Id;
  proposedMix: Array<{ mechanicId: Id; plannedSpend: Aed; reason: string }>;
  rationaleId: Id | null;
}
