// Trade activity writes for Phase 3 (rebase design v2 §2.4 ACT.EXEC … ACT.DONE, §3.5, §4; checklist T3.3-02 … T3.3-06,
// T3.3-13). Shared by the demo store and the Kissflow store, like writes-activity.ts: the rules run here against a
// world, and the Kissflow writer then walks the native steps (parallel arms of "Finance rework" included) to the stage
// codes these writes set, writing each field only at a step that lets it (P10).
//
// Every write: the actor must hold the step it acts on (an arm of the finance rework counts on its own), the activity
// moves to the stage the graph gives, the notices of the notification rules go to the outbox in the same write, and one
// activity entry is appended (BR14). A refusal changes nothing. Posting approval stays human (D29); every ERP number is
// simulated and says so; the Settler clears for posting, it never posts (D55).
import {
  acceptanceAtErp, activityNotices, agentMayActAt, AGENT_AT_POSTING_APPROVAL, checkFinanceDecision, claimTotals, cofundingInitialOnEntry, disputeRouteFor, enterStage, executionStatus,
  financeCommentsRequired, financeRouting, fundPosition, lineClaimFrom, matchClaimLine, nextPostingRound, openRoundLines, parkDecision, postDecision, postingSetFrom, previewRound,
  principalDisputePlan, proofGate, reapprovalFlags, reapprovalSteps, reverseDecision, settlerMayCompleteFinanceReview, stageAfterAcceptance, stageAfterDisputeStep, stageAfterErp,
  stageAssigneesAt, verifyApproval, type NoticeContext, type ProofGateLine
} from "@/domain/engines";
import { policyValue, POLICY_DEFAULTS } from "@/domain/engines/agents/policy";
import { settingValue } from "@/domain/engines/settings";
import {
  ACTIVITY_LABELS, EMPTY_ACCEPTANCE, type ActivityStageCode, type Actor, type CreditNote, type FinanceDecision, type NotificationEvent, type PostingSetFields, type Settlement, type TradeActivity,
  type World
} from "@/domain/types";
import { formatAed } from "@/lib/format";
import { addDays } from "@/lib/time";
import type { LineClaimInput, TradeActivitiesApi } from "../contracts";
import { copyOf, human, invalid, log, must, mustIso, nextNumber, refuse, roundMoney } from "./support";
import type { WriteStore } from "./store";
import { applyLines, buildLines } from "./writes-plan";

type FinanceWrites = Pick<
  TradeActivitiesApi,
  "submitProof" | "markProofOverdue" | "financeDecide" | "reworkProof" | "reworkMasterData" | "financeReturn" | "reapprove" | "parkPosting" | "approvePosting" | "completeErp" | "principalAccept" | "principalDispute" | "disputeRespond" | "closeReview"
>;

/** Where the activity may be when proof is written (the initiator's execution steps, and the proof arm). */
const PROOF_STAGES = new Set<ActivityStageCode>(["ACT.EXEC", "ACT.EXEC_LATE"]);
const R_STAGES: readonly ActivityStageCode[] = ["ACT.R1", "ACT.R2", "ACT.R3", "ACT.R4"];
const DISPUTE_STAGES = new Set<ActivityStageCode>(["ACT.P_DISPUTE", "ACT.P_DISPUTE_INIT", "ACT.P_DISPUTE_L3", "ACT.P_DISPUTE_EXTRA"]);
/** The label every ERP step carries (the ERP is simulated, design §6). */
export const SIMULATED_ERP = "Simulated ERP";

const nameOf = (w: World, id: string): string => w.people.find((x) => x.id === id)?.name ?? id;
const agentName = (agent: string): string => agent.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const actorName = (w: World, a: Actor): string => (a.kind === "human" ? nameOf(w, a.personId) : agentName(a.agent));
const stageLabel = (w: World, code: ActivityStageCode): string => w.stageMap.find((r) => r.stageCode === code)?.label ?? code;
const text = (v: string | null | undefined): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/** The arms open in the finance rework (stageCode first when only one is recorded). */
export const openArmsOf = (p: TradeActivity): ActivityStageCode[] => {
  const arms = p.tradeActivity.finance.openArms ?? [];
  return arms.length > 0 ? [...arms] : ["ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET", ...R_STAGES].includes(p.tradeActivity.stageCode) ? [p.tradeActivity.stageCode] : [];
};

