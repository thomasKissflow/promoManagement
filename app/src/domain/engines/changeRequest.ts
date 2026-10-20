// Change requests on a trade activity (rebase design v2 §2.6, §2.4 cancellation, §2.5 M1/M2; Phase 4): who may revise
// or cancel, when, and what applying the request does on the activity's own graph.
//
// Revise: the initiator or the level 1 approver of record, exactly at ACT.APPROVED, before the start, not cancelled, no
// other live request. New dates within ±change.windowDays of the originals, not in the past, end ≥ start; lines change
// quantity, rate or amount only; a sub-type of the same posting class. Applying it (M1: the requester holds ACT.APPROVED)
// writes the change and Revise_Requested, and the activity goes back to approval: a dates-only change is re-approved by
// the first level of record only (level 1 when it runs: pre-rebase activities routed without level 1 re-approve at their
// first level), anything else by every level of record and the principal step when it runs.
//
// Cancel: an actor of record before the start or after the end; during the campaign only the cancel.duringCampaignLevel
// person (level 2 of record → the directory's level 2 for the scope → the highest level of record above level 1). Not at
// a principal step, no line proof, no deduction link, one live cancel; a refusal names who may cancel. Applying it sets
// the cancellation fields and submits into the branch: no agreement issued → ACT.CANCELLED; agreement issued → (after the
// end: ACT.CXL_FIN, the finance controller) → ACT.CXL_L3 (Cancel_Approver: level 3 of record → the directory's level 3
// → the highest level of record above level 1 → routing.fallbackPosition → the Admin queue) → ACT.CANCELLED, which the
// final actor rejects in the same session with the reason. A cancellation approver may reverse: the flag goes back to
// No and the activity returns to the step it was cancelled from. Pure: asOf is passed in.
import {
  APPROVAL_LEVELS, LEVEL_STAGE_CODES, type ActivityCancellation, type ActivityStageCode, type ApprovalLevel, type CancelPhase, type ChangeApplyMode, type ChangeRequest,
  type ChangeRequestStatus, type Claim, type Id, type IsoDateTime, type Person, type PromotionLine, type ProposedLineChange, type RevisionScope, type TradeActivity,
  type TradeActivityFields, type World
} from "@/domain/types";
import { dubaiDayIndex } from "@/lib/time";
import { activityRoutingItem, isRetiredActivity, routingInputsFor, type ActivityRoutingData } from "./activity";
import { stageAssignees } from "./activityFlow";
import { round, sum } from "./common";
import { positionLabel, resolveApprovers } from "./routing";
import { settingValue } from "./settings";

/** What the change-request checks read: the routing data (directory, people, stage map, policy, masters) and the activity types. */
export type ChangeData = ActivityRoutingData & Pick<World, "activityTypes">;

const uniq = (xs: readonly Id[]): Id[] => [...new Set(xs)];
const dayOf = (iso: IsoDateTime): number => dubaiDayIndex(Date.parse(iso));
const nameOf = (people: readonly Person[], id: Id): string => people.find((p) => p.id === id)?.name ?? id;
const namesOf = (people: readonly Person[], ids: readonly Id[]): string => (ids.length === 0 ? "nobody" : ids.map((x) => nameOf(people, x)).join(" or "));
const stageLabel = (data: Pick<ActivityRoutingData, "stageMap">, code: ActivityStageCode): string => data.stageMap.find((r) => r.stageCode === code)?.label ?? code;

const PRINCIPAL_STEPS: readonly ActivityStageCode[] = ["ACT.PRE", "ACT.PRINCIPAL", "ACT.P_ACCEPT"];
const DRAFT_STEPS: readonly ActivityStageCode[] = ["ACT.REQ", "ACT.UPLOAD"];
const CANCEL_STEPS: readonly ActivityStageCode[] = ["ACT.CXL_FIN", "ACT.CXL_L3"];
/** Posted or past posting: a cancel would need a reversal flow (design §2.6, decision 25). */
const POSTED_STEPS: readonly ActivityStageCode[] = ["ACT.POST_APPR", "ACT.ERP", "ACT.P_DISPUTE", "ACT.P_DISPUTE_INIT", "ACT.P_DISPUTE_L3", "ACT.P_DISPUTE_EXTRA", "ACT.REVIEW"];

