// Which live counts each role's placeholder shows until its real screens land (plans 2D/2E).
import type { RoleKey } from "@/app/roles";
import type { SummaryScope, WorldSummary } from "@/services/contracts";

export interface PlaceholderStat {
  label: string;
  value: number;
}

/** External roles see only their own organisation (Phase 6 takes it from the Kissflow identity). */
export const PLACEHOLDER_SCOPE: Partial<Record<RoleKey, SummaryScope>> = {
  principal: { principalId: "pr-halden" },
  retail: { partnerId: "rp-palmgate" }
};

/** The live-counts error. The button refetches, so the body names that button rather than a page reload. */
export const LIVE_COUNTS_ERROR = { title: "Live counts could not load", body: "The rest of this page still works. Try again to fetch the counts.", actionLabel: "Try again" } as const;

export function placeholderStats(role: RoleKey, s: WorldSummary): PlaceholderStat[] {
  const st = s.promotionsByStatus;
  const stage = s.promotionsByStage;
  switch (role) {
    case "executive":
      return [{ label: "Open claims", value: s.openClaims }, { label: "Exceptions", value: s.exceptions }, { label: "Open disputes", value: s.openDisputes }, { label: "Promotions in market", value: stage.execute }];
    case "claims":
      return [{ label: "Exceptions", value: s.exceptions }, { label: "Lines awaiting a decision", value: s.claimLinesAwaitingDecision }, { label: "Open disputes", value: s.openDisputes }, { label: "Disputes past SLA", value: s.disputesPastSla }];
    case "trade":
      return [{ label: "Drafts and sent back", value: st.draft + st.sent_back }, { label: "Awaiting approval", value: st.pending_funds + st.pending_authority }, { label: "In market", value: stage.execute }, { label: "In review", value: stage.review }];
    case "finance":
      return [{ label: "Awaiting the funds step", value: st.pending_funds }, { label: "Envelope requests pending", value: s.envelopeRequestsPending }, { label: "Settlements queued for ERP", value: s.settlementsQueuedForErp }];
    case "approver":
      return [{ label: "Awaiting your decision", value: st.pending_authority }, { label: "Approved promotions", value: st.approved }];
    case "field":
      return [{ label: "Visits today", value: s.visitsToday }, { label: "Promotions in market", value: stage.execute }];
    case "principal":
      return [{ label: "Claim packs to confirm", value: s.claimPacksAwaitingPrincipal }, { label: "Claim packs being drafted", value: s.claimPacksDraft }, { label: "Open disputes", value: s.openDisputes }];
    case "retail":
      return [{ label: "Terms to accept", value: s.termsAwaitingPartner }, { label: "Store quantities to confirm", value: s.readinessAwaitingPartner }, { label: "Open disputes", value: s.openDisputes }, { label: "Open claims", value: s.openClaims }];
    case "admin":
      return [{ label: "Agent runs, last 24 h", value: s.agentRunsLast24h }, { label: "Escalations, last 24 h", value: s.escalationsLast24h }, { label: "Promotions", value: s.counts.promotions }];
  }
}
