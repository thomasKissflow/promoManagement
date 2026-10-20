// PG Change Request (rebase design v2 §2.6, Phase 4): a Revise or a Cancel raised against a trade activity. The graph
// is CHG.REQ (Start) → CHG.DONE (End) on submit; the approvals happen inside the activity's own graph (the revise loop
// back to approval, the cancellation branch), so whether a request has been applied is worked out from the activity
// (engines/changeRequest.ts changeRequestStatus), never stored. Amend agreement is trimmed for the POC (scope list).
// Plain data only.
import type { Aed, Id, IsoDateTime } from "./common";
import type { CancelPhase, RevisionScope } from "./activity";

export const CHANGE_STAGE_CODES = ["CHG.REQ", "CHG.DONE"] as const;
export type ChangeStageCode = (typeof CHANGE_STAGE_CODES)[number];

export type ChangeType = "revise" | "cancel";
/** Design §2.5: M1 the requester holds the activity's step; M2 the intent waits for the step holder; M3 a native integration (production). */
export type ChangeApplyMode = "m1" | "m2" | "m3";

/**
 * A line change a Revise proposes: quantity, rate (the discount per unit) or amount only. Lines are never added or
 * removed (design §2.6, the reference rule). A blank value means unchanged.
 */
export interface ProposedLineChange {
  lineId: Id;
  plannedQty: number | null;
  unitRate: Aed | null;
  /** A lump-sum line's amount (excluding tax). */
  amount: Aed | null;
}

export interface ChangeRequest {
  id: Id;
  stageCode: ChangeStageCode;
  changeType: ChangeType;
  targetActivityId: Id;
  /** Requester (auto): the PG Person who raised it. */
  requesterId: Id;
  createdAt: IsoDateTime;
  /** Set on submit (CHG.REQ → CHG.DONE); null while the request is a draft. */
  submittedAt: IsoDateTime | null;
  /** Required for a Cancel. */
  reason: string | null;
  /** Required for a Revise. */
  reasonToRevise: string | null;
  /** Revise: blank = unchanged. */
  newStart: IsoDateTime | null;
  newEnd: IsoDateTime | null;
  /** Revise: a sub-type of the same posting class only. */
  newSubTypeId: Id | null;
  /** Revise: carried in the request (the lines are written when it is applied). */
  lineChanges: ProposedLineChange[];
  /** Eligibility_Result: the engine's verdict in words, taken when the request was raised or submitted. */
  eligibilityResult: string;
  /** How it is (or will be) applied; null on a draft. */
  applyMode: ChangeApplyMode | null;
  /** Cancel: the timing when raised (Before start / During / After end). */
  cancelPhase: CancelPhase | null;
  /** Revise: Dates only, or Amount for anything else (the list has no sub-type value; a sub-type change re-approves in full). */
  revisionScope: RevisionScope | null;
}

/** Where a request stands, worked out from the request and its activity (never stored). */
export type ChangeRequestStatus =
  | "draft"
  /** Submitted, waiting for the activity's step holder to apply it (M2). */
  | "awaiting_apply"
  /** A cancel applied and in the cancellation approvals (ACT.CXL_FIN or ACT.CXL_L3). */
  | "in_approval"
  /** A revise applied and back in approval. */
  | "in_reapproval"
  /** The revise was re-approved, or the activity was cancelled. */
  | "done"
  /** A cancellation approver reversed it (the flag back to No, the activity sent back). */
  | "reversed"
  /** The activity moved on before the request was applied, so it can no longer apply. */
  | "lapsed";

export const CHANGE_LABELS = {
  stage: { "CHG.REQ": "Draft", "CHG.DONE": "Submitted" } satisfies Record<ChangeStageCode, string>,
  changeType: { revise: "Revise", cancel: "Cancel" } satisfies Record<ChangeType, string>,
  applyMode: {
    m1: "Applied in the requester's session (M1)", m2: "Waiting for the step holder (M2)", m3: "Native integration (M3, production)"
  } satisfies Record<ChangeApplyMode, string>,
  status: {
    draft: "Draft", awaiting_apply: "Waiting for the step holder", in_approval: "In cancellation approval", in_reapproval: "Back in approval", done: "Done", reversed: "Reversed", lapsed: "Lapsed"
  } satisfies Record<ChangeRequestStatus, string>
} as const;

/** The Kissflow list values behind the app values (P9: services check every value against the list before writing). */
export const CHANGE_LIST_VALUES = {
  changeType: CHANGE_LABELS.changeType,
  applyMode: { m1: "M1", m2: "M2", m3: "M3" } satisfies Record<ChangeApplyMode, string>
} as const;