// ── Timing and people ──────────────────────────────────────────────────────────────────────────────────────────

/** Cancel_Phase: before the start day, after the end day, else during (Dubai days, inclusive window). */
export function cancelPhaseOf(p: Pick<TradeActivity, "start" | "end">, asOf: IsoDateTime): CancelPhase {
  const today = dayOf(asOf);
  if (today < dayOf(p.start)) return "before_start";
  return today > dayOf(p.end) ? "after_end" : "during";
}

/** The actor slots of record: the initiator, every level approver of record, the finance reviewer and posting approver of record. */
export function actorsOfRecord(p: TradeActivity): Id[] {
  const ta = p.tradeActivity;
  return uniq([p.ownerId, ...ta.levels.flatMap((l) => l.approverIds), ...ta.financeReviewerIds, ...ta.postingApproverIds]);
}

export interface PersonChain {
  personIds: Id[];
  /** Which link of the chain gave them. */
  from: "record" | "directory" | "higher_level_of_record" | "fallback_position" | "admin" | "none";
  note: string;
}

/** The highest level of record above level 1 (4, then 3, then 2). */
function highestAboveL1(ta: TradeActivityFields): { level: ApprovalLevel; personIds: Id[] } | null {
  for (const level of [4, 3, 2] as ApprovalLevel[]) {
    const ids = ta.levels.find((s) => s.level === level)?.approverIds ?? [];
    if (ids.length > 0) return { level, personIds: ids };
  }
  return null;
}

function levelChain(p: TradeActivity, level: ApprovalLevel, data: ActivityRoutingData, asOf: IsoDateTime, withFallback: boolean): PersonChain {
  const ta = p.tradeActivity;
  const people = data.people;
  const ofRecord = ta.levels.find((l) => l.level === level)?.approverIds ?? [];
  if (ofRecord.length > 0) return { personIds: ofRecord, from: "record", note: `${namesOf(people, ofRecord)} (level ${level} of record)` };
  const item = activityRoutingItem(p, routingInputsFor(p, data, null));
  const dir = resolveApprovers({ item, level, roleType: "primary", asOf }, data);
  if (dir.found) {
    const ids = dir.approvers.map((a) => a.personId);
    return { personIds: ids, from: "directory", note: `${namesOf(people, ids)} (level ${level} from the directory${dir.position === null ? "" : `: ${positionLabel(dir.position)}`}; none of record)` };
  }
  const higher = highestAboveL1(ta);
  if (higher !== null) return { personIds: higher.personIds, from: "higher_level_of_record", note: `${namesOf(people, higher.personIds)} (the highest level of record, level ${higher.level})` };
  if (withFallback) {
    const position = settingValue(data.policySettings, "routing.fallbackPosition");
    const fb = resolveApprovers({ item, level, roleType: "primary", asOf, position }, data);
    if (fb.found) {
      const ids = fb.approvers.map((a) => a.personId);
      return { personIds: ids, from: "fallback_position", note: `${namesOf(people, ids)} (the fallback position: ${positionLabel(position)})` };
    }
    const admins = people.filter((x) => x.role === "admin" && (x.status ?? "active") === "active").map((x) => x.id);
    if (admins.length > 0) return { personIds: admins, from: "admin", note: `${namesOf(people, admins)} (the Admin queue: nobody else resolves)` };
  }
  return { personIds: [], from: "none", note: `nobody (no level ${level} resolves)` };
}

/** During the campaign only this person may cancel (cancel.duringCampaignLevel, level 2 by default; no fallback position). */
export const duringCampaignCancellers = (p: TradeActivity, data: ActivityRoutingData, asOf: IsoDateTime): PersonChain =>
  levelChain(p, settingValue(data.policySettings, "cancel.duringCampaignLevel"), data, asOf, false);

/** Cancel_Approver (cancel.approverLevel, level 3 by default), resolved when the cancel is applied. Never empty while an admin exists. */
export const cancelApproverChain = (p: TradeActivity, data: ActivityRoutingData, asOf: IsoDateTime): PersonChain =>
  levelChain(p, settingValue(data.policySettings, "cancel.approverLevel"), data, asOf, true);

