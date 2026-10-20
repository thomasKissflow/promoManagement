// Change requests on a trade activity (rebase Phase 4; design §2.6, §2.4 cancellation, §2.5 M1/M2; D119–D121,
// D125–D126). Shared by the demo store and the Kissflow store: the rules run here against a world, and the Kissflow
// writer then creates the PG Change Request (Request → Completed: the guard step is skipped, Apply_Mode is M1 or M2)
// and walks the activity on its own graph: a revise from Approved through the GotoTask back to the first level of
// record; a cancel into the cancellation branch, and at Cancelled it is rejected in the same session with the reason.
//
// The engines decide (engines/changeRequest.ts): eligibility, who may cancel, the Cancel_Approver chain, the revise
// window and scope. A request is applied in the requester's write when the requester holds the activity's current step
// (M1); otherwise it waits on the request for the step holder (M2), whose applyChange applies it. One activity entry per
// write (BR14), on the activity.
import {
  activityNotices, applyModeFor, approveCancelStep, cancelApplyPatch, cancelEligibilityOnGraph, cancelStepRefusal, changeRequestStatus, reverseCancel, reviseEligibility, revisionPatch,
  stageAssignees, type ChangeCheckInput, type NoticeContext
} from "@/domain/engines";
import { settingValue } from "@/domain/engines/settings";
import { CHANGE_LABELS, type ActivityStageCode, type ChangeRequest, type NotificationEvent, type TradeActivity, type World } from "@/domain/types";
import { formatAed, formatDate } from "@/lib/format";
import type { ChangeResult, TradeActivitiesApi } from "../contracts";
import { enterStage } from "../legacyStage";
import { copyOf, human, invalid, log, must, mustIso, nextNumber, refuse, roundMoney } from "./support";
import type { WriteStore } from "./store";
import { checkEnvelope } from "./writes-plan";

type ChangeWrites = Pick<TradeActivitiesApi, "raiseChange" | "submitChange" | "applyChange" | "cancelDecide">;

const COLLECTIONS = ["changeRequests", "promotions", "promotionLines", "notificationLog"] as const;
const nameOf = (w: World, id: string): string => w.people.find((x) => x.id === id)?.name ?? id;
const stageLabel = (w: World, code: ActivityStageCode): string => w.stageMap.find((r) => r.stageCode === code)?.label ?? code;
const text = (v: string | null | undefined): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

