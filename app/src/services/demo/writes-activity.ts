// Trade activity writes on the Phase 2 graph (rebase design v2 §2.4–2.5; TRADE-ACTIVITY.md in the backend). Shared by
// the demo store and the Kissflow store: the rules run here against a world (the demo's, or the Kissflow services'
// draft), and the Kissflow writer then walks the native steps to the stage code these writes set.
//
// Every write: the actor must hold the current step (stageAssignees: the assignee fields, or the role queue in scope;
// no REST "my tasks" list exists, P7), the activity moves to the stage the graph gives (engines/activity.ts stageAfter),
// the legacy pair follows the code (services/legacyStage.ts enterStage, D95), the notification rules' notices go to the
// outbox in the same write, and one activity entry is appended (BR14). A refusal changes nothing.
import {
  activityNotices, approvalSla, changedSinceRouting, levelOfStage, routeActivity, routingRefusal, sendBackTargets, stageAfter, stageAfterRevision, stageAssignees, verifyApproval, withRouting, type NoticeContext
} from "@/domain/engines";
import { settingValue } from "@/domain/engines/settings";
import {
  LEVEL_STAGE_CODES, type Actor, type ActivityStageCode, type NotificationEvent, type Promotion, type RoutingTrigger, type TradeActivity, type World
} from "@/domain/types";
import { formatAed } from "@/lib/format";
import type { ActivityOptions, ActivityPatch, TradeActivitiesApi } from "../contracts";
import { copyOf, human, invalid, log, must, mustIso, nextNumber, refuse } from "./support";
import { enterStage } from "../legacyStage";
import type { WriteStore } from "./store";
import { applyLines, buildLines, checkEnvelope, createDraftIn, utilisationPct } from "./writes-plan";
import { reverseParkedSet, tradeActivityFinanceWrites } from "./writes-finance";
import { changeWrites } from "./writes-change";

/** Stages before approval: Withdraw is shown up to the principal's return (TRADE-ACTIVITY.md, Buttons). */
const PRE_APPROVAL = new Set<ActivityStageCode>([
  "ACT.REQ", "ACT.UPLOAD", "ACT.PRE", "ACT.FUNDS", "ACT.L1", "ACT.L1_OD", "ACT.L2", "ACT.L2_OD", "ACT.L3", "ACT.L3_OD", "ACT.L4", "ACT.L4_OD", "ACT.PRINCIPAL", "ACT.PRINCIPAL_RET"
]);
const EDITABLE_BY_INITIATOR = new Set<ActivityStageCode>(["ACT.REQ", "ACT.UPLOAD", "ACT.PRINCIPAL_RET"]);
const SUBMITTABLE = EDITABLE_BY_INITIATOR;
/** The note a retire carries (P7, D31; the T2.5 retire procedure uses the same marker). */
export const RETIRED_NOTE = "[RETIRED] rebase phase 2";

const nameOf = (w: World, id: string): string => w.people.find((x) => x.id === id)?.name ?? id;
const actorName = (w: World, a: Actor): string => (a.kind === "human" ? nameOf(w, a.personId) : a.agent.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()));
/** The stage's business label from PG Stage Map (the Custom UI's words), else the code. */
const stageLabel = (w: World, code: ActivityStageCode): string => w.stageMap.find((r) => r.stageCode === code)?.label ?? code;

/** Every trade-activity write: the Phase 2 graph (this module) and Phase 3's proof, finance, posting and acceptance (writes-finance.ts). */
export function tradeActivityWrites(s: WriteStore): Omit<TradeActivitiesApi, "list" | "get" | "myTasks" | "changeRequests"> {
  return { ...phase2Writes(s), ...tradeActivityFinanceWrites(s), ...changeWrites(s) };
}

