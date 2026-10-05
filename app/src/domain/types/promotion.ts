import type { ActivityLineFields, TradeActivityFields } from "./activity";
import type { Actor, Aed, Id, IsoDateTime } from "./common";

/** The 10 lifecycle stages in order, as the LifecycleStrip shows them. */
export const PROMOTION_STAGES = [
  { key: "proposal", label: "Proposal" },
  { key: "budget", label: "Budget" },
  { key: "build", label: "Build" },
  { key: "approve", label: "Approve" },
  { key: "publish", label: "Publish" },
  { key: "readiness", label: "Readiness" },
  { key: "execute", label: "Execute" },
  { key: "claim", label: "Claim" },
  { key: "settle", label: "Settle" },
  { key: "review", label: "Review" }
] as const;
export type StageKey = (typeof PROMOTION_STAGES)[number]["key"];

/** The 10 lifecycle stages plus "closed" after the review. */
export type PromotionStage = StageKey | "closed";

export type PromotionStatus = "draft" | "pending_funds" | "pending_authority" | "sent_back" | "approved" | "rejected" | "withdrawn" | "closed";

export const PROMOTION_STATUSES: readonly PromotionStatus[] = ["draft", "pending_funds", "pending_authority", "sent_back", "approved", "rejected", "withdrawn", "closed"];

/** BR2: committed = approved + pending. Closed promotions keep consuming their envelope. */
export const COMMITTING_STATUSES: readonly PromotionStatus[] = ["pending_funds", "pending_authority", "approved", "closed"];

export interface ApprovalEntry {
  step: "funds" | "authority";
  decision: "approved" | "approved_with_note" | "sent_back" | "rejected";
  byId: Id;
  at: IsoDateTime;
  note: string | null;
}

export interface Promotion {
  id: Id;
  name: string;
  principalId: Id;
  brandId: Id;
  partnerId: Id;
  envelopeId: Id;
  ownerId: Id;
  seasonalWindowId: Id | null;
  start: IsoDateTime;
  end: IsoDateTime;
  stage: PromotionStage;
  status: PromotionStatus;
  origin: "manual" | "agent";
  /** Set when the Next-Cycle Planner drafted it. */
  sourceRecommendationId: Id | null;
  objective: string;
  successMetric: string;
  /** The retail partner's side of the three-party agreement, e.g. slots committed. */
  partnerCommitment: string | null;
  proposalAgreedAt: IsoDateTime | null;
  /** Stores in scope (the builder's scope step). */
  storeIds: Id[];
  /** Distinct mechanics across the lines (kept equal to the lines by the seed and services). */
  mechanicIds: Id[];
  /** Sum of line plannedSpend (kept equal by the seed and services). */
  plannedSpend: Aed;
  /** The amount first submitted to the funds step; null until submitted. */
  requestedSpend: Aed | null;
  submittedAt: IsoDateTime | null;
  approvals: ApprovalEntry[];
  revision: number;
  createdAt: IsoDateTime;
  /** The Budget Guardian's hold on a plan in progress above the envelope's hold share (2F); submit is refused while it holds. Absent or null = not held. */
  hold?: PromotionHold | null;
  /**
   * The PG Trade Activity fields (rebase Phase 2). Absent only on a legacy record off the spine (the reader leaves retired
   * legacy rows out, D50); screens, engines and agents read where an activity stands from `tradeActivity.stageCode`
   * (engines/stagePredicates.ts, D62/D95), never from `stage` / `status`, which services/legacyStage.ts projects.
   */
  tradeActivity?: TradeActivityFields;
}

/** A promotion carrying its trade-activity fields. */
export type TradeActivity = Promotion & { tradeActivity: TradeActivityFields };

export interface PromotionHold {
  at: IsoDateTime;
  by: Actor;
  reason: string;
}

export interface PromotionLine {
  id: Id;
  promotionId: Id;
  mechanicId: Id;
  /** Null for store-level lines such as display support. */
  skuId: Id | null;
  /** Null for partner-wide lines. */
  storeId: Id | null;
  /** In the mechanic's qtyUnit (cases, store-weeks, sessions…). */
  plannedQty: number;
  /** AED per qty unit. */
  unitRate: Aed;
  /** Always plannedQty × unitRate. */
  plannedSpend: Aed;
  /** Sell-out target in cases for store lines; null = not set (the bounce predictor flags it). */
  targetQty: number | null;
  note: string | null;
  /** The PG Activity Line fields (rebase Phase 2); absent on legacy-written lines. */
  tradeLine?: ActivityLineFields;
}