/** M1 when the person holds the activity's current step, else M2 (the step holder's next action applies it). */
export function applyModeFor(p: TradeActivity, personId: Id, w: Pick<World, "people">): ChangeApplyMode {
  return stageAssignees(p, w).personIds.includes(personId) ? "m1" : "m2";
}

// ── Facts and status ───────────────────────────────────────────────────────────────────────────────────────────

/** Active lines with a proof reference (design §2.6: no line proof). */
export const linesWithProof = (p: TradeActivity, lines: readonly PromotionLine[]): PromotionLine[] =>
  lines.filter((l) => l.promotionId === p.id && l.tradeLine !== undefined && l.tradeLine.lineStatus === "active" && (l.tradeLine.claim.proofRef ?? "").trim() !== "");

/**
 * The deduction linked to the activity, if any: its own Deduction Link section, a deduction that applied a link to it,
 * an analyst's M2 link request, or a claimer's link recorded at the sales unit claim. A matcher's proposal is not a link.
 */
export function deductionLinkOf(p: TradeActivity, claims: readonly Claim[]): Id | null {
  const own = p.tradeActivity.deduction;
  if (own.claimSource === "deduction" || own.deductionId !== null) return own.deductionId ?? "linked";
  const c = claims.find((x) => {
    const d = x.deduction;
    if (x.status === "void" || d === undefined) return false;
    return d.linkedActivityIds.includes(p.id) || d.pendingLink?.activityId === p.id || (d.claim?.kind === "link" && d.claim.activityId === p.id);
  });
  return c?.id ?? null;
}

const submittedRevisesOn = (activityId: Id, all: readonly ChangeRequest[]): ChangeRequest[] =>
  all
    .filter((r) => r.targetActivityId === activityId && r.changeType === "revise" && r.stageCode === "CHG.DONE")
    .sort((a, b) => (a.submittedAt ?? "").localeCompare(b.submittedAt ?? "") || a.id.localeCompare(b.id));

/** Where a request stands, from the request and its activity (never stored, design §2.6). */
export function changeRequestStatus(cr: ChangeRequest, p: TradeActivity, all: readonly ChangeRequest[]): ChangeRequestStatus {
  if (cr.stageCode === "CHG.REQ") return "draft";
  const ta = p.tradeActivity;
  if (cr.changeType === "cancel") {
    if (ta.cancellation.cancelRequestId === cr.id) {
      if (!ta.cancellation.activityCancelled) return "reversed";
      return ta.stageCode === "ACT.CANCELLED" ? "done" : "in_approval";
    }
    return ta.stageCode === "ACT.DONE" || ta.stageCode === "ACT.CANCELLED" || ta.cancellation.activityCancelled ? "lapsed" : "awaiting_apply";
  }
  // A revise is the n-th submitted revise on the activity; it was applied once the revision round reached n.
  const n = submittedRevisesOn(p.id, all).findIndex((r) => r.id === cr.id) + 1;
  if (n > 0 && ta.revisionRound >= n) return ta.revisionRound === n && ta.reviseRequested === true ? "in_reapproval" : "done";
  return ta.stageCode === "ACT.APPROVED" ? "awaiting_apply" : "lapsed";
}

const LIVE: ReadonlySet<ChangeRequestStatus> = new Set(["draft", "awaiting_apply", "in_approval", "in_reapproval"]);

/** The activity's live requests (a draft, waiting to be applied, or in its approvals), the one being checked left out. */
export function liveChangeRequests(p: TradeActivity, all: readonly ChangeRequest[], selfId?: Id): ChangeRequest[] {
  return all.filter((r) => r.targetActivityId === p.id && r.id !== selfId && LIVE.has(changeRequestStatus(r, p, all)));
}

