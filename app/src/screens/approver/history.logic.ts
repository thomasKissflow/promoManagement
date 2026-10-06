// Approver's History (directory, EXPERIENCE §4.5 depth): the authority decisions this approver has made (approved,
// sent back or rejected), from the decisions of record (engines/decisionRecord.ts, D113): on the spine, each level they
// approved as the approver of record (Level_n_Approved_By / _On, on either store) and each re-approval after a finance
// change (its activity-log row); off the spine, the stored legacy authority entries (BR14: append-only). Nothing here is
// re-derived.
import { authorityDecisionsBy, reapprovalDecisions, type DecisionOfRecord } from "@/domain/engines";
import type { ApprovalEntry, Id, World } from "@/domain/types";
import { DECISION_LABEL } from "../shared/approval.logic";

// The activity log holds the re-approvals after a finance change (activity.r<n>_approved, D113).
export const APPROVER_HISTORY_KEYS = ["promotions", "retailPartners", "activity"] as const;
export type ApproverHistorySlice = Pick<World, (typeof APPROVER_HISTORY_KEYS)[number]>;

export interface HistoryRow {
  promotionId: Id;
  name: string;
  partnerName: string;
  at: string;
  value: number;
  decision: ApprovalEntry["decision"];
  outcome: string;
  /** The approval level decided on the spine; null for a legacy authority entry. */
  level: number | null;
  /** A re-approval after a finance change (ACT.R1–R4), not the level's first decision. */
  reapproval: boolean;
  note: string | null;
}

export interface HistoryView {
  rows: HistoryRow[];
  stats: { decided: number; approved: number; sentBack: number; rejected: number; value: number };
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

export function historyRows(w: ApproverHistorySlice, personId: Id): HistoryRow[] {
  const partnerName = (id: Id) => w.retailPartners.find((r) => r.id === id)?.name ?? id;
  return w.promotions
    .flatMap((p) => {
      const row = (d: DecisionOfRecord, reapproval: boolean): HistoryRow => {
        // A level decision of record is an approval (a send-back clears the stamps of the levels that run again).
        const decision: ApprovalEntry["decision"] = d.outcome === "disputed" ? "sent_back" : d.outcome;
        const outcome = d.level === null ? DECISION_LABEL[decision] : reapproval ? `Re-approved at level ${d.level}` : `${DECISION_LABEL[decision]} at level ${d.level}`;
        return { promotionId: p.id, name: p.name, partnerName: partnerName(p.partnerId), at: d.at, value: p.plannedSpend, decision, outcome, note: d.note, level: d.level, reapproval };
      };
      const mine = (d: DecisionOfRecord) => d.by?.kind === "human" && d.by.personId === personId;
      return [...authorityDecisionsBy(p, personId, w).map(({ decision: d }) => row(d, false)), ...reapprovalDecisions(p, w).filter(mine).map((d) => row(d, true))];
    })
    .sort((a, b) => b.at.localeCompare(a.at) || a.promotionId.localeCompare(b.promotionId));
}

export function historyView(w: ApproverHistorySlice, personId: Id): HistoryView {
  const rows = historyRows(w, personId);
  return {
    rows,
    stats: {
      decided: rows.length,
      approved: rows.filter((r) => r.decision === "approved" || r.decision === "approved_with_note").length,
      sentBack: rows.filter((r) => r.decision === "sent_back").length,
      rejected: rows.filter((r) => r.decision === "rejected").length,
      value: sum(rows.map((r) => r.value))
    }
  };
}
