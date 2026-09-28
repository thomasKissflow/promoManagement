// Approver's History (directory, EXPERIENCE §4.5 depth): the authority-step decisions this approver has made
// (approved, sent back or rejected), from each promotion's stored approvals (BR14: append-only). Nothing here is
// re-derived; every row is a stored ApprovalEntry.
import type { ApprovalEntry, Id, World } from "@/domain/types";
import { DECISION_LABEL } from "../shared/approval.logic";

export const APPROVER_HISTORY_KEYS = ["promotions", "retailPartners"] as const;
export type ApproverHistorySlice = Pick<World, (typeof APPROVER_HISTORY_KEYS)[number]>;

export interface HistoryRow {
  promotionId: Id;
  name: string;
  partnerName: string;
  at: string;
  value: number;
  decision: ApprovalEntry["decision"];
  outcome: string;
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
    .flatMap((p) =>
      p.approvals
        .filter((a) => a.step === "authority" && a.byId === personId)
        .map((a) => ({ promotionId: p.id, name: p.name, partnerName: partnerName(p.partnerId), at: a.at, value: p.plannedSpend, decision: a.decision, outcome: DECISION_LABEL[a.decision], note: a.note }))
    )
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
