import type { Aed, Id, IsoDateTime } from "./common";

export interface TradeBudget {
  id: Id;
  principalId: Id;
  fiscalYear: string;
  amount: Aed;
}

/**
 * The principal-approved cap (BR1). Committed, claimed, settled and available are NOT stored:
 * the 2C envelope engine derives them from promotions, claim lines and settlements (BR2).
 */
export interface SupportEnvelope {
  id: Id;
  name: string;
  principalId: Id;
  brandIds: Id[];
  categoryIds: Id[];
  tradeBudgetId: Id;
  periodStart: IsoDateTime;
  periodEnd: IsoDateTime;
  /** Principal support as a share of sell-in, e.g. 0.06. */
  supportRatePct: number;
  cap: Aed;
  status: "requested" | "approved" | "closed";
  approvedById: Id | null;
  approvedAt: IsoDateTime | null;
  reportingCadence: "per_promotion" | "monthly";
}

/** How full an envelope is: attention from the warn share, critical above the hold share (2C envelope engine, EnvelopeBar). */
export type EnvelopeTone = "normal" | "attention" | "critical";

export type EnvelopeRequestStatus = "draft" | "pending" | "approved" | "rejected";

export interface EnvelopeRequest {
  id: Id;
  kind: "new" | "top_up";
  principalId: Id;
  /** The envelope created (kind "new", once approved) or topped up. */
  envelopeId: Id | null;
  name: string;
  amount: Aed;
  brandIds: Id[];
  periodStart: IsoDateTime;
  periodEnd: IsoDateTime;
  objective: string;
  status: EnvelopeRequestStatus;
  requestedById: Id;
  submittedAt: IsoDateTime | null;
  decidedById: Id | null;
  decidedAt: IsoDateTime | null;
  note: string | null;
}
