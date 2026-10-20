// The deduction record (rebase T3.4, design v2 §2.7 PG Deduction, §5 Claims Analyst "Inbox becomes Deductions"; Act 2).
// What the record reads, all on the new spine: the deduction's stage code and channel (who read it, said honestly), the
// match evidence per line (the hard filters each candidate passed or failed, the confidence and the rule that matched,
// computed now by the matching engine while the deduction is at intake or matching, else the match of record), the
// classification (D58), the link to the activity with the M1 / M2 hand-off it will take (D30, D63), the close of the
// remainder with a dispute (charge-back and write-off are Phase 4), and the posting rounds that carry its lines (posting
// sets: posted, parked or reversed before posting; Simulated ERP). The evidence gate and anomalies are the 2C engines'.
import {
  deductionLineAnomalies, disputeRouteFor, isTradeActivity, linkRefusal, matchClaimLine, matchDeduction, matchDeductionLine, stageAssignees, type Anomaly, type DeductionLineMatch, type DeductionMatch,
  type LineMatch
} from "@/domain/engines";
import {
  AGENTS, DEDUCTION_LABELS, POSTING_LABELS, type AgentRun, type AiOutput, type Claim, type ClaimLine, type ClaimLineMatchFields, type DeductionStageCode, type Dispute, type DisputeReason, type Evidence,
  type Id, type MatchResult, type Promotion, type Settlement, type StoreVisit, type TradeActivity, type World
} from "@/domain/types";
import { formatAed } from "@/lib/format";
import { undecidedAmount } from "./desk.logic";

export const CLAIM_KEYS = [
  "promotions", "promotionLines", "mechanics", "evidence", "sellOut", "erpInvoices", "claims", "claimLines", "policies", "skus", "brands", "settlements", "creditNotes",
  "disputes", "disputeRoutes", "matchResults", "agentRuns", "aiOutputs", "stores", "storeVisits", "retailPartners", "people", "stageMap"
] as const;
export type ClaimSlice = Pick<World, (typeof CLAIM_KEYS)[number]>;

/** The Claims Analyst the session acts as (the deduction's steps are the Claims Analyst's). */
export const ANALYST_ID = "ps-mariam";