function phase2Writes(s: WriteStore): Omit<TradeActivitiesApi, "list" | "get" | "myTasks" | "changeRequests" | keyof ReturnType<typeof tradeActivityFinanceWrites> | keyof ReturnType<typeof changeWrites>> {
  const find = (w: World, id: string): TradeActivity => {
    const p = must(w.promotions.find((x) => x.id === id), `Activity ${id}`);
    if (p.tradeActivity === undefined) refuse(`${p.name} has no trade-activity fields (a record from before the rebase); it is read-only on the new graph.`);
    return p as TradeActivity;
  };
  /** The actor must hold the current step: refused with who does. */
  const mustHold = (w: World, p: TradeActivity, personId: string): void => {
    must(w.people.find((x) => x.id === personId), `Person ${personId}`);
    const a = stageAssignees(p, w);
    if (!a.personIds.includes(personId))
      refuse(`${nameOf(w, personId)} does not hold the ${stageLabel(w, p.tradeActivity.stageCode)} step of ${p.name}; it is with ${a.personIds.length === 0 ? "nobody yet" : a.personIds.map((x) => nameOf(w, x)).join(", ")} (${a.label}).`);
  };
  /** Leaving funds review, the principal step or Approved: the routing of record must hold (check-v2 #39; the levels run verifyApproval). */
  const mustHoldRouting = (w: World, p: TradeActivity, what: string): void => {
    const v = routingRefusal(p, w);
    if (v !== null) refuse(`${p.name} cannot ${what}: the routing record does not hold, so Admin must look at it first. ${v.issues.join(" ")}`);
  };
  const graceDays = (w: World) => settingValue(w.policySettings, "proof.graceDays");
  const amountText = (p: Promotion) => formatAed(p.plannedSpend);
  /** Outbox entries for one event, appended to the world (ids NL-…); returns how many. */
  const notify = (w: World, event: NotificationEvent, p: TradeActivity, ctx: Omit<NoticeContext, "at" | "amountText">): number => {
    const entries = activityNotices(w, event, p, { ...ctx, at: s.nowIso(), amountText: amountText(p) });
    for (const e of entries) w.notificationLog.push({ ...e, id: nextNumber(w.notificationLog.map((x) => x.id), "NL-") });
    return entries.length;
  };
  /** The notices a stage sends on arrival (level pending, principal approval needed). */
  const arrive = (w: World, p: TradeActivity, by: string, previousLevel: number | null, firstSubmit: boolean): number => {
    const code = p.tradeActivity.stageCode;
    const lv = levelOfStage(code);
    if (lv !== null) return notify(w, firstSubmit && lv.level === 1 ? "submitted" : "level_pending", p, { actorName: by, level: lv.level, previousLevel });
    if (code === "ACT.PRINCIPAL") return notify(w, "principal_approval_needed", p, { actorName: by, previousLevel });
    return 0;
  };
  const write = <T>(fn: (w: World) => T, lines = false) => s.write(lines ? ["promotions", "promotionLines", "notificationLog"] : ["promotions", "notificationLog"], fn);
  const done = (p: TradeActivity) => copyOf(p);
  const route = (w: World, p: TradeActivity, trigger: RoutingTrigger) => {
    const outcome = routeActivity(p, w, s.nowIso(), { trigger, utilisationPct: utilisationPct(w, p) });
    if (outcome.blocked) refuse(`Routing blocked ${p.name}: ${outcome.blockReasons.join(" ")}`);
    return outcome;
  };
  const applyOptions = (w: World, p: TradeActivity, o: ActivityOptions | undefined): void => {
    if (o === undefined) return;
    const ta = p.tradeActivity;
    if (o.cofundingPct !== undefined) {
      if (o.cofundingPct !== null && !(o.cofundingPct >= 0 && o.cofundingPct <= 100)) invalid("Co-funding is a share between 0 and 100.");
      ta.cofundingPct = o.cofundingPct;
    }
    if (o.activityTypeId !== undefined) {
      const t = must(w.activityTypes.find((x) => x.id === o.activityTypeId), `Activity type ${o.activityTypeId}`);
      if (t.status !== "active") invalid(`The activity type ${t.name} is retired.`);
      Object.assign(ta, { activityTypeId: t.id, activityClass: t.activityClass, activityTypeName: t.name, postingClass: t.postingClass, readinessRequired: t.optionalSteps.includes("readiness"), reviewRequired: t.optionalSteps.includes("review") });
    }
    if (o.legalEntityId !== undefined) ta.legalEntityId = must(w.legalEntities.find((x) => x.id === o.legalEntityId), `Legal entity ${o.legalEntityId}`).id;
    if (o.salesUnitId !== undefined) ta.salesUnitId = must(w.salesUnits.find((x) => x.id === o.salesUnitId), `Sales unit ${o.salesUnitId}`).id;
    if (o.accountLevel !== undefined) {
      if (o.accountLevel !== "chain" && o.accountLevel !== "account") invalid("The account level is Chain or Account.");
      ta.accountLevel = o.accountLevel;
    }
    if (o.principalReference !== undefined) ta.principalReference = o.principalReference === null || o.principalReference.trim() === "" ? null : o.principalReference.trim();
    if (o.supportingDocumentRef !== undefined) ta.supportingDocumentRef = o.supportingDocumentRef === null || o.supportingDocumentRef.trim() === "" ? null : o.supportingDocumentRef.trim();
    if (o.isSellOut !== undefined) ta.isSellOut = o.isSellOut === true;
    if (o.activityOrigin !== undefined) invalid("The origin is set when the activity is created.");
  };
  /** Ends an activity before approval without deleting it: a withdraw, or a never-submitted draft re-titled "[RETIRED]". */
  const end = (w: World, p: TradeActivity, byPersonId: string, note: string, action: "activity.withdrawn" | "activity.retired"): TradeActivity => {
    const ta = p.tradeActivity;
    const was = ta.stageCode;
    const draft = p.submittedAt === null && was === "ACT.REQ";
    ta.cancellation = { ...ta.cancellation, cancellationReason: note };
    ta.stageCode = "ACT.CANCELLED";
    ta.stageEnteredAt = s.nowIso();
    p.status = "withdrawn";
    if (draft) notify(w, "draft_retired", p, { actorName: nameOf(w, byPersonId), reason: note, days: Math.max(0, Math.round((Date.parse(s.nowIso()) - Date.parse(p.createdAt)) / 86_400_000)) });
    log(w, s.nowIso(), human(byPersonId), action, { kind: "promotion", id: p.id }, `${action === "activity.retired" ? "Retired" : "Withdrew"} ${p.name} at ${stageLabel(w, was)}${draft ? " (a draft: re-titled, never deleted)" : ""}`, note);
    return p;
  };

  return {
    create: async (input, by) =>
      s.write(["promotions", "promotionLines"], (w) => {
        const p = createDraftIn(w, input, s.nowIso());
        log(w, s.nowIso(), by, "activity.created", { kind: "promotion", id: p.id }, `Created ${p.name} (${p.tradeActivity.activityTypeName}) at ${formatAed(p.plannedSpend)}`);
        return done(p);
      }),

    update: async (id, patch: ActivityPatch, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        const code = ta.stageCode;
        const atL1 = code === "ACT.L1" || code === "ACT.L1_OD";
        if (!EDITABLE_BY_INITIATOR.has(code) && !atL1) refuse(`${p.name} is locked at ${stageLabel(w, code)}. A change after approval needs a change request.`);
        mustHold(w, p, input.byPersonId);
        const { lines, activity, ...fields } = patch;
        if (fields.start !== undefined) mustIso(fields.start, "start date");
        if (fields.end !== undefined) mustIso(fields.end, "end date");
        Object.assign(p, fields);
        if (p.end < p.start) invalid("The window ends before it starts.");
        if (fields.envelopeId !== undefined || fields.start !== undefined || fields.end !== undefined) checkEnvelope(w, p.envelopeId, p.brandId, p.start, p.end);
        applyOptions(w, p, activity);
        if (lines !== undefined) applyLines(w, p, buildLines(id, lines), lines);
        let summary = `Updated ${p.name}: ${formatAed(p.plannedSpend)}`;
        let note: string | null = null;
        // The level-1 co-author: a change to what routing reads re-runs routing in this session (ACT.ROUTE); the item stays at L1.
        if (atL1 && ta.routing !== null && changedSinceRouting(p).length > 0) {
          const outcome = route(w, p, "l1_scope_edit");
          const stamp = ta.levels[0];
          p.tradeActivity = { ...withRouting(p.tradeActivity, outcome), stageCode: code, stageEnteredAt: ta.stageEnteredAt };
          if (stamp !== undefined) p.tradeActivity.levels[0] = { ...p.tradeActivity.levels[0], slaBreached: stamp.slaBreached };
          summary += "; routing ran again";
          note = outcome.routing.explanation;
        }
        log(w, s.nowIso(), human(input.byPersonId), "activity.updated", { kind: "promotion", id }, summary, note);
        return done(p);
      }, patch.lines !== undefined),

    submit: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        const code = ta.stageCode;
        if (!SUBMITTABLE.has(code)) refuse(`${p.name} has already been submitted (it is at ${stageLabel(w, code)}).`);
        mustHold(w, p, input.byPersonId);
        if (p.hold) refuse(`${p.name} is held by the Budget Guardian: ${p.hold.reason} Release the hold before submitting.`);
        if (!(p.plannedSpend > 0)) invalid("Add at least one line with spend before submitting.");
        const trigger: RoutingTrigger = code === "ACT.PRINCIPAL_RET" ? "principal_return" : ta.sendBackCount > 0 ? "resubmit" : "submit";
        const outcome = route(w, p, trigger);
        p.tradeActivity = withRouting(ta, outcome);
        // A principal return keeps the principal step (routeActivity forces it inside the hash), so the principal who disputed closes the loop.
        const next = stageAfter(p, code) ?? "ACT.APPROVED";
        const now = s.nowIso();
        const firstSubmit = p.submittedAt === null;
        if (trigger !== "submit") p.revision += 1;
        p.requestedSpend = p.requestedSpend ?? p.plannedSpend;
        p.submittedAt = now;
        enterStage(p, next, now, graceDays(w));
        arrive(w, p, nameOf(w, input.byPersonId), null, firstSubmit);
        log(w, now, human(input.byPersonId), "activity.submitted", { kind: "promotion", id }, `${trigger === "submit" ? "Submitted" : "Resubmitted"} ${p.name} at ${formatAed(p.plannedSpend)}: now at ${stageLabel(w, next)}`, outcome.routing.explanation || null);
        return done(p);
      }),

    approve: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        const code = ta.stageCode;
        const now = s.nowIso();
        const note = input.note === undefined || input.note === null || input.note.trim() === "" ? null : input.note.trim();
        const lv = levelOfStage(code);
        let action: string;
        let summary: string;
        let logNote = note;
        if (code === "ACT.FUNDS") {
          mustHold(w, p, input.byPersonId);
          mustHoldRouting(w, p, "leave funds review");
          // The funds decision of record is the legacy one (Funds_Decision_Note / Funds_Approved_On), so legacy screens read it.
          p.approvals.push({ step: "funds", decision: note === null ? "approved" : "approved_with_note", byId: input.byPersonId, at: now, note });
          action = "promotion.funds_approved";
          summary = `Funds review approved ${p.name}`;
        } else if (code === "ACT.PRE") {
          mustHold(w, p, input.byPersonId);
          p.proposalAgreedAt = now;
          action = "activity.pre_agreed";
          summary = `${nameOf(w, input.byPersonId)} agreed ${p.name} before planning`;
        } else if (lv !== null) {
          must(w.people.find((x) => x.id === input.byPersonId), `Person ${input.byPersonId}`);
          const check = verifyApproval(p, w, input.byPersonId);
          if (!check.allowed) refuse(`${nameOf(w, input.byPersonId)} cannot approve level ${lv.level} of ${p.name}: ${check.reasons.join(" ")}`);
          const slot = ta.levels[lv.level - 1];
          if (slot !== undefined) Object.assign(slot, { approvedById: input.byPersonId, approvedAt: now });
          action = `activity.l${lv.level}_approved`;
          summary = `Approved level ${lv.level}${lv.overdue ? " (overdue)" : ""} of ${p.name}`;
          if (check.notes.length > 0) logNote = [note, ...check.notes].filter((x) => x !== null).join(" ");
        } else return refuse(`${p.name} is not awaiting an approval (it is at ${stageLabel(w, code)}).`);
        // A revision (Phase 4) runs only its own steps, then returns to Approved, which sets Revise_Requested back.
        const revising = ta.reviseRequested === true && lv !== null;
        const next = revising ? stageAfterRevision(ta, code) : (stageAfter(p, code) ?? "ACT.APPROVED");
        if (revising && next === "ACT.APPROVED") ta.reviseRequested = false;
        enterStage(p, next, now, graceDays(w));
        arrive(w, p, nameOf(w, input.byPersonId), lv?.level ?? null, false);
        log(w, now, human(input.byPersonId), action, { kind: "promotion", id }, `${summary}; now at ${stageLabel(w, next)}`, logNote);
        return done(p);
      }),

    sendBack: async (id, input) =>
      s.write(["promotions", "notificationLog", "settlements", "creditNotes"], (w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        const code = ta.stageCode;
        if (typeof input.note !== "string" || input.note.trim() === "") invalid("Say what needs to change.");
        // Posting approval goes back to finance review only, reversing the parked set first (D67; T3.3-04).
        if (code === "ACT.POST_APPR") {
          if (input.to !== "ACT.FIN") refuse(`From ${stageLabel(w, code)}, ${p.name} can go back to ${stageLabel(w, "ACT.FIN")} only, not ${stageLabel(w, input.to)}.`);
          mustHold(w, p, input.byPersonId);
          const tail = reverseParkedSet(w, p, input.note.trim(), s.nowIso());
          ta.sendBackCount += 1;
          // The decision of record stays until finance review decides again (Kissflow cannot clear Finance_Decision at a
          // send-back: it is editable at Finance review only, and a send-back writes at the step it leaves).
          enterStage(p, "ACT.FIN", s.nowIso(), graceDays(w));
          notify(w, "finance_returned", p, { actorName: nameOf(w, input.byPersonId), reason: input.note.trim() });
          log(w, s.nowIso(), human(input.byPersonId), "activity.sent_back", { kind: "promotion", id }, `Sent ${p.name} back from ${stageLabel(w, code)} to ${stageLabel(w, "ACT.FIN")}${tail}`, input.note.trim());
          return done(p);
        }
        const targets: ActivityStageCode[] = code === "ACT.ACCEPT" ? ["ACT.APPROVED"] : sendBackTargets(p, code);
        if (targets.length === 0) refuse(`${p.name} cannot be sent back from ${stageLabel(w, code)}.`);
        if (!targets.includes(input.to)) refuse(`From ${stageLabel(w, code)}, ${p.name} can go back to ${targets.map((t) => stageLabel(w, t)).join(" or ")}, not ${stageLabel(w, input.to)}.`);
        mustHold(w, p, input.byPersonId);
        const from = levelOfStage(code)?.level ?? null;
        // The steps from the target on run again: their decisions of record are cleared (routing re-runs on a resubmit).
        const back = levelOfStage(input.to)?.level ?? 0;
        for (const slot of ta.levels) if (slot.level >= back) Object.assign(slot, { approvedById: null, approvedAt: null, slaBreached: false });
        ta.sendBackCount += 1;
        enterStage(p, input.to, s.nowIso(), graceDays(w));
        notify(w, "sent_back", p, { actorName: nameOf(w, input.byPersonId), reason: input.note.trim(), previousLevel: from });
        log(w, s.nowIso(), human(input.byPersonId), "activity.sent_back", { kind: "promotion", id }, `Sent ${p.name} back from ${stageLabel(w, code)} to ${stageLabel(w, input.to)}`, input.note.trim());
        return done(p);
      }),

    escalate: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        const lv = levelOfStage(ta.stageCode);
        if (lv === null) refuse(`${p.name} is not at an approval level.`);
        if (lv.overdue) refuse(`${p.name} is already in the overdue step of level ${lv.level}.`);
        const sla = approvalSla(p, w.policySettings, s.nowIso());
        const by = input.by;
        const admin = by.kind === "human" && must(w.people.find((x) => x.id === by.personId), `Person ${by.personId}`).role === "admin";
        if (input.early === true && !admin) refuse("Only an administrator can escalate a level before its deadline.");
        if (input.early !== true && (sla === null || !sla.overdue)) refuse(`Level ${lv.level} of ${p.name} is not past its deadline${sla === null ? "" : ` (due ${sla.dueAt.slice(0, 16).replace("T", " ")})`}.`);
        // Kissflow takes the twin submit only from the step's holder: a person needs the step (or Admin); an agent acts in the presenter's session (P4 F2).
        if (by.kind === "human" && !admin) mustHold(w, p, by.personId);
        const slot = ta.levels[lv.level - 1];
        if (slot !== undefined) slot.slaBreached = true;
        enterStage(p, LEVEL_STAGE_CODES[lv.level].overdue, s.nowIso(), graceDays(w));
        notify(w, "escalated", p, { actorName: actorName(w, input.by), level: lv.level });
        const why = input.early === true && sla?.overdue !== true ? "was escalated early by an administrator" : `passed its ${settingValue(w.policySettings, "sla.approvalDays")}-day deadline`;
        log(w, s.nowIso(), input.by, "activity.escalated", { kind: "promotion", id }, `Level ${lv.level} of ${p.name} ${why}: moved to the overdue step`);
        return done(p);
      }),

    principalDecide: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        if (ta.stageCode !== "ACT.PRINCIPAL") refuse(`${p.name} is not awaiting the principal's approval.`);
        if (input.decision !== "approve" && input.decision !== "dispute") invalid("The principal approves or disputes.");
        const reason = typeof input.reason === "string" && input.reason.trim() !== "" ? input.reason.trim() : null;
        if (input.decision === "dispute" && reason === null) invalid("Give the reason for the dispute: it goes back to the initiator.");
        mustHold(w, p, input.byPersonId);
        if (input.decision === "approve") mustHoldRouting(w, p, "be approved by the principal");
        const now = s.nowIso();
        ta.principalDecision = { outcome: input.decision === "approve" ? "approved" : "disputed", reason, byId: input.byPersonId, at: now };
        const next = input.decision === "approve" ? (stageAfter(p, "ACT.PRINCIPAL") ?? "ACT.APPROVED") : "ACT.PRINCIPAL_RET";
        if (next === "ACT.APPROVED" && ta.reviseRequested === true) ta.reviseRequested = false;
        enterStage(p, next, now, graceDays(w));
        if (input.decision === "dispute") notify(w, "sent_back", p, { actorName: nameOf(w, input.byPersonId), reason });
        log(w, now, human(input.byPersonId), input.decision === "approve" ? "activity.principal_approved" : "activity.principal_disputed", { kind: "promotion", id },
          input.decision === "approve" ? `The principal approved ${p.name}` : `The principal returned ${p.name} to the initiator`, reason);
        return done(p);
      }),

    confirm: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        if (ta.stageCode !== "ACT.APPROVED") refuse(`${p.name} is not at Approved.`);
        mustHold(w, p, input.byPersonId);
        mustHoldRouting(w, p, "be confirmed");
        const status = input.activityStatus ?? (ta.activityStatus === "on_hold_by_customer" ? "on_hold_by_customer" : "confirmed_in_progress");
        if (status !== "confirmed_in_progress" && status !== "on_hold_by_customer") invalid("The activity is confirmed in progress or on hold by the customer.");
        const reason = typeof input.holdReason === "string" && input.holdReason.trim() !== "" ? input.holdReason.trim() : status === "on_hold_by_customer" ? ta.holdReason : null;
        if (status === "on_hold_by_customer" && reason === null) invalid("Say why the customer holds the activity.");
        ta.agreementIssued = true;
        ta.activityStatus = status;
        ta.holdReason = status === "on_hold_by_customer" ? reason : null;
        const next = stageAfter(p, "ACT.APPROVED") ?? "ACT.EXEC";
        // regress-01 (D115): Kissflow takes the terms at Approved only, so a portal activity whose terms are generated is
        // confirmed on to Customer acceptance once they are sent; confirmed with them still a draft, they could never be
        // sent, and never accepted. (An activity with no terms is accepted on its own step, tradeActivities.accept.)
        if (next === "ACT.ACCEPT" && w.tradeTerms.some((t) => t.promotionId === p.id && t.status === "draft"))
          refuse(`${p.name}'s trade terms are still a draft: send them at Approved first (Kissflow takes them at that step only); the customer accepts them at Customer acceptance.`);
        enterStage(p, next, s.nowIso(), graceDays(w));
        const by: Actor = input.agent === undefined ? human(input.byPersonId) : { kind: "agent", agent: input.agent };
        notify(w, "activity_approved", p, { actorName: actorName(w, by) });
        log(w, s.nowIso(), by, "activity.confirmed", { kind: "promotion", id }, `Issued the agreement for ${p.name}${input.agent === undefined ? "" : ` for ${nameOf(w, input.byPersonId)}`}; now at ${stageLabel(w, next)}`, ta.holdReason);
        return done(p);
      }),

    hold: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        if (!["ACT.APPROVED", "ACT.ACCEPT", "ACT.READY"].includes(ta.stageCode)) refuse(`${p.name} can be held by the customer only between approval and execution (it is at ${stageLabel(w, ta.stageCode)}).`);
        if (typeof input.reason !== "string" || input.reason.trim() === "") invalid("Say why the customer holds the activity.");
        if (ta.activityStatus === "on_hold_by_customer") refuse(`${p.name} is already on hold.`);
        mustHold(w, p, input.byPersonId);
        ta.activityStatus = "on_hold_by_customer";
        ta.holdReason = input.reason.trim();
        log(w, s.nowIso(), human(input.byPersonId), "activity.held", { kind: "promotion", id }, `${p.name} is on hold by the customer`, ta.holdReason);
        return done(p);
      }),

    resume: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const ta = p.tradeActivity;
        if (ta.activityStatus !== "on_hold_by_customer") refuse(`${p.name} is not on hold.`);
        mustHold(w, p, input.byPersonId);
        ta.activityStatus = "confirmed_in_progress";
        ta.holdReason = null;
        const at = ta.stageCode;
        if (at === "ACT.HOLD") enterStage(p, stageAfter(p, "ACT.HOLD") ?? "ACT.EXEC", s.nowIso(), graceDays(w));
        log(w, s.nowIso(), human(input.byPersonId), "activity.resumed", { kind: "promotion", id }, `${p.name} resumed${at === "ACT.HOLD" ? `: now at ${stageLabel(w, ta.stageCode)}` : ""}`);
        return done(p);
      }),

    accept: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        if (p.tradeActivity.stageCode !== "ACT.ACCEPT") refuse(`${p.name} is not awaiting the customer's acceptance.`);
        mustHold(w, p, input.byPersonId);
        const next = stageAfter(p, "ACT.ACCEPT") ?? "ACT.EXEC";
        enterStage(p, next, s.nowIso(), graceDays(w));
        log(w, s.nowIso(), human(input.byPersonId), "activity.accepted", { kind: "promotion", id }, `The customer accepted ${p.name}; now at ${stageLabel(w, next)}`);
        return done(p);
      }),

    confirmReady: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        if (p.tradeActivity.stageCode !== "ACT.READY") refuse(`${p.name} is not at readiness.`);
        mustHold(w, p, input.byPersonId);
        const next = stageAfter(p, "ACT.READY") ?? "ACT.EXEC";
        enterStage(p, next, s.nowIso(), graceDays(w));
        log(w, s.nowIso(), human(input.byPersonId), "activity.ready", { kind: "promotion", id }, `Readiness confirmed for ${p.name}; now at ${stageLabel(w, next)}`);
        return done(p);
      }),

    withdraw: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const code = p.tradeActivity.stageCode;
        if (typeof input.note !== "string" || input.note.trim() === "") invalid("Say why the activity is withdrawn.");
        if (!PRE_APPROVAL.has(code)) refuse(`${p.name} is past approval (${stageLabel(w, code)}): Withdraw is hidden there, and a cancellation goes through a change request.`);
        if (input.byPersonId !== p.ownerId) refuse(`Only the initiator, ${nameOf(w, p.ownerId)}, can withdraw ${p.name}.`);
        return done(end(w, p, input.byPersonId, input.note.trim(), "activity.withdrawn"));
      }),

    retire: async (id, input) =>
      write((w) => {
        const p = find(w, id);
        const code = p.tradeActivity.stageCode;
        if (code === "ACT.CANCELLED" || code === "ACT.DONE") refuse(`${p.name} has already ended.`);
        if (!PRE_APPROVAL.has(code)) refuse(`${p.name} is past approval (${stageLabel(w, code)}): ending it needs the cancellation branch (Phase 4), not a retire.`);
        const person = must(w.people.find((x) => x.id === input.byPersonId), `Person ${input.byPersonId}`);
        if (input.byPersonId !== p.ownerId && person.role !== "admin") refuse(`Only the initiator or an administrator can retire ${p.name}.`);
        const extra = typeof input.note === "string" ? input.note.trim() : "";
        const note = extra === "" ? RETIRED_NOTE : extra.startsWith("[RETIRED]") ? extra : `[RETIRED] ${extra}`;
        return done(end(w, p, input.byPersonId, note, "activity.retired"));
      })
  };
}