// ── Cancel ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface CancellationPlan {
  phase: CancelPhase;
  agreementIssued: boolean;
  /** The branch steps in order, ending at ACT.CANCELLED. */
  stages: ActivityStageCode[];
  /** Cancel_Approver when the agreement was issued (ACT.CXL_L3); null otherwise. */
  approver: PersonChain | null;
  /** notify.customerOnCancelDuringCampaign: the customer is told about a cancel during the campaign. */
  notifyCustomer: boolean;
}

export interface CancelEligibility {
  eligible: boolean;
  reasons: string[];
  phase: CancelPhase | null;
  /** Who may cancel now; a refusal names them. */
  mayCancelIds: Id[];
  mayCancelNote: string;
  plan: CancellationPlan | null;
  applyMode: ChangeApplyMode | null;
  /** Eligibility_Result, in words. */
  summary: string;
}

export interface ChangeCheckInput {
  activity: TradeActivity;
  activityLines: readonly PromotionLine[];
  requesterId: Id;
  asOf: IsoDateTime;
  data: ChangeData;
  claims: readonly Claim[];
  changeRequests: readonly ChangeRequest[];
  /** The request being checked (left out of "one live request"). */
  selfId?: Id;
}

/** The branch a cancel takes: no agreement → cancelled; agreement → (after the end: finance controller) → level 3 → cancelled. */
export function cancellationPlan(p: TradeActivity, phase: CancelPhase, data: ActivityRoutingData, asOf: IsoDateTime): CancellationPlan {
  const issued = p.tradeActivity.agreementIssued;
  const stages: ActivityStageCode[] = !issued ? ["ACT.CANCELLED"] : phase === "after_end" ? ["ACT.CXL_FIN", "ACT.CXL_L3", "ACT.CANCELLED"] : ["ACT.CXL_L3", "ACT.CANCELLED"];
  return {
    phase, agreementIssued: issued, stages, approver: issued ? cancelApproverChain(p, data, asOf) : null,
    notifyCustomer: phase === "during" && settingValue(data.policySettings, "notify.customerOnCancelDuringCampaign")
  };
}

function planSentence(plan: CancellationPlan, data: Pick<ActivityRoutingData, "stageMap">): string {
  const notify = plan.notifyCustomer ? " The customer is notified." : "";
  if (!plan.agreementIssued) return `No agreement issued: it goes straight to ${stageLabel(data, "ACT.CANCELLED")}.${notify}`;
  const first = plan.stages[0] === "ACT.CXL_FIN" ? "the finance controller decides first, then " : "";
  return `Agreement issued: ${first}the cancellation approver ${plan.approver?.note ?? "nobody"} decides.${notify}`;
}

export function cancelEligibility(i: ChangeCheckInput): CancelEligibility {
  const { activity: p, data, asOf } = i;
  const ta = p.tradeActivity;
  const people = data.people;
  const reasons: string[] = [];
  const code = ta.stageCode;
  if (isRetiredActivity(p) || code === "ACT.CANCELLED" || ta.cancellation.activityCancelled) reasons.push("The activity is already cancelled.");
  else if (code === "ACT.DONE") reasons.push("The activity is completed.");
  else if (DRAFT_STEPS.includes(code)) reasons.push("The activity is not submitted yet: there is nothing in progress to cancel.");
  else if (PRINCIPAL_STEPS.includes(code)) reasons.push(`The activity is at a principal step (${stageLabel(data, code)}): cancel after the principal decides.`);
  else if (POSTED_STEPS.includes(code)) reasons.push(`The activity is at ${stageLabel(data, code)}: a cancel after posting needs a reversal, which is not built.`);
  if (!settingValue(data.policySettings, "cancel.allowAfterProof")) {
    const proven = linesWithProof(p, i.activityLines);
    if (proven.length > 0) reasons.push(`Proof is attached on ${proven.length} line${proven.length === 1 ? "" : "s"}.`);
  }
  const link = deductionLinkOf(p, i.claims);
  if (link !== null) reasons.push(link === "linked" ? "A deduction is linked to the activity." : `Deduction ${link} is linked to the activity.`);
  const live = liveChangeRequests(p, i.changeRequests, i.selfId).filter((r) => r.changeType === "cancel");
  if (live.length > 0) reasons.push(`A cancellation is already raised (${live[0].id}, by ${nameOf(people, live[0].requesterId)}).`);
  if (CANCEL_STEPS.includes(code) && live.length === 0) reasons.push("A cancellation is already in approval.");

  const phase = cancelPhaseOf(p, asOf);
  let mayCancelIds: Id[];
  let mayCancelNote: string;
  if (phase === "during") {
    const chain = duringCampaignCancellers(p, data, asOf);
    mayCancelIds = chain.personIds;
    mayCancelNote = chain.personIds.length === 0 ? "During the campaign only the level-2 person may cancel, and nobody resolves." : `During the campaign only ${chain.note} may cancel.`;
  } else {
    mayCancelIds = actorsOfRecord(p);
    mayCancelNote = `${phase === "before_start" ? "Before the start" : "After the end"} any actor of record may cancel: ${namesOf(people, mayCancelIds)}.`;
  }
  if (!mayCancelIds.includes(i.requesterId)) reasons.push(`${nameOf(people, i.requesterId)} may not cancel now. ${mayCancelNote}`);

  const eligible = reasons.length === 0;
  const plan = eligible ? cancellationPlan(p, phase, data, asOf) : null;
  const applyMode = eligible ? applyModeFor(p, i.requesterId, data) : null;
  const when = { before_start: "before the start", during: "during the campaign", after_end: "after the end" }[phase];
  const summary = eligible && plan !== null
    ? `Eligible ${when}: ${nameOf(people, i.requesterId)} may cancel. ${planSentence(plan, data)}`
    : `Refused: ${reasons.join(" ")}`;
  return { eligible, reasons, phase, mayCancelIds, mayCancelNote, plan, applyMode, summary };
}