export interface Amounts {
  claimed: number;
  accepted: number;
  disputed: number;
  recovered: number;
  writtenOff: number;
  /** Carried by posted rounds (posting sets Posted in the Simulated ERP). */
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

/** The decision of record on a line (D55): the Settler clears for posting, a person accepts. */
export interface LineDecision {
  byAgent: boolean;
  byName: string;
  at: string;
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
  /** Match status of record (PG Claim Line, D58). */
  recorded: ClaimLineMatchFields | null;
  /** The matching engine now (hard filters, candidates, confidence): only while the deduction is at intake or matching. */
  live: DeductionLineMatch | null;
  /** The activity lines the line claims against, by name. */
  activityLines: string[];
  decision: LineDecision | null;
}

/** The deduction's own steps on the PG Deduction graph Phase 3 runs (unit claim and write-off are Phase 4). */
export interface DeductionStep {
  code: DeductionStageCode;
  label: string;
  state: "done" | "current" | "next";
}

export interface LinkView {
  /** none: no candidate; proposed: by the Exception Queue Worker (or recorded); requested: M2, waiting for the assignee; applied. */
  state: "none" | "proposed" | "requested" | "applied";
  activity: { id: Id; name: string; stageCode: string; stageLabel: string } | null;
  proposedBy: string | null;
  /** The hand-off a link would take now (D30): M1 when the session holds the activity's step, else M2. */
  mode: "M1" | "M2" | null;
  modeNote: string | null;
  /** Who holds the activity's step. */
  holders: string;
  /** Why the link cannot be applied now, or null. */
  refusal: string | null;
  /** The activity sits at finance review or in its rework: the finance review desk has it. */
  atFinanceReview: boolean;
}

export interface RemainderLine {
  lineId: Id;
  status: "duplicate" | "unmatched";
  amount: number;
  /** Still undecided: a close opens a dispute card for it. */
  toDispute: number;
  alreadyDisputed: boolean;
  route: { label: string; owner: string; slaDays: number } | null;
}

export interface CloseView {
  /** The deduction is at matching or close. */
  open: boolean;
  allowed: boolean;
  reason: string | null;
  remainder: RemainderLine[];
  remainderTotal: number;
  disputesToOpen: number;
}

export interface DeductionView {
  stageCode: DeductionStageCode;
  stageLabel: string;
  steps: DeductionStep[];
  channel: string;
  simulated: boolean;
  /** A portal claim names the Retail Partner who uploaded it (D36). */
  uploadedBy: string | null;
  readBy: { label: string; ai: boolean };
  classification: string | null;
  statementReference: string;
  statementAmount: number;
  statementDate: string;
  matchedAmount: number;
  duplicateAmount: number;
  unmatchedAmount: number;
  preRebase: boolean;
  matchNote: string | null;
  closeNote: string | null;
  closedAt: string | null;
  link: LinkView;
  close: CloseView;
  /** What "Match the lines" would record now (the matching engine), at intake or matching only. */
  suggestion: DeductionMatch | null;
}

/** A posting round that carries lines of this deduction (PG Posting Set, D54). */
export interface RoundView {
  settlement: Settlement;
  state: "posted" | "parked" | "reversed" | "legacy";
  label: string;
  round: number | null;
  attempt: number | null;
  preRebase: boolean;
  gross: number;
  /** Of the round, on this deduction's lines. */
  here: number;
  documents: number;
  creditNoteId: Id;
  creditNoteVoid: boolean;
  erpNumbers: string | null;
  reversalReason: string | null;
  at: string;
}

export interface ClearedView {
  lines: number;
  amount: number;
  at: string | null;
}

export interface ClaimRecordView {
  claim: Claim;
  partnerName: string;
  /** The activity the deduction claims against: the one linked, else the proposed one, else the legacy promotion. */
  promotion: Promotion | null;
  intakeRun: AgentRun | null;
  extraction: AiOutput | null;
  linesTotal: number;
  totalsAgree: boolean;
  lines: LineView[];
  totals: Amounts;
  /** Null for a claim from before the rebase with no deduction fields. */
  deduction: DeductionView | null;
  rounds: RoundView[];
  clearedBySettler: ClearedView;
  acceptedByPeople: ClearedView;
}

const sum = (xs: readonly number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;
const nameOf = (w: Pick<World, "people">, id: Id) => w.people.find((p) => p.id === id)?.name ?? id;
const stageLabelOf = (w: Pick<World, "stageMap">, code: string) => w.stageMap.find((r) => r.stageCode === code)?.label ?? code;

/** A round's state on the new spine: the posting set's park status; a row without one is a legacy settlement. */
export function roundState(s: Settlement): RoundView["state"] {
  const ps = s.postingSet;
  if (ps === undefined) return s.status === "reversed" ? "reversed" : "legacy";
  if (ps.parkStatus === "posted") return "posted";
  if (ps.parkStatus === "reversed") return "reversed";
  return "parked";
}

/** What posted rounds carry on a line (a reversed or parked set carries nothing; a legacy row counts while not reversed). */
export function postedOn(w: Pick<World, "settlements">, lineId: Id): number {
  return sum(w.settlements.filter((s) => roundState(s) === "posted" || roundState(s) === "legacy").flatMap((s) => s.allocations).filter((a) => a.lineId === lineId).map((a) => a.amount));
}
/** Kept for the readers that ask what is settled on a line: what posted rounds carry. */
export const settledOn = postedOn;

function amountsOf(w: Pick<World, "settlements">, l: ClaimLine): Amounts {
  return { claimed: l.claimedAmount, accepted: l.acceptedAmount, disputed: l.disputedAmount, recovered: l.recoveredAmount, writtenOff: l.writtenOffAmount, settled: postedOn(w, l.id), undecided: undecidedAmount(l) };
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

/**
 * F7, said honestly: AI only where the model read the document. A deduction from a channel other than "by hand" with
 * no reader source is a sample read in the demo (its lines filled in, no model call): it says so.
 */
export function readByLabel(c: Pick<Claim, "intakeSource" | "intakeConfidence"> & { deduction?: Pick<NonNullable<Claim["deduction"]>, "channel"> }): { label: string; ai: boolean } {
  if (c.intakeSource === "manual" && c.deduction !== undefined && c.deduction.channel !== "manual") return { label: "Simulated read: the sample's lines filled in, no model call", ai: false };
  if (c.intakeSource === "manual") return { label: "Typed by hand", ai: false };
  if (c.intakeSource === "kissflow_native") return { label: "Read by Kissflow's own document reader (rules)", ai: false };
  return { label: c.intakeConfidence === null ? "Read by Claim Intake (AI + rules)" : `Read by Claim Intake (AI + rules) · ${Math.round(c.intakeConfidence * 100)}% at intake`, ai: true };
}

const STEPS: DeductionStageCode[] = ["DED.INTAKE", "DED.MATCH", "DED.CLOSE", "DED.DONE"];
/** Phase 4: the sales unit claim between matching and Close; the write-off approval when the close wrote one off. */
const LOOP_STEPS: DeductionStageCode[] = ["DED.INTAKE", "DED.MATCH", "DED.UNIT_CLAIM", "DED.CLOSE", "DED.DONE"];
export function deductionSteps(code: DeductionStageCode, loop = false, writeOff = false): DeductionStep[] {
  const steps = loop ? (writeOff ? [...LOOP_STEPS.slice(0, 4), "DED.WRITEOFF", "DED.DONE"] as DeductionStageCode[] : LOOP_STEPS) : STEPS;
  const at = steps.indexOf(code === "DED.CLASSIFY" ? "DED.MATCH" : code);
  return steps.map((c, i) => ({ code: c, label: DEDUCTION_LABELS.stage[c], state: code === "DED.DONE" || i < at ? "done" : i === at ? "current" : "next" }));
}

const ROUND_LABEL: Record<RoundView["state"], string> = { posted: "Posted (Simulated ERP)", parked: "Parked (Simulated ERP)", reversed: "Reversed before posting", legacy: "Settled before the rebase" };

function roundsOf(w: ClaimSlice, claim: Claim, lineIds: ReadonlySet<Id>): RoundView[] {
  return w.settlements
    .filter((s) => s.claimId === claim.id || s.allocations.some((a) => lineIds.has(a.lineId)))
    .map((s) => {
      const ps = s.postingSet;
      const state = roundState(s);
      const cn = w.creditNotes.find((c) => c.id === s.creditNoteId);
      return {
        settlement: s, state, label: ROUND_LABEL[state], round: ps?.round ?? null, attempt: ps?.attempt ?? null, preRebase: ps?.preRebase ?? true, gross: ps?.totalGross ?? s.amount,
        here: sum(s.allocations.filter((a) => lineIds.has(a.lineId)).map((a) => a.amount)), documents: ps?.lines.length ?? 1, creditNoteId: s.creditNoteId, creditNoteVoid: cn?.status === "void" || state === "reversed",
        erpNumbers: state === "posted" || state === "parked" ? (ps?.erpDocNumbers ?? null) : null, reversalReason: ps?.reversalReason ?? null, at: ps?.postedAt ?? ps?.reversedAt ?? ps?.parkedAt ?? s.approvedAt
      };
    })
    .sort((a, b) => (a.round ?? 0) - (b.round ?? 0) || (a.attempt ?? 0) - (b.attempt ?? 0) || a.at.localeCompare(b.at));
}

function cleared(lines: readonly ClaimLine[], byAgent: boolean): ClearedView {
  const xs = lines.filter((l) => l.match?.decidedBy !== null && l.match?.decidedBy !== undefined && (l.match.decidedBy.kind === "agent") === byAgent && l.acceptedAmount > 0);
  const at = xs.map((l) => l.match?.decidedAt ?? "").filter((x) => x !== "").sort();
  return { lines: xs.length, amount: sum(xs.map((l) => l.acceptedAmount)), at: at[0] ?? null };
}

/** The M1 / M2 hand-off a link would take now (the services' rule, D30). */
export function linkModeFor(a: TradeActivity, w: Pick<World, "people">, analystId: Id = ANALYST_ID): { mode: "M1" | "M2"; note: string; holders: string } {
  const holderIds = stageAssignees(a, w).personIds;
  const holders = holderIds.map((h) => nameOf(w, h)).join(", ") || "nobody yet";
  const kf = (id: Id) => w.people.find((p) => p.id === id)?.kissflowUserId ?? null;
  if (holderIds.includes(analystId)) return { mode: "M1", note: "Applied now: you hold the activity's step.", holders };
  if (holderIds.some((h) => kf(h) === kf(analystId))) return { mode: "M1", note: "M1 · applied now because you are also the current assignee (one-account demo, D30).", holders };
  return { mode: "M2", note: `M2 · recorded for ${holders}, who holds the activity's step; their next action applies it.`, holders };
}

const FIN_STAGES = new Set(["ACT.FIN", "ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET", "ACT.R1", "ACT.R2", "ACT.R3", "ACT.R4"]);

function linkView(w: ClaimSlice, c: Claim & { deduction: NonNullable<Claim["deduction"]> }, lines: readonly ClaimLine[]): LinkView {
  const d = c.deduction;
  const target = d.linkedActivityIds[0] ?? d.pendingLink?.activityId ?? d.proposedActivityId;
  const p = target === null || target === undefined ? undefined : w.promotions.find((x) => x.id === target);
  const a = p !== undefined && isTradeActivity(p) ? p : null;
  const state: LinkView["state"] = d.linkedActivityIds.length > 0 ? "applied" : d.pendingLink !== null && d.pendingLink !== undefined ? "requested" : a !== null ? "proposed" : "none";
  const activity = a === null ? null : { id: a.id, name: a.name, stageCode: a.tradeActivity.stageCode, stageLabel: stageLabelOf(w, a.tradeActivity.stageCode) };
  const proposedBy = state === "proposed" ? (d.linkedById !== null && d.linkedById !== undefined ? nameOf(w, d.linkedById) : AGENTS.exception_worker.name) : state === "requested" && d.pendingLink ? nameOf(w, d.pendingLink.requestedById) : null;
  if (a === null) {
    const why = d.stageCode === "DED.INTAKE" ? "Match the lines first: matching proposes the activity." : lines.some((l) => l.match?.matchStatus === "matched") ? "No single activity is proposed: the exception queue decides." : "No line matched an activity: there is nothing to link.";
    return { state, activity, proposedBy, mode: null, modeNote: null, holders: "", refusal: state === "none" ? why : null, atFinanceReview: false };
  }
  const mode = linkModeFor(a, w);
  const matched = lines.filter((l) => l.match?.matchStatus === "matched");
  const refusal =
    state === "applied" ? null
      : d.stageCode !== "DED.MATCH" ? `${c.id} is at ${DEDUCTION_LABELS.stage[d.stageCode]}: a link is recorded at matching.`
        : matched.length === 0 ? "No line is matched: match the lines before linking."
          : linkRefusal(a) !== null ? `${a.name} cannot take a link: ${linkRefusal(a)}.`
            : null;
  return { state, activity, proposedBy, mode: mode.mode, modeNote: mode.note, holders: mode.holders, refusal, atFinanceReview: FIN_STAGES.has(a.tradeActivity.stageCode) };
}

const REMAINDER_REASON: Record<RemainderLine["status"], DisputeReason> = { duplicate: "duplicate", unmatched: "not_in_plan" };

function closeView(w: ClaimSlice, c: Claim & { deduction: NonNullable<Claim["deduction"]> }, lines: readonly ClaimLine[], link: LinkView): CloseView {
  const d = c.deduction;
  const open = d.stageCode === "DED.MATCH" || d.stageCode === "DED.CLOSE";
  const remainder: RemainderLine[] = lines
    .filter((l) => l.match?.matchStatus === "duplicate" || l.match?.matchStatus === "unmatched")
    .map((l) => {
      const status = l.match?.matchStatus as RemainderLine["status"];
      const route = disputeRouteFor(w.disputeRoutes, REMAINDER_REASON[status]);
      const owner = route === undefined ? "" : route.routeTo === "finance" ? "the Commercial Finance queue" : route.routeTo === "initiator" ? "the activity's initiator" : "level 3 for the scope";
      return { lineId: l.id, status, amount: l.claimedAmount, toDispute: undecidedAmount(l), alreadyDisputed: w.disputes.some((x) => x.claimLineId === l.id), route: route === undefined ? null : { label: route.label, owner, slaDays: route.slaDays } };
    });
  // A closed deduction cannot link any more (D63): with matched lines and a linkable activity, the link comes first.
  const linkFirst = open && link.state !== "applied" && link.activity !== null && link.refusal === null;
  const reason = !open ? (d.stageCode === "DED.DONE" ? "Closed." : "Match the lines first: a deduction is closed from matching.") : linkFirst ? `Link the matched lines to ${link.activity?.name} first: a closed deduction cannot link any more.` : null;
  return {
    open, allowed: open && !linkFirst, reason, remainder, remainderTotal: sum(remainder.map((r) => r.amount)), disputesToOpen: remainder.filter((r) => r.toDispute > 0).length
  };
}

export function claimRecordView(w: ClaimSlice, claimId: string): ClaimRecordView | null {
  const claim = w.claims.find((c) => c.id === claimId);
  if (claim === undefined) return null;
  const claimLines = w.claimLines.filter((l) => l.claimId === claimId).sort((a, b) => a.lineNo - b.lineNo);
  const d = claim.deduction;
  const matching = d !== undefined && (d.stageCode === "DED.INTAKE" || d.stageCode === "DED.MATCH") && claim.status !== "void";
  const lines: LineView[] = claimLines.map((line) => {
    const live = matching ? matchDeductionLine(w, line.id) : null;
    // While matching, the checks are those of the candidate the rules found (the line names no activity line yet at intake).
    const match = live !== null && live.status === "matched" && live.match !== null ? live.match : matchClaimLine(w, line.id);
    const activityId = live?.activityId ?? line.promotionId;
    // The most recent match result carries the stored decision (a re-match adds a newer record).
    const mr = w.matchResults.filter((m) => m.claimLineId === line.id).sort((x, y) => y.matchedAt.localeCompare(x.matchedAt))[0] ?? null;
    const by = line.match?.decidedBy ?? null;
    const lineIds = line.promotionLineIds.length > 0 ? line.promotionLineIds : (live?.activityLineIds ?? []);
    return {
      line,
      mechanicName: w.mechanics.find((m) => m.id === line.mechanicId)?.name ?? line.mechanicId,
      match,
      anomalies: deductionLineAnomalies(w, line.id),
      amounts: amountsOf(w, line),
      stored: { decision: mr?.agentDecision ?? null, run: w.agentRuns.find((r) => r.id === mr?.agentRunId) ?? null, explanation: w.aiOutputs.find((o) => o.id === mr?.explanationId) ?? null },
      stores: gateStores(w, activityId, match),
      disputes: w.disputes.filter((x) => x.claimLineId === line.id),
      recorded: line.match ?? null,
      live,
      activityLines: lineIds,
      decision: by === null || line.match?.decidedAt === null || line.match?.decidedAt === undefined ? null : { byAgent: by.kind === "agent", byName: by.kind === "agent" ? AGENTS[by.agent].name : nameOf(w, by.personId), at: line.match.decidedAt }
    };
  });
  const lineIds = new Set(claimLines.map((l) => l.id));
  const linesTotal = sum(claimLines.map((l) => l.claimedAmount));
  const totals = lines.reduce<Amounts>(
    (a, l) => ({ claimed: a.claimed + l.amounts.claimed, accepted: a.accepted + l.amounts.accepted, disputed: a.disputed + l.amounts.disputed, recovered: a.recovered + l.amounts.recovered, writtenOff: a.writtenOff + l.amounts.writtenOff, settled: a.settled + l.amounts.settled, undecided: a.undecided + l.amounts.undecided }),
    { claimed: 0, accepted: 0, disputed: 0, recovered: 0, writtenOff: 0, settled: 0, undecided: 0 }
  );
  let deduction: DeductionView | null = null;
  let activityId: Id | null = claim.promotionId;
  if (d !== undefined) {
    const withD = claim as Claim & { deduction: NonNullable<Claim["deduction"]> };
    const link = linkView(w, withD, claimLines);
    activityId = link.activity?.id ?? claim.promotionId;
    const up = d.claimDocument.uploadedBy;
    deduction = {
      stageCode: d.stageCode, stageLabel: DEDUCTION_LABELS.stage[d.stageCode], steps: deductionSteps(d.stageCode, d.claimRoute != null, d.closeOutcome === "write_off" || d.stageCode === "DED.WRITEOFF"), channel: DEDUCTION_LABELS.channel[d.channel], simulated: d.channel === "email" || d.channel === "whatsapp",
      uploadedBy: d.channel === "portal_claim" && up.kind === "human" ? nameOf(w, up.personId) : null, readBy: readByLabel(claim),
      classification: d.classification === null ? null : DEDUCTION_LABELS.classification[d.classification], statementReference: d.statementReference, statementAmount: d.statementAmount, statementDate: d.statementDate,
      matchedAmount: d.matchedAmount, duplicateAmount: d.duplicateAmount, unmatchedAmount: d.unmatchedAmount, preRebase: d.preRebase, matchNote: d.matchNote ?? null, closeNote: d.closeNote ?? null, closedAt: d.closedAt ?? null,
      link, close: closeView(w, withD, claimLines, link), suggestion: matching ? matchDeduction(w, claim.id) : null
    };
  }
  return {
    claim,
    partnerName: w.retailPartners.find((p) => p.id === claim.partnerId)?.name ?? claim.partnerId,
    promotion: w.promotions.find((p) => p.id === activityId) ?? null,
    intakeRun: w.agentRuns.find((r) => r.agent === "claim_intake" && r.recordsTouched.some((t) => t.kind === "claim" && t.id === claimId)) ?? null,
    extraction: w.aiOutputs.find((o) => o.kind === "claim_extraction_note" && o.recordRef.kind === "claim" && o.recordRef.id === claimId) ?? null,
    linesTotal,
    totalsAgree: linesTotal === claim.documentTotal,
    lines,
    totals,
    deduction,
    rounds: roundsOf(w, claim, lineIds),
    clearedBySettler: cleared(claimLines, true),
    acceptedByPeople: cleared(claimLines, false)
  };
}

/** The line statuses "Match the lines" records: the matching engine's, each with its reason, and the activity it proposes. */
export function matchInputFrom(s: DeductionMatch): { lines: Array<{ lineId: Id; status: DeductionLineMatch["status"]; reason: string; duplicateOfLineId: Id | null; promotionLineIds?: Id[] }>; proposedActivityId: Id | null } {
  return {
    lines: s.lines.map((l) => ({ lineId: l.claimLineId, status: l.status, reason: l.reason, duplicateOfLineId: l.duplicateOfLineId, ...(l.status === "matched" ? { promotionLineIds: l.activityLineIds } : {}) })),
    proposedActivityId: s.activityIds.length === 1 ? s.activityIds[0] : null
  };
}

/** Whether recording the rules' match would change anything: at Intake, before a classification, or when a line's status differs. */
export function matchWouldChange(v: Pick<ClaimRecordView, "deduction" | "lines">): boolean {
  const s = v.deduction?.suggestion;
  if (s === null || s === undefined) return false;
  if (v.deduction?.stageCode === "DED.INTAKE" || v.deduction?.classification === null) return true;
  return s.lines.some((m) => v.lines.find((l) => l.line.id === m.claimLineId)?.recorded?.matchStatus !== m.status);
}

/** One sentence for the match summary: amounts and the classification the engine gives (D58). */
export function matchSummary(s: Pick<DeductionMatch, "matchedAmount" | "duplicateAmount" | "unmatchedAmount" | "classification">): string {
  return `${formatAed(s.matchedAmount)} matched, ${formatAed(s.duplicateAmount)} duplicate, ${formatAed(s.unmatchedAmount)} unmatched: ${DEDUCTION_LABELS.classification[s.classification]}.`;
}

export const ROUND_STATE_TONE: Record<RoundView["state"], "proof" | "attention" | "critical" | "neutral"> = { posted: "proof", parked: "attention", reversed: "critical", legacy: "neutral" };
export const POSTING_DOC_LABEL = POSTING_LABELS.document;