export function tradeActivityFinanceWrites(s: WriteStore): FinanceWrites {
  const find = (w: World, id: string): TradeActivity => {
    const p = must(w.promotions.find((x) => x.id === id), `Activity ${id}`);
    if (p.tradeActivity === undefined) refuse(`${p.name} has no trade-activity fields (a record from before the rebase); it is read-only on the new graph.`);
    return p as TradeActivity;
  };
  const graceDays = (w: World) => settingValue(w.policySettings, "proof.graceDays");
  /** The person must hold this step of the activity (an arm of the finance rework counts on its own). */
  const mustHoldAt = (w: World, p: TradeActivity, personId: string, code: ActivityStageCode): void => {
    must(w.people.find((x) => x.id === personId), `Person ${personId}`);
    const a = stageAssigneesAt(p, code, w);
    if (!a.personIds.includes(personId))
      refuse(`${nameOf(w, personId)} does not hold the ${stageLabel(w, code)} step of ${p.name}; it is with ${a.personIds.length === 0 ? "nobody yet" : a.personIds.map((x) => nameOf(w, x)).join(", ")} (${a.label}).`);
  };
  /** A person acting on the current step, or an agent the step allows (agentMayActAt). */
  const mustAct = (w: World, p: TradeActivity, by: Actor, code: ActivityStageCode): void => {
    if (by.kind === "agent") {
      if (code === "ACT.POST_APPR") refuse(AGENT_AT_POSTING_APPROVAL);
      if (!agentMayActAt(code, by.agent)) refuse(`The ${agentName(by.agent)} cannot act at ${stageLabel(w, code)} on ${p.name}.`);
      return;
    }
    mustHoldAt(w, p, by.personId, code);
  };
  const notify = (w: World, event: NotificationEvent, p: TradeActivity, ctx: Omit<NoticeContext, "at" | "amountText">): number => {
    const entries = activityNotices(w, event, p, { ...ctx, at: s.nowIso(), amountText: formatAed(p.plannedSpend) });
    for (const e of entries) w.notificationLog.push({ ...e, id: nextNumber(w.notificationLog.map((x) => x.id), "NL-") });
    return entries.length;
  };
  const write = <T>(fn: (w: World) => T, extra: Array<"promotionLines" | "settlements" | "creditNotes"> = []) => s.write(["promotions", "notificationLog", ...extra], fn);
  const done = (p: TradeActivity) => copyOf(p);
  const atStage = (w: World, p: TradeActivity, codes: readonly ActivityStageCode[], what: string) => {
    if (!codes.includes(p.tradeActivity.stageCode) && !openArmsOf(p).some((a) => codes.includes(a))) refuse(`${p.name} is at ${stageLabel(w, p.tradeActivity.stageCode)}, not ${what}.`);
  };
  /** Moves into a stage; leaving the rework block clears the arms. */
  const move = (w: World, p: TradeActivity, code: ActivityStageCode) => {
    enterStage(p, code, s.nowIso(), graceDays(w));
    if (!["ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET", ...R_STAGES].includes(code)) p.tradeActivity.finance.openArms = [];
  };

  // ── line claims (PG Activity Line, Line Claim section) ────────────────────────────────────────────────────────
  const applyLineClaims = (w: World, p: TradeActivity, input: readonly LineClaimInput[]) => {
    const own = w.promotionLines.filter((l) => l.promotionId === p.id);
    const seen = new Set<string>();
    for (const c of input) {
      if (seen.has(c.lineId)) invalid(`${c.lineId} is claimed twice.`);
      seen.add(c.lineId);
      const line = must(own.find((l) => l.id === c.lineId), `Line ${c.lineId} of ${p.name}`);
      if (line.tradeLine === undefined) refuse(`${line.id} has no line-claim fields.`);
      if (!(Number.isFinite(c.claimAmountGross) && c.claimAmountGross >= 0)) invalid(`The claim on ${line.id} must be zero or more.`);
      if (c.proofAt !== undefined && c.proofAt !== null) mustIso(c.proofAt, `proof time on ${line.id}`);
      if (c.invoiceDate !== undefined && c.invoiceDate !== null) mustIso(c.invoiceDate, `invoice date on ${line.id}`);
      const prev = line.tradeLine.claim;
      const proofRef = c.proofRef === undefined ? prev.proofRef : text(c.proofRef);
      line.tradeLine.claim = lineClaimFrom(roundMoney(c.claimAmountGross), line.tradeLine.taxRatePct, {
        customerInvoiceNo: c.customerInvoiceNo === undefined ? prev.customerInvoiceNo : text(c.customerInvoiceNo),
        contractNo: c.contractNo === undefined ? prev.contractNo : text(c.contractNo),
        proofRef,
        proofStatus: proofRef === null ? (c.claimAmountGross > 0 ? "none" : null) : prev.proofStatus === "verified" && prev.proofRef === proofRef ? "verified" : "submitted",
        proofAt: c.proofAt === undefined ? prev.proofAt : c.proofAt,
        invoiceDate: c.invoiceDate === undefined ? prev.invoiceDate : c.invoiceDate
      });
      if (c.claimAmountGross === 0) line.tradeLine.claim = { ...line.tradeLine.claim, claimAmountGross: null, claimBase: null, claimTax: null };
    }
    const totals = claimTotals(own.map((l) => l.tradeLine?.claim ?? { claimAmountGross: null, claimBase: null, claimTax: null }));
    const f = p.tradeActivity.finance;
    f.claimTotalGross = totals.gross > 0 ? totals.gross : null;
    f.claimBase = totals.gross > 0 ? totals.base : null;
    f.claimTax = totals.gross > 0 ? totals.tax : null;
    return totals;
  };
  /** The proof gate on the activity's lines (photo coverage, sell-out, invoices, document references, the D56 cap). */
  const gateOf = (w: World, p: TradeActivity) => {
    const type = w.activityTypes.find((t) => t.id === p.tradeActivity.activityTypeId);
    const verified = new Set(executionStatus(p, w.evidence, w.storeVisits).verifiedStoreIds);
    const inWindow = (d: string) => d >= p.start.slice(0, 10) && d <= p.end.slice(0, 10);
    const lines: ProofGateLine[] = w.promotionLines
      .filter((l) => l.promotionId === p.id && l.tradeLine !== undefined)
      .map((l) => {
        const tl = l.tradeLine as NonNullable<typeof l.tradeLine>;
        const evidence = w.mechanics.find((m) => m.id === l.mechanicId)?.claimRule.evidence ?? "document";
        const sold = l.skuId === null ? 0 : w.sellOut.filter((x) => x.skuId === l.skuId && x.partnerId === p.partnerId && inWindow(x.weekStart.slice(0, 10))).reduce((a, x) => a + x.units, 0);
        const invoiced = l.skuId === null ? 0 : w.erpInvoices.filter((i) => i.partnerId === p.partnerId && inWindow(i.invoiceDate.slice(0, 10))).flatMap((i) => i.lines).filter((x) => x.skuId === l.skuId).reduce((a, x) => a + x.qty, 0);
        return {
          activityLineId: l.id, lineType: tl.lineType, mechanicEvidence: evidence, storeId: l.storeId, amountInclTax: tl.amountInclTax, claim: tl.claim,
          photoVerified: l.storeId === null ? verified.size > 0 : verified.has(l.storeId), soldQty: sold, invoicedQty: invoiced
        };
      });
    return proofGate({ typeProof: type?.proofRule ?? "document", isSellOut: p.tradeActivity.isSellOut, start: p.start, today: s.nowIso(), lines });
  };
  /** Entering finance review: the co-funding is snapshotted on the first entry only. */
  const enterFinance = (w: World, p: TradeActivity) => {
    const ta = p.tradeActivity;
    ta.cofundingInitial = cofundingInitialOnEntry(ta);
    move(w, p, "ACT.FIN");
  };

  // ── posting (D54, D67): park on entry to posting approval, post on approval, reverse before post ───────────
  const setOf = (w: World, id: string | null): (Settlement & { postingSet: PostingSetFields }) | undefined =>
    id === null ? undefined : (w.settlements.find((x) => x.id === id && x.postingSet !== undefined) as (Settlement & { postingSet: PostingSetFields }) | undefined);
  const setsOf = (w: World) => w.settlements.flatMap((x) => (x.postingSet !== undefined ? [x.postingSet] : []));
  /** Parks the next round (posting set + one posting line per document, simulated numbers, idempotency key); a repeat returns the parked set. */
  const park = (w: World, p: TradeActivity, by: Actor): { set: Settlement; repeat: boolean } => {
    const sets = setsOf(w);
    const { round, attempt } = nextPostingRound(sets, p.id);
    const current = setOf(w, p.tradeActivity.finance.postingSetId);
    if (current !== undefined && current.postingSet.parkStatus === "parked") {
      const again = parkDecision(sets, p.id, current.postingSet.round, current.postingSet.attempt);
      if (again.action === "repeat") return { set: current, repeat: true };
    }
    const decision = parkDecision(sets, p.id, round, attempt);
    if (decision.action === "refuse") refuse(decision.reason);
    if (decision.action === "repeat") return { set: must(w.settlements.find((x) => x.postingSet === decision.set || (x.postingSet?.activityId === p.id && x.postingSet.round === round && x.postingSet.attempt === attempt)), "Posting set"), repeat: true };
    const open = openRoundLines(w, p);
    if (!(open.gross > 0)) refuse(`Nothing on ${p.name} is cleared for posting: accept the claimed lines at finance review first.`);
    const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
    const preview = previewRound(p, open.lines, lines, w, fundPosition(p, w));
    if (preview.status === "blocked") refuse(`The posting split for ${p.name} is blocked: ${preview.issues.join(" ")} (a configuration alert for Admin).`);
    const now = s.nowIso();
    const year = now.slice(0, 4);
    const setId = nextNumber(w.settlements.map((x) => x.id), `STL-${year}-`);
    const creditNoteId = nextNumber(w.creditNotes.map((x) => x.id), `CN-${year}-`);
    const partner = w.retailPartners.find((r) => r.id === p.partnerId);
    const postingSet = postingSetFrom(preview, { setId, activity: p, round, attempt, parkStatus: "parked", creditNoteId, preRebase: false, parkedAt: now, postedAt: null, postedById: null, customerAccount: partner?.settlementAccount ?? null });
    const amount = roundMoney(open.lines.reduce((a, l) => a + l.gross, 0));
    const settlement: Settlement = {
      id: setId, claimId: open.claimId, allocations: open.lines.map((l) => ({ lineId: l.lineId, amount: l.gross })), amount, approvedBy: by, approvedAt: now, status: "approved", erpPosting: "queued", creditNoteId, postingSet
    };
    const creditNote: CreditNote = { id: creditNoteId, settlementId: setId, partnerId: p.partnerId, amount, issuedAt: now, language: "en+ar", format: "e_invoice_style", status: "issued" };
    w.settlements.push(settlement);
    w.creditNotes.push(creditNote);
    const f = p.tradeActivity.finance;
    Object.assign(f, {
      postingSetId: setId, principalOrigin: preview.origin, fundCheck: preview.fundCheck, recoveryMethod: preview.method, marginPct: preview.marginPct,
      fundAvailableAtCheck: preview.fundCheck === "na" ? null : (fundPosition(p, w)?.available ?? null),
      principalTaxCalculated: preview.documents.some((d) => d.kind === "principal_debit_note" && d.tax > 0)
    });
    return { set: settlement, repeat: false };
  };
  /** Moves into posting approval and parks the round in the same write. */
  const toPosting = (w: World, p: TradeActivity, by: Actor): Settlement => {
    const { set } = park(w, p, by);
    move(w, p, "ACT.POST_APPR");
    return set;
  };
  const docsText = (set: Settlement) => set.postingSet?.lines.map((l) => `${ACTIVITY_DOC[l.document]} ${formatAed(l.amountGross)}`).join(", ") ?? "";

  // ── the finance rework's arms and the join ────────────────────────────────────────────────────────────────
  /** Closes one arm (or moves it on to its next step); when no arm is left the join takes the item on (posting) or back (finance review). */
  const closeArm = (w: World, p: TradeActivity, arm: ActivityStageCode, next: ActivityStageCode | null, by: Actor): string => {
    const ta = p.tradeActivity;
    const arms = openArmsOf(p).filter((a) => a !== arm);
    if (next !== null) arms.push(next);
    const ordered = (["ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET", ...R_STAGES] as ActivityStageCode[]).filter((c) => arms.includes(c));
    if (ordered.length > 0) {
      ta.finance.openArms = ordered;
      if (ta.stageCode !== ordered[0]) enterStage(p, ordered[0], s.nowIso(), graceDays(w));
      ta.finance.openArms = ordered;
      return `; still open: ${ordered.map((c) => stageLabel(w, c)).join(" and ")}`;
    }
    const after = financeRouting(ta.finance.financeDecision).afterJoin;
    if (after === "ACT.POST_APPR") {
      const set = toPosting(w, p, by);
      return `; every arm closed: on to posting approval, round ${set.postingSet?.round} parked (${SIMULATED_ERP}: ${docsText(set)})`;
    }
    move(w, p, "ACT.FIN");
    return "; every arm closed: back to finance review";
  };

  return {
    submitProof: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        const code = ta.stageCode;
        if (!PROOF_STAGES.has(code)) refuse(`${p.name} is at ${stageLabel(w, code)}: line claims are written at Execution${code === "ACT.FIN_PROOF" || openArmsOf(p).includes("ACT.FIN_PROOF") ? " (in the proof rework, use Re-attach proof)" : ""}.`);
        if (ta.deduction.claimSource === "deduction") refuse(`${p.name} is claimed through deduction ${ta.deduction.deductionId ?? ""}: its line claims come from the deduction (decision 28).`);
        mustHoldAt(w, p, input.byPersonId, code);
        if (input.lines.length === 0) invalid("Claim at least one line.");
        const totals = applyLineClaims(w, p, input.lines);
        const now = s.nowIso();
        if (input.submit !== true) {
          log(w, now, human(input.byPersonId), "activity.claim_saved", { kind: "promotion", id }, `Saved line claims on ${p.name}: ${formatAed(totals.gross)} incl. tax`);
          return done(p);
        }
        const gate = gateOf(w, p);
        if (!gate.ok) {
          const lineIssues = gate.lines.filter((l) => l.issues.length > 0).map((l) => `${l.activityLineId}: ${l.issues.join(" ")}`);
          invalid(`The proof gate holds ${p.name}: ${[...gate.issues, ...lineIssues].join(" ")}`);
        }
        ta.deduction.claimSource = "execution";
        enterFinance(w, p);
        log(w, now, human(input.byPersonId), "activity.proof_submitted", { kind: "promotion", id }, `Submitted proof on ${p.name} for ${formatAed(totals.gross)} incl. tax (${formatAed(totals.base)} + ${formatAed(totals.tax)} tax): now at ${stageLabel(w, "ACT.FIN")}`);
        return done(p);
      }, ["promotionLines"]),

    markProofOverdue: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        if (ta.stageCode !== "ACT.EXEC") refuse(`${p.name} is not in execution (it is at ${stageLabel(w, ta.stageCode)}).`);
        // Proof_Due_Date = end date + proof.graceDays, written at Execution (it is editable there) when not set yet.
        const due = ta.proofDueAt ?? addDays(p.end, graceDays(w));
        if (Date.parse(s.nowIso()) <= Date.parse(due)) refuse(`Proof on ${p.name} is due ${due.slice(0, 10)}: it is not overdue yet.`);
        ta.proofDueAt = due;
        const by = input.by;
        if (by.kind === "agent" && by.agent !== "deadline_shepherd") refuse(`Only the Deadline Shepherd moves an activity into proof overdue, not the ${agentName(by.agent)}.`);
        // The Shepherd submits in the presenter's session (P4 F2); a person must hold the step.
        if (by.kind === "human") mustHoldAt(w, p, by.personId, "ACT.EXEC");
        ta.proofOverdue = true;
        move(w, p, "ACT.EXEC_LATE");
        notify(w, "proof_due", p, { actorName: actorName(w, by), days: 0 });
        log(w, s.nowIso(), by, "activity.proof_overdue", { kind: "promotion", id }, `Proof on ${p.name} was due ${due.slice(0, 10)}: moved to ${stageLabel(w, "ACT.EXEC_LATE")} (the claim cap still applies)`);
        return done(p);
      }),

    financeDecide: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        if (ta.stageCode !== "ACT.FIN") refuse(`${p.name} is not at finance review (it is at ${stageLabel(w, ta.stageCode)}).`);
        const decision = [...new Set(input.decision)] as FinanceDecision[];
        const known = Object.keys(ACTIVITY_LABELS.financeDecision);
        const off = input.decision.filter((d) => !known.includes(d));
        if (off.length > 0) invalid(`${off.join(", ")} is not a finance review outcome.`);
        const comments = text(input.comments);
        const check = checkFinanceDecision(input.decision, comments, ta);
        if (!check.ok) invalid(check.issues.join(" "));
        const by = input.by;
        if (by.kind === "agent") {
          mustAct(w, p, by, "ACT.FIN");
          const settler = w.agentPolicies.find((x) => x.agent === "straight_through_settler");
          const lines = w.claimLines.filter((l) => w.claims.some((c) => c.id === l.claimId && c.deduction?.linkedActivityIds.includes(p.id)));
          const verdict = settlerMayCompleteFinanceReview({
            stageCode: ta.stageCode, settings: w.policySettings,
            minConfidence: settler === undefined ? POLICY_DEFAULTS.straight_through_settler.minConfidence : policyValue(settler, "minConfidence", POLICY_DEFAULTS.straight_through_settler.minConfidence),
            valueLimit: settler === undefined ? POLICY_DEFAULTS.straight_through_settler.valueLimit : policyValue(settler, "valueLimit", POLICY_DEFAULTS.straight_through_settler.valueLimit),
            lines: lines.map((l) => ({ lineId: l.id, claimed: l.claimedAmount, accepted: l.acceptedAmount, held: Math.max(0, roundMoney(l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount)), disputed: l.disputedAmount, duplicate: l.match?.matchStatus === "duplicate", claimChange: false, anomaly: false })),
            confidences: lines.map((l) => matchClaimLine(w, l.id).confidence)
          });
          if (!verdict.mayComplete) refuse(`The Straight-Through Settler cannot complete finance review of ${p.name}: ${verdict.reasons.join(" ")}`);
          if (!(decision.length === 1 && decision[0] === "send_to_posting")) refuse("The Straight-Through Settler decides Send to posting only; anything else stays with the Claims Analyst.");
        } else mustHoldAt(w, p, by.personId, "ACT.FIN");
        const f = ta.finance;
        f.financeDecision = decision;
        f.financeComments = comments;
        f.commentsForPrincipal = text(input.commentsForPrincipal) ?? f.commentsForPrincipal;
        f.reapprovalR3Required = false;
        f.reapprovalR4Required = false;
        ta.cofundingInitial = cofundingInitialOnEntry(ta);
        const routing = financeRouting(decision);
        const outcomes = decision.map((d) => ACTIVITY_LABELS.financeDecision[d]).join(" + ");
        let summary: string;
        if (routing.arms.length === 0) {
          const set = toPosting(w, p, by);
          summary = `Finance review of ${p.name}: ${outcomes}; round ${set.postingSet?.round} parked for posting approval (${SIMULATED_ERP}: ${docsText(set)})`;
        } else {
          f.openArms = routing.arms;
          enterStage(p, routing.arms[0] as ActivityStageCode, s.nowIso(), graceDays(w));
          f.openArms = routing.arms;
          notify(w, "finance_returned", p, { actorName: actorName(w, by), reason: comments });
          summary = `Finance review of ${p.name}: ${outcomes}; open in parallel: ${routing.arms.map((a) => stageLabel(w, a)).join(" and ")}${routing.afterJoin === "ACT.POST_APPR" ? " (then on to posting approval)" : " (then back to finance review)"}`;
        }
        if (f.commentsForPrincipal !== null && text(input.commentsForPrincipal) !== null) notify(w, "principal_comment", p, { actorName: actorName(w, by), reason: f.commentsForPrincipal });
        log(w, s.nowIso(), by, "activity.finance_decided", { kind: "promotion", id }, summary, financeCommentsRequired(decision) ? comments : null);
        return done(p);
      }, ["settlements", "creditNotes"]),

    reworkProof: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        atStage(w, p, ["ACT.FIN_PROOF"], stageLabel(w, "ACT.FIN_PROOF"));
        mustHoldAt(w, p, input.byPersonId, "ACT.FIN_PROOF");
        const totals = input.lines !== undefined && input.lines.length > 0 ? applyLineClaims(w, p, input.lines) : null;
        const tail = closeArm(w, p, "ACT.FIN_PROOF", null, human(input.byPersonId));
        log(w, s.nowIso(), human(input.byPersonId), "activity.proof_reworked", { kind: "promotion", id }, `Proof re-attached on ${p.name}${totals === null ? "" : ` (${formatAed(totals.gross)} incl. tax)`}${tail}`, text(input.note));
        return done(p);
      }, ["promotionLines", "settlements", "creditNotes"]),

    reworkMasterData: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        atStage(w, p, ["ACT.FIN_MD"], stageLabel(w, "ACT.FIN_MD"));
        mustHoldAt(w, p, input.byPersonId, "ACT.FIN_MD");
        const patch = input.patch ?? {};
        const { lines, activity, ...fields } = patch;
        if (fields.start !== undefined) mustIso(fields.start, "start date");
        if (fields.end !== undefined) mustIso(fields.end, "end date");
        Object.assign(p, fields);
        if (p.end < p.start) invalid("The window ends before it starts.");
        if (activity?.cofundingPct !== undefined) {
          if (activity.cofundingPct !== null && !(activity.cofundingPct >= 0 && activity.cofundingPct <= 100)) invalid("Co-funding is a share between 0 and 100.");
          p.tradeActivity.cofundingPct = activity.cofundingPct;
        }
        if (activity?.legalEntityId !== undefined) p.tradeActivity.legalEntityId = must(w.legalEntities.find((x) => x.id === activity.legalEntityId), `Legal entity ${activity.legalEntityId}`).id;
        if (activity?.activityTypeId !== undefined) {
          const t = must(w.activityTypes.find((x) => x.id === activity.activityTypeId), `Activity type ${activity.activityTypeId}`);
          Object.assign(p.tradeActivity, { activityTypeId: t.id, activityClass: t.activityClass, activityTypeName: t.name, postingClass: t.postingClass });
        }
        if (lines !== undefined) applyLines(w, p, buildLines(id, lines), lines);
        const tail = closeArm(w, p, "ACT.FIN_MD", null, human(input.byPersonId));
        log(w, s.nowIso(), human(input.byPersonId), "activity.master_data_fixed", { kind: "promotion", id }, `Master data corrected on ${p.name}${tail}`, text(input.note));
        return done(p);
      }, ["promotionLines", "settlements", "creditNotes"]),

    financeReturn: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        atStage(w, p, ["ACT.FIN_RET"], stageLabel(w, "ACT.FIN_RET"));
        mustHoldAt(w, p, input.byPersonId, "ACT.FIN_RET");
        if (input.cofundingPct !== undefined) {
          if (input.cofundingPct !== null && !(input.cofundingPct >= 0 && input.cofundingPct <= 100)) invalid("Co-funding is a share between 0 and 100.");
          ta.cofundingPct = input.cofundingPct;
        }
        if (input.lines !== undefined && input.lines.length > 0) applyLineClaims(w, p, input.lines);
        const flags = reapprovalFlags(ta.cofundingPct, ta.principalWorkspace);
        ta.finance.reapprovalR3Required = flags.r3;
        ta.finance.reapprovalR4Required = flags.r4;
        // The acceptance flag follows the co-funding (Principal_Acceptance_Required is editable here).
        ta.acceptance = { ...(ta.acceptance ?? EMPTY_ACCEPTANCE), required: (ta.cofundingPct ?? 0) > 0 && ta.principalWorkspace };
        const first = reapprovalSteps(ta.levels, flags).find((r) => r.runs);
        // Each level of record re-approves from scratch: the R stamps of an earlier pass do not count.
        const tail = closeArm(w, p, "ACT.FIN_RET", first?.stage ?? null, human(input.byPersonId));
        log(w, s.nowIso(), human(input.byPersonId), "activity.finance_returned", { kind: "promotion", id }, `Claim or co-funding changed on ${p.name} (co-funding ${ta.cofundingPct ?? "not set"}%; re-approval ${first === undefined ? "not needed" : `from ${stageLabel(w, first.stage)}`})${tail}`, text(input.note));
        return done(p);
      }, ["promotionLines", "settlements", "creditNotes"]),

    reapprove: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        const arm = openArmsOf(p).find((a) => R_STAGES.includes(a));
        if (arm === undefined) refuse(`${p.name} is not awaiting a re-approval (it is at ${stageLabel(w, ta.stageCode)}).`);
        const level = Number(arm.slice(-1)) as 1 | 2 | 3 | 4;
        mustHoldAt(w, p, input.byPersonId, arm);
        // Re-verified like an approval (D49): the routing of record, the approver of record, segregation of duties.
        // The finance change itself is what is being re-approved: the routing of record is verified as it was routed (the
        // co-funding snapshotted on entry to finance review), so the change does not read as drift.
        const check = verifyApproval({ ...p, tradeActivity: { ...ta, cofundingPct: ta.cofundingInitial ?? ta.cofundingPct, stageCode: `ACT.L${level}` as ActivityStageCode } }, w, input.byPersonId);
        if (!check.allowed) refuse(`${nameOf(w, input.byPersonId)} cannot re-approve level ${level} of ${p.name}: ${check.reasons.join(" ")}`);
        const steps = reapprovalSteps(ta.levels, { r3: ta.finance.reapprovalR3Required, r4: ta.finance.reapprovalR4Required });
        const next = steps.find((r) => r.runs && r.level > level)?.stage ?? null;
        const tail = closeArm(w, p, arm, next, human(input.byPersonId));
        log(w, s.nowIso(), human(input.byPersonId), `activity.r${level}_approved`, { kind: "promotion", id }, `Re-approved level ${level} of ${p.name} (re-approval after a finance change)${tail}`, [text(input.note), ...check.notes].filter((x) => x !== null).join(" ") || null);
        return done(p);
      }, ["settlements", "creditNotes"]),

    parkPosting: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        if (p.tradeActivity.stageCode !== "ACT.POST_APPR") refuse(`${p.name} is not at posting approval (it is at ${stageLabel(w, p.tradeActivity.stageCode)}): a round is parked on entry there.`);
        mustAct(w, p, input.by, "ACT.POST_APPR");
        const { set, repeat } = park(w, p, input.by);
        const ps = set.postingSet as PostingSetFields;
        log(w, s.nowIso(), input.by, repeat ? "posting.park_repeated" : "posting.parked", { kind: "promotion", id },
          repeat ? `Round ${ps.round} of ${p.name} is already parked under ${ps.idempotencyKey}: the same numbers (${ps.erpDocNumbers ?? ""}), nothing parked again (${SIMULATED_ERP})` : `Parked round ${ps.round} attempt ${ps.attempt} of ${p.name} (${SIMULATED_ERP}: ${docsText(set)})`);
        return done(p);
      }, ["settlements", "creditNotes"]),

    approvePosting: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        const by = input.by;
        if (by.kind === "agent") refuse(AGENT_AT_POSTING_APPROVAL);
        const set = setOf(w, ta.finance.postingSetId);
        // A repeat at ERP for the set this approval posted: the same ERP numbers, nothing posted again.
        if (ta.stageCode === "ACT.ERP" && set !== undefined && postDecision(set.postingSet).action === "repeat") {
          must(w.people.find((x) => x.id === by.personId), `Person ${by.personId}`);
          log(w, s.nowIso(), by, "posting.post_repeated", { kind: "promotion", id }, `Round ${set.postingSet.round} of ${p.name} is already posted under ${set.postingSet.idempotencyKey.replace(/:park$/, ":post")}: the same ERP numbers (${set.postingSet.erpDocNumbers ?? ""}), nothing posted again (${SIMULATED_ERP})`);
          return done(p);
        }
        if (ta.stageCode !== "ACT.POST_APPR") refuse(`${p.name} is not at posting approval (it is at ${stageLabel(w, ta.stageCode)}).`);
        mustHoldAt(w, p, by.personId, "ACT.POST_APPR");
        if (set === undefined) refuse(`${p.name} has no parked posting set: park the round first.`);
        const d = postDecision(set.postingSet);
        if (d.action === "refuse") refuse(d.reason);
        const now = s.nowIso();
        const ps = set.postingSet;
        Object.assign(ps, { parkStatus: "posted", postedAt: now, postedById: by.personId, idempotencyKey: d.key, lines: ps.lines.map((l) => ({ ...l, status: "posted" as const })) });
        set.status = "posted";
        set.erpPosting = "posted";
        ta.finance.erpStatus = `Posted (${SIMULATED_ERP}): ${ps.erpDocNumbers ?? ""}`;
        move(w, p, "ACT.ERP");
        notify(w, "posted", p, { actorName: nameOf(w, by.personId) });
        let tail = "";
        if (settingValue(w.policySettings, "erp.postingDelay") === "immediate") {
          ta.acceptance = acceptanceAtErp(p, w, now);
          const next = stageAfterErp(ta);
          move(w, p, next);
          tail = `; the ERP references came back at once: now at ${stageLabel(w, next)}`;
        }
        log(w, now, by, "posting.approved", { kind: "promotion", id }, `Posting approved for ${p.name}: round ${ps.round} posted to the ${SIMULATED_ERP} (${docsText(set)})${tail}`, text(input.note));
        return done(p);
      }, ["settlements"]),

    completeErp: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        if (ta.stageCode !== "ACT.ERP") refuse(`${p.name} is not at ERP posting (it is at ${stageLabel(w, ta.stageCode)}).`);
        mustAct(w, p, input.by, "ACT.ERP");
        const set = setOf(w, ta.finance.postingSetId);
        if (set === undefined || set.postingSet.parkStatus !== "posted") refuse(`No ERP reference has come back for ${p.name} yet (${SIMULATED_ERP}).`);
        const now = s.nowIso();
        ta.finance.erpStatus = `References returned (${SIMULATED_ERP}): ${set.postingSet.erpDocNumbers ?? ""}`;
        ta.acceptance = acceptanceAtErp(p, w, now);
        const next = stageAfterErp(ta);
        move(w, p, next);
        const who = ta.acceptance.disputeApproverIds.length === 0 ? "nobody at level 3 (a dispute would go to Finance)" : ta.acceptance.disputeApproverIds.map((x) => nameOf(w, x)).join(", ");
        log(w, now, input.by, "activity.erp_completed", { kind: "promotion", id }, `ERP references returned for ${p.name} (${SIMULATED_ERP}): now at ${stageLabel(w, next)}${next === "ACT.P_ACCEPT" ? `; a dispute would be reviewed by ${who}` : ""}`);
        return done(p);
      }),

    principalAccept: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        if (ta.stageCode !== "ACT.P_ACCEPT") refuse(`${p.name} is not awaiting the principal's acceptance (it is at ${stageLabel(w, ta.stageCode)}).`);
        mustHoldAt(w, p, input.byPersonId, "ACT.P_ACCEPT");
        const now = s.nowIso();
        ta.acceptance = { ...(ta.acceptance ?? EMPTY_ACCEPTANCE), outcome: "accepted", disputeReason: null, decidedById: input.byPersonId, decidedAt: now };
        const next = stageAfterAcceptance(ta);
        move(w, p, next);
        const comment = text(input.comment);
        if (comment !== null) notify(w, "principal_comment", p, { actorName: nameOf(w, input.byPersonId), reason: comment });
        log(w, now, human(input.byPersonId), "activity.principal_accepted", { kind: "promotion", id }, `The principal accepted the proof of ${p.name}: now at ${stageLabel(w, next)}`, comment);
        return done(p);
      }),

    principalDispute: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        if (ta.stageCode !== "ACT.P_ACCEPT") refuse(`${p.name} is not awaiting the principal's acceptance (it is at ${stageLabel(w, ta.stageCode)}).`);
        const note = text(input.note);
        if (note === null) invalid("Say what is disputed: the reviewer reads it.");
        if (typeof input.reason !== "string" || (input.reason as string) === "") invalid("A dispute needs a reason.");
        mustHoldAt(w, p, input.byPersonId, "ACT.P_ACCEPT");
        const route = disputeRouteFor(w.disputeRoutes, input.reason);
        if (route === undefined) refuse("No dispute route is configured: Admin must add PG Dispute Route rows first.");
        const acc = ta.acceptance ?? EMPTY_ACCEPTANCE;
        const plan = principalDisputePlan(route, acc);
        const now = s.nowIso();
        ta.acceptance = { ...acc, outcome: "disputed", disputeReason: input.reason, disputeRouteTo: plan.routeTo, requiresExtraApproval: plan.requiresExtraApproval, disputeSlaDays: plan.slaDays, disputeResponse: null, decidedById: input.byPersonId, decidedAt: now };
        const first = plan.stages[0] as ActivityStageCode;
        move(w, p, first);
        const owners = stageAssigneesAt(p, first, w).personIds;
        notify(w, "principal_dispute", p, { actorName: nameOf(w, input.byPersonId), reason: note, routeOwnerIds: owners });
        log(w, now, human(input.byPersonId), "activity.principal_disputed", { kind: "promotion", id },
          `The principal disputed the proof of ${p.name} (${route.label}): routed to ${stageLabel(w, first)}${plan.requiresExtraApproval ? ", then the extra approval" : ""}${plan.redirected === null ? "" : `. ${plan.redirected}`}`, note);
        return done(p);
      }),

    disputeRespond: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        const code = ta.stageCode;
        if (!DISPUTE_STAGES.has(code)) refuse(`${p.name} has no principal dispute under review (it is at ${stageLabel(w, code)}).`);
        const response = text(input.response);
        if (response === null) invalid("Write the response: the principal decides again on it.");
        mustHoldAt(w, p, input.byPersonId, code);
        const acc = ta.acceptance ?? EMPTY_ACCEPTANCE;
        const stages: ActivityStageCode[] = acc.requiresExtraApproval && code !== "ACT.P_DISPUTE_EXTRA" ? [code, "ACT.P_DISPUTE_EXTRA"] : [code];
        if (code === "ACT.P_DISPUTE_EXTRA" && !acc.disputeExtraApproverIds.includes(input.byPersonId)) refuse(`${nameOf(w, input.byPersonId)} is not the extra approver of record for ${p.name}.`);
        const next = stageAfterDisputeStep(code, { stages });
        ta.acceptance = { ...acc, disputeResponse: response };
        move(w, p, next);
        log(w, s.nowIso(), human(input.byPersonId), "activity.dispute_settled", { kind: "promotion", id }, `Dispute settled at ${stageLabel(w, code)} on ${p.name}: now at ${stageLabel(w, next)}`, response);
        return done(p);
      }),

    closeReview: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        if (ta.stageCode !== "ACT.REVIEW") refuse(`${p.name} is not at review (it is at ${stageLabel(w, ta.stageCode)}).`);
        mustHoldAt(w, p, input.byPersonId, "ACT.REVIEW");
        const now = s.nowIso();
        ta.reviewClosedAt = now;
        ta.reviewClosedById = input.byPersonId;
        move(w, p, "ACT.DONE");
        const next = w.nextCycleRecommendations.find((n) => n.sourcePromotionId === p.id && n.createdPromotionId !== null)?.createdPromotionId ?? null;
        log(w, now, human(input.byPersonId), "activity.review_closed", { kind: "promotion", id }, `Closed the review of ${p.name}${next === null ? "" : `; next cycle drafted as ${next}`}: completed`, text(input.note));
        return done(p);
      })
  };
}