/** What applying an eligible cancel writes (Cancellation section) and the step it submits into. */
export function cancelApplyPatch(p: TradeActivity, cr: ChangeRequest, plan: CancellationPlan, applierId: Id): { cancellation: ActivityCancellation; next: ActivityStageCode } {
  return {
    cancellation: {
      activityCancelled: true, cancellationReason: cr.reason, cancelRequestId: cr.id, cancelRaisedById: cr.requesterId, cancelRaisedAt: cr.submittedAt ?? cr.createdAt, cancelPhase: plan.phase,
      cancelApproverIds: plan.approver?.personIds ?? [], cancelFinalActorId: plan.agreementIssued ? null : applierId, cancelRaisedStage: p.tradeActivity.stageCode
    },
    next: plan.stages[0]
  };
}

/**
 * Where a cancel can be applied (D126): Kissflow lets the Cancellation section be written only at these steps, so a
 * cancel elsewhere is refused naming the step (the app's wider rule, D121, is the eligibility; this is the graph's).
 */
export const CANCEL_WRITABLE_STEPS: readonly ActivityStageCode[] = ["ACT.PRINCIPAL_RET", "ACT.APPROVED", "ACT.HOLD", "ACT.EXEC", "ACT.EXEC_LATE"];

/** Null when a cancel can be applied at the activity's step; else why not, in words. */
export function cancelStepRefusalAt(p: TradeActivity, data: Pick<ActivityRoutingData, "stageMap">): string | null {
  const code = p.tradeActivity.stageCode;
  if (CANCEL_WRITABLE_STEPS.includes(code)) return null;
  return `A cancel is applied at ${CANCEL_WRITABLE_STEPS.map((c) => stageLabel(data, c)).join(", ")}; ${p.name} is at ${stageLabel(data, code)}, where Kissflow does not take the cancellation fields (D126).`;
}

/** cancelEligibility plus the graph's step rule (D126): what the services and the screen check before a cancel is raised. */
export function cancelEligibilityOnGraph(i: ChangeCheckInput): CancelEligibility {
  const ok = cancelEligibility(i);
  const step = cancelStepRefusalAt(i.activity, i.data);
  if (step === null || ok.reasons.includes(step)) return ok;
  const reasons = [...ok.reasons, step];
  return { ...ok, eligible: false, reasons, plan: null, applyMode: null, summary: `Refused: ${reasons.join(" ")}` };
}

