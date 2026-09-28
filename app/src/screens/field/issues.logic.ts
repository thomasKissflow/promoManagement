// Joel's Issues (EXPERIENCE §4.6 "Issues", queue): execution exceptions his own updates raised on a visit (a wrong
// price tag, a missing display, stock short) — `log_execution_update` + `raise_issue` (F12). An issue is resolved once
// a later usable check on the same store and promotion shows that check passing again; nothing here is stored as
// "resolved", it is re-derived from the evidence on record every time (M9's own checks, re-read).
import { effectiveState } from "@/domain/engines";
import type { Evidence, EvidenceCheck, Id, StoreVisit, VisitUpdate, World } from "@/domain/types";
import { ISSUE_LABEL } from "./capture.logic";
import { personName } from "../shared/people";

export const ISSUES_KEYS = ["storeVisits", "evidence", "promotions", "stores", "people"] as const;
export type IssuesSlice = Pick<World, (typeof ISSUES_KEYS)[number]>;

export interface IssueRow {
  key: string;
  visitId: Id;
  storeId: Id;
  storeName: string;
  promotionId: Id;
  promotionName: string;
  check: EvidenceCheck;
  label: string;
  text: string;
  byName: string;
  at: string;
  owner: string | null;
  dueAt: string | null;
  resolved: boolean;
}

export interface IssuesView {
  open: IssueRow[];
  resolved: IssueRow[];
}

/** True once the newest photo on record for that store and promotion shows the raised check passing. */
export function issueResolved(evidence: readonly Evidence[], promotionId: Id, storeId: Id, check: EvidenceCheck): boolean {
  const latest = evidence
    .filter((e) => e.promotionId === promotionId && e.storeId === storeId)
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt) || b.id.localeCompare(a.id))[0];
  return latest !== undefined && latest.source !== "pending" && effectiveState(latest, check) === "pass";
}

function issueRow(w: IssuesSlice, v: StoreVisit, u: VisitUpdate, key: string, evidenceSoFar: readonly Evidence[]): IssueRow | null {
  if (u.issue === null) return null;
  const storeName = w.stores.find((s) => s.id === v.storeId)?.name ?? v.storeId;
  const promotionName = w.promotions.find((p) => p.id === v.promotionId)?.name ?? v.promotionId;
  return {
    key,
    visitId: v.id,
    storeId: v.storeId,
    storeName,
    promotionId: v.promotionId,
    promotionName,
    check: u.issue.check,
    label: ISSUE_LABEL[u.issue.check],
    text: u.text,
    byName: personName(w.people, u.byId),
    at: u.at,
    owner: u.issue.owner,
    dueAt: u.issue.dueAt,
    resolved: issueResolved(evidenceSoFar, v.promotionId, v.storeId, u.issue.check)
  };
}

/** Every exception this merchandiser's own updates raised, newest first; open ones ahead of resolved ones. */
export function issuesView(w: IssuesSlice, personId: Id, asOf: string): IssuesView {
  const evidenceSoFar = w.evidence.filter((e) => e.capturedAt <= asOf);
  const rows = w.storeVisits
    .filter((v) => v.merchandiserId === personId)
    .flatMap((v) => (v.updates ?? []).filter((u) => u.at <= asOf).flatMap((u, i) => issueRow(w, v, u, `${v.id}-${i}`, evidenceSoFar) ?? []))
    .sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key));
  return { open: rows.filter((r) => !r.resolved), resolved: rows.filter((r) => r.resolved) };
}
