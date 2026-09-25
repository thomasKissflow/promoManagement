// The claim record (Reconcile) view model. Match checks, confidence, the evidence gate and anomalies are computed
// by the 2C engines now; the agents' decisions, explanations and settlements are stored records, shown as such.
import { lineAnomalies, matchClaimLine, type Anomaly, type LineMatch } from "@/domain/engines";
import type { AgentRun, AiOutput, Claim, ClaimLine, CreditNote, Dispute, Evidence, MatchResult, Promotion, Settlement, StoreVisit, World } from "@/domain/types";
import { SUPPORTED_UNDO_KINDS } from "@/services/contracts";
import { undecidedAmount } from "./desk.logic";

export const CLAIM_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "skus", "settlements", "creditNotes",
  "disputes", "matchResults", "agentRuns", "aiOutputs", "stores", "storeVisits", "retailPartners", "people"
] as const;
export type ClaimSlice = Pick<World, (typeof CLAIM_KEYS)[number]>;

export interface Amounts {
  claimed: number;
  accepted: number;
  disputed: number;
  recovered: number;
  writtenOff: number;
  settled: number;
  undecided: number;
}

/** One store in a photo line's evidence gate: what the gate saw. */
export interface GateStore {
  storeId: string;
  storeName: string;
  verified: boolean;
  /** The most useful photo for the store: a verified one if any, else the latest. */
  evidence: Evidence | null;
  /** The latest planned visit for the store on this promotion. */
  visit: StoreVisit | null;
}

export interface LineView {
  line: ClaimLine;
  mechanicName: string;
  match: LineMatch;
  anomalies: Anomaly[];
  amounts: Amounts;
  /** The agent's stored decision on the line and its run, recorded when it acted. */
  stored: { decision: MatchResult["agentDecision"]; run: AgentRun | null; explanation: AiOutput | null };
  /** Photo-proof lines only. */
  stores: GateStore[] | null;
  disputes: Dispute[];
}

export interface AgentSettlement {
  run: AgentRun;
  settlement: Settlement;
  creditNote: CreditNote | null;
  /** The Settler's undo: a kind agents.undo supports, not yet undone, and only while the simulated ERP posting is still queued. */
  undoable: boolean;
}

export interface ClaimRecordView {
  claim: Claim;
  partnerName: string;
  promotion: Promotion | null;
  intakeRun: AgentRun | null;
  extraction: AiOutput | null;
  linesTotal: number;
  totalsAgree: boolean;
  lines: LineView[];
  totals: Amounts;
  /** Accepted amounts not yet settled: what "Approve settlement" would pay (one entry per line; none on a void claim). */
  settleable: Array<{ lineId: string; amount: number }>;
  settlements: Array<{ settlement: Settlement; creditNote: CreditNote | null; byAgent: boolean }>;
  agentSettlements: AgentSettlement[];
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

export function settledOn(w: Pick<World, "settlements">, lineId: string): number {
  return sum(w.settlements.filter((s) => s.status !== "reversed").flatMap((s) => s.allocations).filter((a) => a.lineId === lineId).map((a) => a.amount));
}

function amountsOf(w: Pick<World, "settlements">, l: ClaimLine): Amounts {
  return { claimed: l.claimedAmount, accepted: l.acceptedAmount, disputed: l.disputedAmount, recovered: l.recoveredAmount, writtenOff: l.writtenOffAmount, settled: settledOn(w, l.id), undecided: undecidedAmount(l) };
}

function gateStores(w: ClaimSlice, promotionId: string | null, m: LineMatch): GateStore[] | null {
  if (m.gate.proof !== "photo") return null;
  const verified = new Set(m.gate.verifiedStoreIds);
  return m.gate.requiredStoreIds.map((storeId) => {
    const photos = w.evidence.filter((e) => e.promotionId === promotionId && e.storeId === storeId).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
    const visits = w.storeVisits.filter((v) => v.promotionId === promotionId && v.storeId === storeId).sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor));
    return { storeId, storeName: w.stores.find((s) => s.id === storeId)?.name ?? storeId, verified: verified.has(storeId), evidence: photos[0] ?? null, visit: visits[0] ?? null };
  });
}