/** Who may act at a cancellation step, with the reason when the person may not. */
export function cancelStepRefusal(p: TradeActivity, personId: Id, w: Pick<World, "people">): string | null {
  const ta = p.tradeActivity;
  const code = ta.stageCode;
  if (code !== "ACT.CXL_FIN" && code !== "ACT.CXL_L3" && code !== "ACT.CANCELLED") return "The activity is not in the cancellation branch.";
  const holders = stageAssignees(p, w).personIds;
  return holders.includes(personId) ? null : `${nameOf(w.people, personId)} does not hold this step: ${namesOf(w.people, holders)} does.`;
}

/** Approve at ACT.CXL_FIN → ACT.CXL_L3; at ACT.CXL_L3 → ACT.CANCELLED with the approver as Cancel_Final_Actor. */
export function approveCancelStep(p: TradeActivity, approverId: Id): { cancellation: ActivityCancellation; next: ActivityStageCode } {
  const ta = p.tradeActivity;
  if (ta.stageCode === "ACT.CXL_FIN") return { cancellation: { ...ta.cancellation }, next: "ACT.CXL_L3" };
  if (ta.stageCode === "ACT.CXL_L3") return { cancellation: { ...ta.cancellation, cancelFinalActorId: approverId }, next: "ACT.CANCELLED" };
  throw new Error(`${p.id} is at ${ta.stageCode}: only the cancellation approvals approve a cancel.`);
}

/** Reverse at ACT.CXL_FIN or ACT.CXL_L3: the flag back to No, back to the step the cancel was applied from (the request stays on record). */
export function reverseCancel(p: TradeActivity): { cancellation: ActivityCancellation; backTo: ActivityStageCode } {
  const ta = p.tradeActivity;
  if (!CANCEL_STEPS.includes(ta.stageCode)) throw new Error(`${p.id} is at ${ta.stageCode}: a cancel is reversed in its approvals only.`);
  const backTo = ta.cancellation.cancelRaisedStage ?? null;
  if (backTo === null) throw new Error(`${p.id} has no Cancel_Raised_Stage to go back to.`);
  return { cancellation: { ...ta.cancellation, activityCancelled: false, cancelApproverIds: [], cancelFinalActorId: null }, backTo };
}

// ── Revise ─────────────────────────────────────────────────────────────────────────────────────────────────────

export type ReviseRequest = Pick<ChangeRequest, "newStart" | "newEnd" | "newSubTypeId" | "lineChanges" | "reasonToRevise">;

export interface ReviseEligibility {
  eligible: boolean;
  reasons: string[];
  scope: RevisionScope | null;
  /** The levels of record that re-approve. */
  reapprovalLevels: ApprovalLevel[];
  /** The approval steps the revision runs, in order (the activity returns to ACT.APPROVED after the last). */
  stages: ActivityStageCode[];
  summary: string;
}

const levelsOfRecord = (ta: TradeActivityFields): ApprovalLevel[] => APPROVAL_LEVELS.filter((l) => (ta.levels[l - 1]?.approverIds.length ?? 0) > 0);

/** The approval steps a revision of this scope runs: dates only → the first level of record; else every level of record, then the principal step when it runs. */
export function revisionStages(ta: TradeActivityFields, scope: RevisionScope): ActivityStageCode[] {
  const levels = levelsOfRecord(ta);
  const run = scope === "dates_only" ? levels.slice(0, 1) : levels;
  return [...run.map((l) => LEVEL_STAGE_CODES[l].primary), ...(scope !== "dates_only" && ta.routing?.principalStep === true ? (["ACT.PRINCIPAL"] as ActivityStageCode[]) : [])];
}

/** After a revision approval step: the next step of the revision, else back to ACT.APPROVED (which sets Revise_Requested back). */
export function stageAfterRevision(ta: TradeActivityFields, from: ActivityStageCode): ActivityStageCode {
  const stages = revisionStages(ta, ta.revisionScope ?? "amount");
  const at = stages.indexOf(from.endsWith("_OD") ? (from.slice(0, -3) as ActivityStageCode) : from);
  return at >= 0 && at < stages.length - 1 ? stages[at + 1] : "ACT.APPROVED";
}