const ACTIVITY_DOC: Record<NonNullable<Settlement["postingSet"]>["lines"][number]["document"], string> = {
  customer_credit_note: "credit note", principal_debit_note: "debit note", principal_fund_draw: "fund draw", distributor_share: "distributor share", margin_adjustment: "margin adjustment"
};

/**
 * A send-back from posting approval goes to finance review and reverses the parked set first (D67: documents kept,
 * nothing posts; the credit note is void). Used by tradeActivities.sendBack. Mutates the world; returns a summary tail.
 */
export function reverseParkedSet(w: World, p: TradeActivity, reason: string, at: string): string {
  const set = w.settlements.find((x) => x.id === p.tradeActivity.finance.postingSetId && x.postingSet !== undefined);
  if (set === undefined || set.postingSet === undefined) return "";
  const r = reverseDecision(set.postingSet);
  if (!r.ok) refuse(r.reason);
  Object.assign(set.postingSet, { parkStatus: "reversed", reversed: true, reversalReason: reason, reversedAt: at, lines: set.postingSet.lines.map((l) => ({ ...l, status: "reversed" as const })) });
  set.status = "reversed";
  const cn = w.creditNotes.find((c) => c.id === set.creditNoteId);
  if (cn !== undefined) cn.status = "void";
  return `; round ${set.postingSet.round} attempt ${set.postingSet.attempt} reversed before posting (${SIMULATED_ERP}: documents kept, credit note ${set.creditNoteId} void)`;
}
