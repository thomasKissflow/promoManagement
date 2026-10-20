import type { Aed, AgentKey, Id, IsoDateTime } from "./common";

/** The state of one check (evidence verdicts, match checks): chips always carry a text label too. */
export type CheckState = "pass" | "warn" | "fail";

export interface TradeTerms {
  id: Id;
  promotionId: Id;
  partnerId: Id;
  language: "en" | "en+ar";
  status: "draft" | "sent" | "accepted" | "declined";
  generatedAt: IsoDateTime;
  sentAt: IsoDateTime | null;
  acceptedAt: IsoDateTime | null;
  acceptedById: Id | null;
  slotsCommitted: string | null;
  /** Simulated ERP order reference, set on acceptance. */
  erpOrderRef: string | null;
}

/** Stock readiness per promotion × store (BR12). Shortfall and variance are derived, not stored. */
export interface StoreReadiness {
  id: Id;
  promotionId: Id;
  storeId: Id;
  plannedQty: number;
  erpStockQty: number;
  checkedAt: IsoDateTime;
  confirmBy: IsoDateTime;
  confirmedQty: number | null;
  confirmedAt: IsoDateTime | null;
  receivedQty: number | null;
  receivedAt: IsoDateTime | null;
  redispatchRequested: boolean;
}

export interface StoreVisit {
  id: Id;
  promotionId: Id;
  storeId: Id;
  merchandiserId: Id;
  scheduledFor: IsoDateTime;
  status: "scheduled" | "completed" | "missed";
  visitedAt: IsoDateTime | null;
  checklist: Array<{ label: string; done: boolean }>;
  note: string | null;
  /** Execution updates from the field (2E, Act 9), oldest first. Absent on seeded visits, which have none. */
  updates?: VisitUpdate[];
  /** Nudges an agent pinned for this visit (2F: the Evidence Chaser), oldest first. A simulated message; absent until the first. */
  nudges?: VisitNudge[];
}

/** A nudge pinned in the merchandiser's Today view: a simulated message, never sent anywhere. */
export interface VisitNudge {
  at: IsoDateTime;
  agent: AgentKey;
  text: string;
}

export type EvidenceCheck = "display" | "skus" | "price";

/** One execution update on a visit (F12: `log_execution_update`); with `issue` it also raises an exception (`raise_issue`). */
export interface VisitUpdate {
  at: IsoDateTime;
  byId: Id;
  text: string;
  /** Typed on the phone today; spoken once voice connects (Phase 10). */
  channel: "typed" | "voice";
  /** The exception this update raised, e.g. a wrong price tag, with who fixes it and by when. */
  issue: { check: EvidenceCheck; owner: string | null; dueAt: IsoDateTime | null } | null;
}

export interface EvidenceVerdict {
  check: EvidenceCheck;
  state: CheckState;
  /** Shown on the chip, e.g. "SKUs 4/5". */
  label: string;
}

export interface Evidence {
  id: Id;
  visitId: Id | null;
  promotionId: Id;
  storeId: Id;
  capturedAt: IsoDateTime;
  capturedBy: { kind: "field" | "retailer"; personId: Id };
  lat: number;
  lng: number;
  /** Result of the rules geofence check at capture (kept consistent with lat/lng by a seed test). */
  geofence: "inside" | "outside" | "unknown";
  /** Seeded evidence is a clearly illustrative ShelfIllustration, never a real photo. */
  photo: { kind: "illustration"; seed: string; display: boolean; priceTag: "promo" | "old" | "none"; brandHue: number };
  verdicts: EvidenceVerdict[];
  source: "ai" | "rules" | "pending";
  /** Model-reported confidence of the photo check; null until checked. */
  aiConfidence: number | null;
  override: { byId: Id; check: EvidenceCheck; state: CheckState; note: string; at: IsoDateTime } | null;
}

/** Weekly sell-out (units in cases) per SKU × retail partner. A week counts toward a window when its weekStart falls inside it. */
export interface SellOutWeek {
  id: Id;
  skuId: Id;
  partnerId: Id;
  /** Monday 00:00 Dubai. */
  weekStart: IsoDateTime;
  units: number;
}

/** Simulated ERP sell-in invoice (distributor → retail partner). */
export interface ErpInvoice {
  id: Id;
  partnerId: Id;
  principalId: Id;
  invoiceDate: IsoDateTime;
  /**
   * YYYY-MM: the month the invoice's sell-in is for (the rebate period it counts toward). The invoice date's month in the
   * seed and on Kissflow (derived on read, not stored); it moves by calendar months with the rebate periods (D144).
   */
  salesMonth: string;
  lines: Array<{ skuId: Id; qty: number; unitPrice: Aed }>;
}