function lineChangeIssues(p: TradeActivity, lines: readonly PromotionLine[], changes: readonly ProposedLineChange[]): string[] {
  const issues: string[] = [];
  const seen = new Set<Id>();
  for (const c of changes) {
    const l = lines.find((x) => x.id === c.lineId && x.promotionId === p.id);
    if (l === undefined || l.tradeLine === undefined || l.tradeLine.lineStatus !== "active") {
      issues.push(`Line ${c.lineId} is not an active line of the activity: lines cannot be added or removed.`);
      continue;
    }
    if (seen.has(c.lineId)) issues.push(`Line ${c.lineId} is changed twice.`);
    seen.add(c.lineId);
    const lump = l.tradeLine.lineType === "lump_sum";
    if (c.plannedQty === null && c.unitRate === null && c.amount === null) issues.push(`Line ${c.lineId}: nothing is changed.`);
    if (lump && (c.plannedQty !== null || c.unitRate !== null)) issues.push(`Line ${c.lineId} is lump-sum: change its amount.`);
    if (!lump && c.amount !== null) issues.push(`Line ${c.lineId} is a quantity line: change its quantity or rate.`);
    for (const [what, v] of [["quantity", c.plannedQty], ["rate", c.unitRate], ["amount", c.amount]] as const) if (v !== null && !(v > 0)) issues.push(`Line ${c.lineId}: the ${what} must be above 0.`);
  }
  return issues;
}

export function reviseEligibility(i: ChangeCheckInput & { request: ReviseRequest }): ReviseEligibility {
  const { activity: p, data, asOf, request: r } = i;
  const ta = p.tradeActivity;
  const people = data.people;
  const reasons: string[] = [];
  const l1 = ta.levels[0]?.approverIds ?? [];
  if (i.requesterId !== p.ownerId && !l1.includes(i.requesterId)) {
    reasons.push(`Only the initiator (${nameOf(people, p.ownerId)})${l1.length > 0 ? ` or the level 1 approver of record (${namesOf(people, l1)})` : ""} may revise.`);
  }
  if (ta.cancellation.activityCancelled || ta.stageCode === "ACT.CANCELLED") reasons.push("The activity is cancelled.");
  else if (ta.stageCode !== "ACT.APPROVED") reasons.push(`A revise is raised at Approved only: the activity is at ${stageLabel(data, ta.stageCode)}.`);
  const today = dayOf(asOf);
  if (!(dayOf(p.start) > today)) reasons.push("The activity has started: a revise needs a start date in the future.");
  const live = liveChangeRequests(p, i.changeRequests, i.selfId);
  if (live.length > 0) reasons.push(`Another request is live on the activity (${live[0].id}, by ${nameOf(people, live[0].requesterId)}).`);
  if ((r.reasonToRevise ?? "").trim() === "") reasons.push("Say why the activity is revised.");

  const window = settingValue(data.policySettings, "change.windowDays");
  const newStart = r.newStart ?? p.start;
  const newEnd = r.newEnd ?? p.end;
  const datesChanged = dayOf(newStart) !== dayOf(p.start) || dayOf(newEnd) !== dayOf(p.end);
  for (const [what, next, orig] of [["start", r.newStart, p.start], ["end", r.newEnd, p.end]] as const) {
    if (next === null) continue;
    const shift = dayOf(next) - dayOf(orig);
    if (Math.abs(shift) > window) reasons.push(`The new ${what} date moves ${Math.abs(shift)} days: at most ${window} days either way.`);
    if (dayOf(next) < today) reasons.push(`The new ${what} date is in the past.`);
  }
  if (dayOf(newEnd) < dayOf(newStart)) reasons.push("The end date is before the start date.");

  let subTypeChanged = false;
  if (r.newSubTypeId !== null && r.newSubTypeId !== ta.activityTypeId) {
    const t = data.activityTypes.find((x) => x.id === r.newSubTypeId);
    if (t === undefined || t.status !== "active") reasons.push(`Activity type ${r.newSubTypeId} is not an active type.`);
    else if (t.postingClass !== ta.postingClass) reasons.push(`${t.name} posts as ${t.postingClass}, the activity as ${ta.postingClass}: changing the posting class needs a cancel and a new activity.`);
    else subTypeChanged = true;
  }
  reasons.push(...lineChangeIssues(p, i.activityLines, r.lineChanges));
  const subTypeAsked = r.newSubTypeId !== null && r.newSubTypeId !== ta.activityTypeId;
  if (!datesChanged && !subTypeAsked && r.lineChanges.length === 0) reasons.push("Nothing is changed: give new dates, a sub-type or line changes.");

  const scope: RevisionScope = !subTypeChanged && r.lineChanges.length === 0 ? "dates_only" : "amount";
  const reapprovalLevels = scope === "dates_only" ? levelsOfRecord(ta).slice(0, 1) : levelsOfRecord(ta);
  if (reapprovalLevels.length === 0) reasons.push("No approval level of record can re-approve the change.");
  const stages = revisionStages(ta, scope);
  const eligible = reasons.length === 0;
  const who = reapprovalLevels.map((l) => `level ${l} (${namesOf(people, ta.levels[l - 1].approverIds)})`).join(", ");
  const summary = eligible
    ? `Eligible: ${scope === "dates_only" ? "dates only, re-approved by the first level of record" : "re-approved by every level of record"}: ${who}${stages.includes("ACT.PRINCIPAL") ? ", then the principal" : ""}.`
    : `Refused: ${reasons.join(" ")}`;
  return { eligible, reasons, scope: eligible ? scope : null, reapprovalLevels: eligible ? reapprovalLevels : [], stages: eligible ? stages : [], summary };
}