export function claimRecordView(w: ClaimSlice, claimId: string): ClaimRecordView | null {
  const claim = w.claims.find((c) => c.id === claimId);
  if (claim === undefined) return null;
  const claimLines = w.claimLines.filter((l) => l.claimId === claimId).sort((a, b) => a.lineNo - b.lineNo);
  const lines: LineView[] = claimLines.map((line) => {
    const match = matchClaimLine(w, line.id);
    // The most recent match result carries the stored decision (a re-match in 2F adds a newer record).
    const mr = w.matchResults.filter((m) => m.claimLineId === line.id).sort((x, y) => y.matchedAt.localeCompare(x.matchedAt))[0] ?? null;
    return {
      line,
      mechanicName: w.mechanics.find((m) => m.id === line.mechanicId)?.name ?? line.mechanicId,
      match,
      anomalies: lineAnomalies(w, line.id),
      amounts: amountsOf(w, line),
      stored: { decision: mr?.agentDecision ?? null, run: w.agentRuns.find((r) => r.id === mr?.agentRunId) ?? null, explanation: w.aiOutputs.find((o) => o.id === mr?.explanationId) ?? null },
      stores: gateStores(w, line.promotionId, match),
      disputes: w.disputes.filter((d) => d.claimLineId === line.id)
    };
  });
  const settlements = w.settlements.filter((s) => s.claimId === claimId).sort((a, b) => a.approvedAt.localeCompare(b.approvedAt));
  const creditNote = (s: Settlement) => w.creditNotes.find((c) => c.id === s.creditNoteId) ?? null;
  const agentSettlements: AgentSettlement[] = w.agentRuns
    .filter((r) => r.agent === "straight_through_settler" && r.undo?.kind === "reverse_settlement")
    .flatMap((run) => {
      const s = settlements.find((x) => x.id === run.undo?.target.id);
      // Offer Undo only where agents.undo will do it: a supported kind and a settlement still reversible (2B refuses the rest).
      const supported = run.undo !== null && SUPPORTED_UNDO_KINDS.has(run.undo.kind);
      return s === undefined ? [] : [{ run, settlement: s, creditNote: creditNote(s), undoable: supported && run.undoneAt === null && s.status === "approved" && s.erpPosting === "queued" }];
    });
  const linesTotal = sum(claimLines.map((l) => l.claimedAmount));
  const totals = lines.reduce<Amounts>(
    (a, l) => ({ claimed: a.claimed + l.amounts.claimed, accepted: a.accepted + l.amounts.accepted, disputed: a.disputed + l.amounts.disputed, recovered: a.recovered + l.amounts.recovered, writtenOff: a.writtenOff + l.amounts.writtenOff, settled: a.settled + l.amounts.settled, undecided: a.undecided + l.amounts.undecided }),
    { claimed: 0, accepted: 0, disputed: 0, recovered: 0, writtenOff: 0, settled: 0, undecided: 0 }
  );
  return {
    claim,
    partnerName: w.retailPartners.find((p) => p.id === claim.partnerId)?.name ?? claim.partnerId,
    promotion: w.promotions.find((p) => p.id === claim.promotionId) ?? null,
    intakeRun: w.agentRuns.find((r) => r.agent === "claim_intake" && r.recordsTouched.some((t) => t.kind === "claim" && t.id === claimId)) ?? null,
    extraction: w.aiOutputs.find((o) => o.kind === "claim_extraction_note" && o.recordRef.kind === "claim" && o.recordRef.id === claimId) ?? null,
    linesTotal,
    totalsAgree: linesTotal === claim.documentTotal,
    lines,
    totals,
    // The services refuse to settle a void claim, so nothing on one is offered.
    settleable: claim.status === "void" ? [] : lines.map((l) => ({ lineId: l.line.id, amount: l.amounts.accepted - l.amounts.settled })).filter((x) => x.amount > 0),
    settlements: settlements.map((s) => ({ settlement: s, creditNote: creditNote(s), byAgent: s.approvedBy.kind === "agent" })),
    agentSettlements
  };
}