export function changeWrites(s: WriteStore): ChangeWrites {
  const findActivity = (w: World, id: string): TradeActivity => {
    const p = must(w.promotions.find((x) => x.id === id), `Activity ${id}`);
    if (p.tradeActivity === undefined) refuse(`${p.name} is a record from before the rebase: changes are raised on trade activities.`);
    return p as TradeActivity;
  };
  const findRequest = (w: World, id: string): ChangeRequest => must(w.changeRequests.find((r) => r.id === id), `Change request ${id}`);
  const input = (w: World, p: TradeActivity, requesterId: string, selfId: string): ChangeCheckInput => ({
    activity: p, activityLines: w.promotionLines.filter((l) => l.promotionId === p.id), requesterId, asOf: s.nowIso(), data: w, claims: w.claims, changeRequests: w.changeRequests, selfId
  });
  /** The engine's verdict for the request as it stands now (a cancel also checks the graph's step rule, D126). */
  const verdict = (w: World, cr: ChangeRequest, p: TradeActivity) =>
    cr.changeType === "cancel" ? cancelEligibilityOnGraph(input(w, p, cr.requesterId, cr.id)) : reviseEligibility({ ...input(w, p, cr.requesterId, cr.id), request: cr });
  const notify = (w: World, event: NotificationEvent, p: TradeActivity, ctx: Omit<NoticeContext, "at" | "amountText">): void => {
    for (const e of activityNotices(w, event, p, { ...ctx, at: s.nowIso(), amountText: formatAed(p.plannedSpend) })) w.notificationLog.push({ ...e, id: nextNumber(w.notificationLog.map((x) => x.id), "NL-") });
  };
  const graceDays = (w: World) => settingValue(w.policySettings, "proof.graceDays");
  const holders = (w: World, p: TradeActivity) => stageAssignees(p, w).personIds;

  /** Applies a cancel: the Cancellation section, then into the branch (no agreement → Cancelled at once, rejected with the reason). */
  const applyCancel = (w: World, cr: ChangeRequest, p: TradeActivity, applierId: string): string => {
    const ok = cancelEligibilityOnGraph(input(w, p, cr.requesterId, cr.id));
    if (!ok.eligible || ok.plan === null) refuse(`${cr.id} can no longer be applied. ${ok.summary}`);
    const was = p.tradeActivity.stageCode;
    const { cancellation, next } = cancelApplyPatch(p, cr, ok.plan, applierId);
    p.tradeActivity.cancellation = cancellation;
    enterStage(p, next, s.nowIso(), graceDays(w));
    const actorName = nameOf(w, applierId);
    if (next === "ACT.CANCELLED") {
      notify(w, ok.plan.phase === "during" ? "cancelled_during_campaign" : "cancellation_approved", p, { actorName, reason: cr.reason });
      log(w, s.nowIso(), human(applierId), "activity.cancelled", { kind: "promotion", id: p.id }, `Cancelled ${p.name} from ${stageLabel(w, was)} (${cr.id}, no agreement issued)`, cr.reason);
      return `${p.name} is cancelled: no agreement was issued.`;
    }
    notify(w, "cancel_requested", p, { actorName, reason: cr.reason });
    if (ok.plan.notifyCustomer) notify(w, "cancelled_during_campaign", p, { actorName, reason: cr.reason });
    log(w, s.nowIso(), human(applierId), "activity.cancel_applied", { kind: "promotion", id: p.id }, `Applied ${cr.id}: ${p.name} moved from ${stageLabel(w, was)} to ${stageLabel(w, next)}`, cr.reason);
    return next === "ACT.CXL_FIN"
      ? `${p.name} moved to ${stageLabel(w, next)}: the finance controller decides first, then ${ok.plan.approver?.note ?? "level 3"}.`
      : `${p.name} moved to ${stageLabel(w, next)}: ${ok.plan.approver?.note ?? "the cancellation approver"} decides.`;
  };

  /** Applies a revise at Approved: the change, Revise_Requested and the round; back to the first approval step of the revision. */
  const applyRevise = (w: World, cr: ChangeRequest, p: TradeActivity, byPersonId: string): string => {
    const ta = p.tradeActivity;
    if (ta.stageCode !== "ACT.APPROVED") refuse(`${cr.id} is applied at Approved; ${p.name} is at ${stageLabel(w, ta.stageCode)}.`);
    const ok = reviseEligibility({ ...input(w, p, cr.requesterId, cr.id), request: cr });
    if (!ok.eligible) refuse(`${cr.id} can no longer be applied. ${ok.summary}`);
    const lines = w.promotionLines.filter((l) => l.promotionId === p.id);
    const patch = revisionPatch(p, lines, cr, ok, w.activityTypes);
    checkEnvelope(w, p.envelopeId, p.brandId, patch.start, patch.end);
    p.start = patch.start;
    p.end = patch.end;
    if (patch.activityType !== null) Object.assign(ta, { activityTypeId: patch.activityType.id, activityClass: patch.activityType.activityClass, activityTypeName: patch.activityType.name });
    for (const c of patch.lines) {
      const l = must(lines.find((x) => x.id === c.lineId), `Line ${c.lineId}`);
      Object.assign(l, { plannedQty: c.plannedQty, unitRate: c.unitRate, plannedSpend: c.plannedSpend });
      if (l.tradeLine !== undefined) {
        const tax = roundMoney((c.plannedSpend * l.tradeLine.taxRatePct) / 100);
        Object.assign(l.tradeLine, { taxAmount: tax, amountInclTax: roundMoney(c.plannedSpend + tax) });
      }
    }
    if (patch.lines.length > 0) {
      p.plannedSpend = patch.plannedSpend;
      const tax = roundMoney(lines.reduce((x, l) => x + (l.tradeLine?.taxAmount ?? 0), 0));
      Object.assign(ta, { plannedTax: tax, plannedSpendInclTax: roundMoney(patch.plannedSpend + tax) });
    }
    Object.assign(ta, { revisionRound: patch.revisionRound, revisionScope: patch.revisionScope, reviseRequested: true });
    for (const lv of ok.reapprovalLevels) Object.assign(ta.levels[lv - 1], { approvedById: null, approvedAt: null, slaBreached: false });
    enterStage(p, patch.next, s.nowIso(), graceDays(w));
    notify(w, "level_pending", p, { actorName: nameOf(w, byPersonId), level: ok.reapprovalLevels[0] ?? 1, previousLevel: null });
    const what = cr.newStart !== null || cr.newEnd !== null ? `${formatDate(patch.start)} – ${formatDate(patch.end)}` : "its lines";
    log(w, s.nowIso(), human(byPersonId), "activity.revised", { kind: "promotion", id: p.id }, `Applied ${cr.id} (round ${patch.revisionRound}, ${patch.revisionScope === "dates_only" ? "dates only" : "amount"}): ${p.name} now runs ${what}; back to ${stageLabel(w, patch.next)}`, cr.reasonToRevise);
    return `${p.name} is back in approval at ${stageLabel(w, patch.next)}: ${ok.summary.replace(/^Eligible: /, "")}`;
  };

  const applyIn = (w: World, cr: ChangeRequest, p: TradeActivity, byPersonId: string): string => (cr.changeType === "cancel" ? applyCancel(w, cr, p, byPersonId) : applyRevise(w, cr, p, byPersonId));

  /** CHG.REQ → CHG.DONE: M1 applies now; M2 waits for the step holder. */
  const submitIn = (w: World, cr: ChangeRequest, p: TradeActivity): ChangeResult => {
    const now = s.nowIso();
    cr.stageCode = "CHG.DONE";
    cr.submittedAt = now;
    cr.applyMode = applyModeFor(p, cr.requesterId, w);
    if (cr.applyMode === "m1") {
      const note = applyIn(w, cr, p, cr.requesterId);
      return { request: copyOf(cr), activity: copyOf(p), mode: "M1", note: `Applied now: you hold the activity's step. ${note}` };
    }
    const who = holders(w, p).map((x) => nameOf(w, x)).join(" or ") || "nobody yet";
    if (cr.changeType === "cancel") notify(w, "cancel_requested", p, { actorName: nameOf(w, cr.requesterId), reason: cr.reason });
    const note = `M2: recorded for ${who}, who holds ${p.name}'s ${stageLabel(w, p.tradeActivity.stageCode)} step; their next action applies it.`;
    log(w, now, human(cr.requesterId), "change.submitted", { kind: "promotion", id: p.id }, `${CHANGE_LABELS.changeType[cr.changeType]} ${cr.id} submitted by ${nameOf(w, cr.requesterId)}: waits for ${who} (M2)`, cr.reason ?? cr.reasonToRevise);
    return { request: copyOf(cr), activity: copyOf(p), mode: "M2", note };
  };

  return {
    raiseChange: async (i) =>
      s.write([...COLLECTIONS], (w) => {
        const p = findActivity(w, i.activityId);
        must(w.people.find((x) => x.id === i.byPersonId), `Person ${i.byPersonId}`);
        if (i.changeType !== "revise" && i.changeType !== "cancel") invalid("A change request is a Revise or a Cancel.");
        for (const [what, v] of [["new start", i.newStart], ["new end", i.newEnd]] as const) if (text(v) !== null) mustIso(v as string, what);
        const now = s.nowIso();
        const cancel = i.changeType === "cancel";
        if (cancel && text(i.reason) === null) invalid("Say why the activity is cancelled: the reason goes to the approvers and closes the activity.");
        const cr: ChangeRequest = {
          id: nextNumber(w.changeRequests.map((r) => r.id), `CHG-${now.slice(0, 4)}-`), stageCode: "CHG.REQ", changeType: i.changeType, targetActivityId: p.id, requesterId: i.byPersonId, createdAt: now,
          submittedAt: null, reason: cancel ? text(i.reason) : null, reasonToRevise: cancel ? null : text(i.reasonToRevise), newStart: cancel ? null : text(i.newStart), newEnd: cancel ? null : text(i.newEnd),
          newSubTypeId: cancel ? null : text(i.newSubTypeId), lineChanges: cancel ? [] : (i.lineChanges ?? []), eligibilityResult: "", applyMode: null, cancelPhase: null, revisionScope: null
        };
        const ok = verdict(w, cr, p);
        if (!ok.eligible) refuse(ok.summary);
        cr.eligibilityResult = ok.summary;
        if ("phase" in ok) cr.cancelPhase = ok.phase;
        if ("scope" in ok) cr.revisionScope = ok.scope;
        w.changeRequests.push(cr);
        if (i.draft === true) {
          log(w, now, human(i.byPersonId), "change.drafted", { kind: "promotion", id: p.id }, `${CHANGE_LABELS.changeType[cr.changeType]} ${cr.id} drafted by ${nameOf(w, i.byPersonId)}`, cr.reason ?? cr.reasonToRevise);
          return { request: copyOf(cr), activity: copyOf(p), mode: "draft" as const, note: "Saved as a draft: nothing is applied until it is submitted." };
        }
        return submitIn(w, cr, p);
      }),

    submitChange: async (id, i) =>
      s.write([...COLLECTIONS], (w) => {
        const cr = findRequest(w, id);
        if (cr.stageCode !== "CHG.REQ") refuse(`${id} is already submitted.`);
        if (cr.requesterId !== i.byPersonId) refuse(`${id} is ${nameOf(w, cr.requesterId)}'s request: only they submit it.`);
        const p = findActivity(w, cr.targetActivityId);
        const ok = verdict(w, cr, p);
        if (!ok.eligible) refuse(ok.summary);
        cr.eligibilityResult = ok.summary;
        if ("scope" in ok) cr.revisionScope = ok.scope;
        if ("phase" in ok) cr.cancelPhase = ok.phase;
        return submitIn(w, cr, p);
      }),

    applyChange: async (id, i) =>
      s.write([...COLLECTIONS], (w) => {
        const cr = findRequest(w, id);
        const p = findActivity(w, cr.targetActivityId);
        const status = changeRequestStatus(cr, p, w.changeRequests);
        if (status !== "awaiting_apply") refuse(`${id} is ${CHANGE_LABELS.status[status].toLowerCase()}: only a request waiting for the step holder is applied.`);
        must(w.people.find((x) => x.id === i.byPersonId), `Person ${i.byPersonId}`);
        const h = holders(w, p);
        if (!h.includes(i.byPersonId)) refuse(`${nameOf(w, i.byPersonId)} does not hold ${p.name}'s ${stageLabel(w, p.tradeActivity.stageCode)} step; ${h.map((x) => nameOf(w, x)).join(" or ") || "nobody"} does, and applies ${id}.`);
        const note = applyIn(w, cr, p, i.byPersonId);
        return { request: copyOf(cr), activity: copyOf(p), mode: "applied" as const, note: `Applied ${id} that ${nameOf(w, cr.requesterId)} raised (M2). ${note}` };
      }),

    cancelDecide: async (id, i) =>
      s.write(["promotions", "notificationLog"], (w) => {
        const p = findActivity(w, id);
        const ta = p.tradeActivity;
        const code = ta.stageCode;
        if (code !== "ACT.CXL_FIN" && code !== "ACT.CXL_L3") refuse(`${p.name} is not in the cancellation approvals (it is at ${stageLabel(w, code)}).`);
        if (i.decision !== "approve" && i.decision !== "reverse") invalid("A cancellation is approved or reversed.");
        must(w.people.find((x) => x.id === i.byPersonId), `Person ${i.byPersonId}`);
        const why = cancelStepRefusal(p, i.byPersonId, w);
        if (why !== null) refuse(why);
        const note = text(i.note);
        const now = s.nowIso();
        const by = nameOf(w, i.byPersonId);
        if (i.decision === "reverse") {
          if (note === null) invalid("Say why the cancellation is reversed: the note goes back with the activity.");
          const r = reverseCancel(p);
          ta.cancellation = r.cancellation;
          enterStage(p, r.backTo, now, graceDays(w));
          log(w, now, human(i.byPersonId), "activity.cancel_reversed", { kind: "promotion", id }, `${by} reversed the cancellation of ${p.name} at ${stageLabel(w, code)}: back to ${stageLabel(w, r.backTo)}`, note);
          return copyOf(p);
        }
        const r = approveCancelStep(p, i.byPersonId);
        ta.cancellation = r.cancellation;
        enterStage(p, r.next, now, graceDays(w));
        if (r.next === "ACT.CANCELLED") {
          notify(w, ta.cancellation.cancelPhase === "during" ? "cancelled_during_campaign" : "cancellation_approved", p, { actorName: by, reason: ta.cancellation.cancellationReason });
          // The note the reject carries in Kissflow is the activity entry's: the reason of the cancel (with the approver's note).
          log(w, now, human(i.byPersonId), "activity.cancelled", { kind: "promotion", id }, `${by} approved the cancellation of ${p.name} at ${stageLabel(w, code)}: cancelled`, [ta.cancellation.cancellationReason, note].filter((x) => x !== null).join(" · ") || "Cancelled.");
        } else {
          log(w, now, human(i.byPersonId), "activity.cancel_approved", { kind: "promotion", id }, `${by} approved the cancellation of ${p.name} at ${stageLabel(w, code)}: on to ${stageLabel(w, r.next)}`, note);
        }
        return copyOf(p);
      })
  };
}