export interface RevisionPatch {
  start: IsoDateTime;
  end: IsoDateTime;
  /** Set when the sub-type changes (same posting class). */
  activityType: { id: Id; activityClass: TradeActivityFields["activityClass"]; name: string } | null;
  /** The changed lines: quantity, rate and spend (plannedSpend = quantity × rate; a lump-sum line is 1 × amount). */
  lines: Array<{ lineId: Id; plannedQty: number; unitRate: number; plannedSpend: number }>;
  /** The new header Planned_Spend (sum of the line amounts). */
  plannedSpend: number;
  revisionRound: number;
  revisionScope: RevisionScope;
  reviseRequested: true;
  /** The first approval step of the revision (the graph's goto to level 1 lands on the first level of record). */
  next: ActivityStageCode;
}

/** What applying an eligible revise writes (M1, in the requester's session at ACT.APPROVED). */
export function revisionPatch(p: TradeActivity, lines: readonly PromotionLine[], r: ReviseRequest, ok: ReviseEligibility, types: World["activityTypes"]): RevisionPatch {
  if (!ok.eligible || ok.scope === null) throw new Error(`${p.id}: the revise is not eligible.`);
  const own = lines.filter((l) => l.promotionId === p.id);
  const changed = r.lineChanges.map((c) => {
    const l = own.find((x) => x.id === c.lineId) as PromotionLine;
    const lump = l.tradeLine?.lineType === "lump_sum";
    const plannedQty = lump ? 1 : (c.plannedQty ?? l.plannedQty);
    const unitRate = lump ? (c.amount ?? l.unitRate) : (c.unitRate ?? l.unitRate);
    return { lineId: l.id, plannedQty, unitRate, plannedSpend: round(plannedQty * unitRate, 2) };
  });
  const spendOf = (l: PromotionLine) => changed.find((c) => c.lineId === l.id)?.plannedSpend ?? l.plannedSpend;
  const t = r.newSubTypeId !== null && r.newSubTypeId !== p.tradeActivity.activityTypeId ? types.find((x) => x.id === r.newSubTypeId) : undefined;
  return {
    start: r.newStart ?? p.start, end: r.newEnd ?? p.end,
    activityType: t === undefined ? null : { id: t.id, activityClass: t.activityClass, name: t.name },
    lines: changed,
    plannedSpend: round(sum(own.filter((l) => l.tradeLine === undefined || l.tradeLine.lineStatus === "active").map(spendOf)), 2),
    revisionRound: p.tradeActivity.revisionRound + 1, revisionScope: ok.scope, reviseRequested: true, next: ok.stages[0]
  };
}
