// Shared vocabulary for the whole domain model. Plain data only: no functions, no I/O.

/** A record id. Where the business has a human number (BR5), the id IS that number, e.g. "PRM-2026-0142". */
export type Id = string;

/**
 * An instant in canonical Dubai form "YYYY-MM-DDTHH:mm:ss+04:00" (lib/time.ts `toDubaiIso`).
 * Window and period ends are the last day, inclusive, stored as 00:00 of that day.
 */
export type IsoDateTime = string;

/** Money is always AED as a plain number; formatting lives in lib/format.ts. */
export type Aed = number;

export type AgentKey =
  | "claim_intake"
  | "exception_worker"
  | "straight_through_settler"
  | "principal_reporter"
  | "next_cycle_planner"
  | "budget_guardian"
  | "evidence_chaser"
  | "deadline_shepherd"
  // rebase Phase 5: accrues agreement terms and opens rebate settlements (Rules)
  | "rebate_accruer";

/** Who did something. Agents are visible actors, not roles (D6). */
export type Actor = { kind: "human"; personId: Id } | { kind: "agent"; agent: AgentKey };

export type RecordKind =
  | "promotion"
  | "promotionLine"
  | "envelope"
  | "envelopeRequest"
  | "tradeTerms"
  | "storeReadiness"
  | "storeVisit"
  | "evidence"
  | "claim"
  | "claimLine"
  | "dispute"
  | "settlement"
  | "creditNote"
  | "claimPack"
  | "scorecard"
  | "recommendation"
  | "agentRun"
  | "agentPolicy"
  | "aiOutput"
  // the configuration layer (rebase T1.3): every configuration write logs against its row
  | "legalEntity"
  | "salesUnit"
  | "activityType"
  | "approvalRule"
  | "directoryRow"
  | "delegation"
  | "notificationRule"
  | "notification"
  | "stageMapRow"
  | "taxClass"
  | "glAccount"
  | "postingRule"
  | "principalMargin"
  | "disputeRoute"
  | "policySetting"
  // masters edited in Admin › Masters (rebase T1.4)
  | "principal"
  | "retailPartner"
  | "person"
  // rebase Phase 5
  | "agreement"
  | "rebateSettlement";

export interface RecordRef {
  kind: RecordKind;
  id: Id;
}

/** The nine personas (product/EXPERIENCE.md §4). Their labels, icons and navigation live in app/roles.ts. */
export type RoleKey = "executive" | "claims" | "trade" | "finance" | "approver" | "field" | "principal" | "retail" | "admin";
