// The trade activity on the move (rebase design v2 §2.4, Phase 2): the fields a new activity starts with, entering a
// stage (stage code, entry time, and the legacy stage and status the compatibility map gives), keeping the stage code in
// step when a legacy write moves the legacy stage, who the current assignees are (Kissflow has no REST "my tasks" list,
// probe P7: the services filter by the assignee fields themselves), and the notices the notification rules send on each
// move. Pure: the time is passed in, nothing is read from a clock or written anywhere.
import {
  APPROVAL_LEVELS, EMPTY_ACTIVITY_FINANCE, EMPTY_CANCELLATION, EMPTY_DEDUCTION_LINK, EMPTY_LINE_CLAIM, LEVEL_STAGE_CODES, type AccountLevel, type ActivityLevelSlot, type ActivityLineFields, type ActivityLineType,
  type ActivityOrigin, type ActivityStageCode, type Aed, type Id, type IsoDateTime, type NotificationEvent, type NotificationLogEntry, type NotificationRecipient, type Promotion,
  type PromotionLine, type RoleKey, type TradeActivity, type TradeActivityFields, type World
} from "@/domain/types";
import { addDays } from "@/lib/time";
import { levelOfStage } from "./activity";
import { levelStage, positionLabel } from "./routing";
import { settingValue } from "./settings";
import { legacyMatchesStage, legacyStageStatus } from "./stageCompat";
import { lineTaxClass, taxRateFor } from "./tax";

const round2 = (x: number): number => Math.round(x * 100) / 100;

// ── A new activity ──────────────────────────────────────────────────────────────────────────────────────────────

/** What building a trade activity reads. */
export type ActivityBuildData = Pick<World, "retailPartners" | "principals" | "brands" | "skus" | "legalEntities" | "salesUnits" | "activityTypes" | "taxClasses">;

/** The activity fields a draft may name; anything left out is derived from the account, the principal and the lines. */
export interface ActivityDraftOptions {
  activityTypeId?: Id;
  legalEntityId?: Id;
  salesUnitId?: Id;
  accountLevel?: AccountLevel;
  /** 0–100; null = not entered yet (the bounce check flags it). Defaults to null. */
  cofundingPct?: number | null;
  principalReference?: string | null;
  supportingDocumentRef?: string | null;
  isSellOut?: boolean;
  activityOrigin?: ActivityOrigin;
}

/**
 * The activity type a legacy draft gets when none is named (the rebuilt Builder, T2.4, always names one): by the first
 * line's mechanic, else the first active promotion-class type. A stated default, never a guess about the plan.
 */
export const MECHANIC_ACTIVITY_TYPE: Readonly<Record<string, Id>> = {
  "mech-price-off": "at-sell-in", "mech-qps": "at-sell-in", "mech-foc": "at-sell-in", "mech-display": "at-off-shelf", "mech-listing": "at-shelf-branding",
  "mech-flyer": "at-flyer", "mech-sampling": "at-in-store", "mech-loyalty": "at-cross"
};

/** What a line input may state for its PG Activity Line fields; anything left out is derived. */
export interface TradeLineHint {
  lineType?: ActivityLineType;
  taxClass?: string | null;
}

/**
 * The PG Activity Line fields of a line: its brand (the SKU's, else the header's), lump-sum or quantity (stated, else no
 * SKU, no store and quantity 1 reads as lump-sum), tax from the line's class override, else the SKU's, brand's or
 * entity's class for the entity's country (design §2.3).
 */
export function buildTradeLine(
  l: PromotionLine, header: Pick<Promotion, "brandId">, data: Pick<ActivityBuildData, "brands" | "skus" | "taxClasses" | "legalEntities">, legalEntityId: Id, hint: TradeLineHint = {}
): ActivityLineFields {
  const sku = l.skuId === null ? null : (data.skus.find((s) => s.id === l.skuId) ?? null);
  const brand = data.brands.find((b) => b.id === (sku?.brandId ?? header.brandId)) ?? null;
  const entity = data.legalEntities.find((e) => e.id === legalEntityId) ?? data.legalEntities[0];
  if (entity === undefined) throw new Error("No legal entity is configured.");
  const { classCode } = lineTaxClass({ lineClass: hint.taxClass ?? null, sku, brand, entity });
  const ratePct = taxRateFor(data.taxClasses, classCode, entity.country)?.ratePct ?? 0;
  const taxAmount = round2((l.plannedSpend * ratePct) / 100);
  return {
    brandId: brand?.id ?? header.brandId,
    subCategoryId: brand?.categoryId ?? null,
    lineType: hint.lineType ?? (l.skuId === null && l.storeId === null && l.plannedQty === 1 ? "lump_sum" : "quantity"),
    contributionAmount: l.plannedSpend,
    taxClass: classCode,
    taxRatePct: ratePct,
    taxAmount,
    amountInclTax: round2(l.plannedSpend + taxAmount),
    lineKpi: l.note ?? "Delivered as planned",
    description: l.note,
    lineStatus: "active",
    changeRequestId: null,
    claim: { ...EMPTY_LINE_CLAIM }
  };
}

const emptyLevels = (): ActivityLevelSlot[] => APPROVAL_LEVELS.map((level) => ({ level, approverIds: [], escalationIds: [], slaBreached: false, approvedById: null, approvedAt: null }));

/** The PG Trade Activity fields of a new draft at ACT.REQ (lines already carry their trade-line fields). */
export function buildTradeActivity(p: Promotion, lines: readonly PromotionLine[], data: ActivityBuildData, opts: ActivityDraftOptions, at: IsoDateTime): TradeActivityFields {
  const partner = data.retailPartners.find((r) => r.id === p.partnerId);
  const principal = data.principals.find((x) => x.id === p.principalId);
  if (partner === undefined) throw new Error(`Customer account ${p.partnerId} was not found.`);
  const own = lines.filter((l) => l.promotionId === p.id);
  const firstMechanic = own[0]?.mechanicId ?? "";
  const typeId = opts.activityTypeId ?? MECHANIC_ACTIVITY_TYPE[firstMechanic] ?? data.activityTypes.find((t) => t.status === "active" && t.activityClass === "promotion")?.id;
  const type = data.activityTypes.find((t) => t.id === typeId);
  if (type === undefined) throw new Error(`Activity type ${typeId ?? "(none)"} was not found.`);
  const entity = data.legalEntities.find((e) => e.id === (opts.legalEntityId ?? partner.legalEntityId)) ?? data.legalEntities.find((e) => e.status === "active");
  if (entity === undefined) throw new Error("No legal entity is configured.");
  const salesUnitId = opts.salesUnitId ?? partner.salesUnitId ?? data.salesUnits.find((u) => u.legalEntityId === entity.id && u.status === "active")?.id;
  if (salesUnitId === undefined) throw new Error(`No sales unit for ${partner.name}.`);
  const plannedTax = round2(own.reduce((a, l) => a + (l.tradeLine?.taxAmount ?? 0), 0));
  return {
    legalEntityId: entity.id,
    salesUnitId,
    accountLevel: opts.accountLevel ?? (partner.chainCode != null && partner.settlementAccount != null ? "chain" : "account"),
    customerGroup: partner.customerGroup ?? null,
    outletClass: partner.outletClass ?? null,
    customerChain: partner.chainCode ?? null,
    settlementAccount: partner.settlementAccount ?? null,
    activityTypeId: type.id,
    activityClass: type.activityClass,
    activityTypeName: type.name,
    postingClass: type.postingClass,
    plannedTax,
    plannedSpendInclTax: round2(p.plannedSpend + plannedTax),
    cofundingPct: opts.cofundingPct ?? null,
    cofundingInitial: null,
    principalReference: opts.principalReference ?? null,
    isSellOut: opts.isSellOut ?? false,
    supportingDocumentRef: opts.supportingDocumentRef ?? null,
    currency: entity.currency,
    activityOrigin: opts.activityOrigin ?? (p.origin === "agent" ? "next_cycle_planner" : "manual"),
    bulkBatch: null,
    bulkSequence: null,
    levels: emptyLevels(),
    routing: null,
    financeReviewerIds: [],
    postingApproverIds: [],
    principalCheckpoint: principal?.checkpoint ?? "post_approval",
    principalWorkspace: principal?.workspaceAccess ?? true,
    customerEngagement: partner.engagement === "portal" ? "portal" : "notify_only",
    readinessRequired: type.optionalSteps.includes("readiness"),
    reviewRequired: type.optionalSteps.includes("review"),
    principalDecision: null,
    stageCode: "ACT.REQ",
    stageEnteredAt: at,
    activityStatus: null,
    holdReason: null,
    sendBackCount: 0,
    revisionRound: 0,
    revisionScope: null,
    agreementIssued: false,
    proofDueAt: null,
    finance: { ...EMPTY_ACTIVITY_FINANCE, financeDecision: [] },
    deduction: { ...EMPTY_DEDUCTION_LINK },
    cancellation: { ...EMPTY_CANCELLATION, cancelApproverIds: [] }
  };
}

/** Recomputes the header tax totals from the lines (after a line edit). */
export function withLineTotals(ta: TradeActivityFields, plannedSpend: Aed, lines: readonly PromotionLine[]): TradeActivityFields {
  const plannedTax = round2(lines.reduce((a, l) => a + (l.tradeLine?.taxAmount ?? 0), 0));
  return { ...ta, plannedTax, plannedSpendInclTax: round2(plannedSpend + plannedTax) };
}

// ── Entering a stage ────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Moves a trade activity to a stage (mutates it): the stage code, when it was entered, and the legacy stage and status
 * the compatibility map gives for it (a legacy value the code allows is kept). Entering execution sets the proof due
 * date (end date + proof.graceDays) when none is set.
 */
export function enterStage(p: TradeActivity, code: ActivityStageCode, at: IsoDateTime, graceDays?: number): void {
  const ta = p.tradeActivity;
  const legacy = legacyStageStatus(code, { stage: p.stage, status: p.status }, { sendBackCount: ta.sendBackCount });
  ta.stageCode = code;
  ta.stageEnteredAt = at;
  p.stage = legacy.stage;
  p.status = legacy.status;
  if (code === "ACT.EXEC" && ta.proofDueAt === null && graceDays !== undefined) ta.proofDueAt = addDays(p.end, graceDays);
}

const firstLevelThatRuns = (ta: TradeActivityFields): ActivityStageCode | null => {
  const l = APPROVAL_LEVELS.find((n) => (ta.levels[n - 1]?.approverIds.length ?? 0) > 0);
  return l === undefined ? null : LEVEL_STAGE_CODES[l].primary;
};

/**
 * A legacy write (submit, approveFunds, approveAuthority, sendBack, reject, advance, acceptTerms, an agent's undo)
 * moved the legacy stage or status of a trade activity: the stage code follows, so the Kissflow writer walks the native
 * graph to the matching step (T2.2's open point). Pending authority is the first level that runs; a legacy readiness or
 * review turns the matching checkpoint on, because the native graph runs those steps only when it is on. Returns the new
 * code, or null when the record already agrees with its code.
 */
export function syncLegacyStage(p: Promotion, at: IsoDateTime): ActivityStageCode | null {
  if (p.tradeActivity === undefined || legacyMatchesStage(p)) return null;
  const ta = p.tradeActivity;
  let code: ActivityStageCode;
  switch (p.status) {
    case "draft":
    case "sent_back":
      code = "ACT.REQ";
      break;
    case "pending_funds":
      code = "ACT.FUNDS";
      break;
    case "pending_authority":
      code = firstLevelThatRuns(ta) ?? "ACT.L1";
      break;
    case "rejected":
    case "withdrawn":
      code = "ACT.CANCELLED";
      break;
    case "closed":
      code = "ACT.DONE";
      break;
    case "approved":
      code = p.stage === "readiness" ? "ACT.READY" : p.stage === "review" ? "ACT.REVIEW" : p.stage === "execute" || p.stage === "claim" || p.stage === "settle" ? "ACT.EXEC" : "ACT.APPROVED";
      break;
  }
  if (code === "ACT.READY") ta.readinessRequired = true;
  if (code === "ACT.REVIEW") ta.reviewRequired = true;
  ta.stageCode = code;
  ta.stageEnteredAt = at;
  return code;
}

// ── Assignees and "my tasks" ────────────────────────────────────────────────────────────────────────────────────

export interface StageAssignees {
  /** People who hold the step through a field (Level_n_Approver, the initiator) or, for a role step, the role's people in scope. */
  personIds: Id[];
  /** The role queue of a role step (Commercial Finance, Principal, Retail Partner, Claims Analyst), if any. */
  roles: RoleKey[];
  /** Why they hold it, for people. */
  label: string;
}

const uniq = (xs: readonly Id[]): Id[] => [...new Set(xs)];

/**
 * Who holds the activity's current step (design §2.4 step table). Field steps name their people; role steps name the
 * role and, where the UI filters the queue (principal steps to the principal's own people, customer steps to the
 * account's own people), only those people.
 */
export function stageAssignees(p: TradeActivity, w: Pick<World, "people">): StageAssignees {
  // Inside "Finance rework" every open arm has its own holders (T3.3): the item is with all of them at once.
  const arms = p.tradeActivity.finance.openArms ?? [];
  if (arms.length > 1) {
    const each = arms.map((code) => stageAssigneesAt(p, code, w));
    return { personIds: uniq(each.flatMap((x) => x.personIds)), roles: [...new Set(each.flatMap((x) => x.roles))], label: each.map((x) => x.label).join(" and ") };
  }
  return stageAssigneesAt(p, p.tradeActivity.stageCode, w);
}

/** Who holds one step of the activity (an arm of the finance rework, or the current step). */
export function stageAssigneesAt(p: TradeActivity, code: ActivityStageCode, w: Pick<World, "people">): StageAssignees {
  const ta = p.tradeActivity;
  const ofRole = (role: RoleKey, orgId?: Id) => w.people.filter((x) => x.role === role && (x.status ?? "active") === "active" && (orgId === undefined || x.orgId === orgId)).map((x) => x.id);
  const l1 = ta.levels[0]?.approverIds ?? [];
  const lv = levelOfStage(code);
  if (lv !== null) {
    const slot = ta.levels[lv.level - 1];
    return { personIds: uniq([...(slot?.approverIds ?? []), ...(lv.overdue ? (slot?.escalationIds ?? []) : [])]), roles: [], label: lv.overdue ? `Level ${lv.level} approvers and escalation` : `Level ${lv.level} approvers` };
  }
  switch (code) {
    case "ACT.REQ":
    case "ACT.UPLOAD":
    case "ACT.PRINCIPAL_RET":
    case "ACT.FIN_PROOF":
    case "ACT.FIN_RET":
    case "ACT.P_DISPUTE_INIT":
    case "ACT.REVIEW":
      return { personIds: [p.ownerId], roles: [], label: "Initiator" };
    case "ACT.PRE":
    case "ACT.PRINCIPAL":
    case "ACT.P_ACCEPT":
      return { personIds: ofRole("principal", p.principalId), roles: ["principal"], label: "Principal" };
    case "ACT.FUNDS":
    case "ACT.POST_APPR":
    case "ACT.ERP":
    case "ACT.P_DISPUTE":
      return { personIds: ofRole("finance"), roles: ["finance"], label: "Commercial Finance" };
    case "ACT.APPROVED":
    case "ACT.HOLD":
    case "ACT.EXEC":
    case "ACT.EXEC_LATE":
    case "ACT.FIN_MD":
      return { personIds: uniq([p.ownerId, ...l1]), roles: [], label: "Initiator and level 1 of record" };
    case "ACT.ACCEPT":
      return { personIds: ofRole("retail", p.partnerId), roles: ["retail"], label: "Customer account" };
    case "ACT.READY":
      return { personIds: uniq([...ofRole("retail", p.partnerId), p.ownerId]), roles: ["retail"], label: "Customer account and initiator" };
    case "ACT.FIN":
      return { personIds: uniq([...ta.financeReviewerIds, ...ofRole("claims")]), roles: ["claims"], label: "Claims Analyst" };
    case "ACT.R1":
    case "ACT.R2":
    case "ACT.R3":
    case "ACT.R4":
      return { personIds: ta.levels[Number(code.slice(-1)) - 1]?.approverIds ?? [], roles: [], label: `Level ${code.slice(-1)} of record` };
    case "ACT.P_DISPUTE_L3":
      return { personIds: ta.acceptance?.disputeApproverIds ?? [], roles: [], label: "Dispute approver (level 3)" };
    case "ACT.P_DISPUTE_EXTRA":
      return { personIds: ta.acceptance?.disputeExtraApproverIds ?? [], roles: [], label: "Dispute extra approver (level 4)" };
    case "ACT.CXL_FIN":
      return { personIds: ofRole("executive"), roles: ["executive"], label: "Finance controller" };
    case "ACT.CXL_L3":
      return { personIds: ta.cancellation.cancelApproverIds, roles: [], label: "Cancellation approver" };
    case "ACT.CANCELLED":
      return { personIds: ta.cancellation.cancelFinalActorId === null ? [] : [ta.cancellation.cancelFinalActorId], roles: [], label: "Cancellation" };
    default:
      return { personIds: [], roles: [], label: "Nobody" };
  }
}

/** The open activities a person holds the current step of: the services' "my tasks" (no REST list exists, P7). */
export function myActivityTasks(w: Pick<World, "promotions" | "people">, personId: Id): TradeActivity[] {
  return w.promotions.filter((p): p is TradeActivity => p.tradeActivity !== undefined && p.status !== "rejected" && p.status !== "withdrawn" && p.status !== "closed").filter((p) => stageAssignees(p, w).personIds.includes(personId));
}

// ── Notices (design §3.8): rules × recipients × templates, into the outbox ────────────────────────────────────────

export interface NoticeContext {
  at: IsoDateTime;
  /** Who acted, in words ("Farah Mansour", "Deadline Shepherd"). */
  actorName?: string | null;
  reason?: string | null;
  /** The level the notice is about (current level by default). */
  level?: number | null;
  /** The level just left (for "previous level approvers"). */
  previousLevel?: number | null;
  days?: number | null;
  /** The activity's amount in words ("AED 610,000"): formatting lives outside the domain. */
  amountText?: string | null;
  /** Who holds the step a principal dispute was routed to (route_owner recipients, D59). */
  routeOwnerIds?: readonly Id[] | null;
}

export type NoticeWorld = Pick<World, "people" | "retailPartners" | "principals" | "notificationRules" | "stageMap" | "policySettings">;

/** The people a recipient spec names for this activity (unknown or empty specs name nobody). */
export function noticeRecipients(r: NotificationRecipient, p: TradeActivity, w: NoticeWorld, ctx: NoticeContext): Array<{ personId: Id | null; label: string }> {
  const ta = p.tradeActivity;
  const person = (id: Id) => ({ personId: id, label: w.people.find((x) => x.id === id)?.name ?? id });
  const current = levelOfStage(ta.stageCode)?.level ?? null;
  switch (r.kind) {
    case "initiator":
      return [person(p.ownerId)];
    case "level_approvers": {
      const n = r.level === "current" ? (ctx.level ?? current) : r.level === "previous" ? (ctx.previousLevel ?? null) : r.level;
      return n === null ? [] : (ta.levels[n - 1]?.approverIds ?? []).map(person);
    }
    case "approvers_of_record":
      return uniq(ta.levels.flatMap((l) => l.approverIds)).map(person);
    case "escalation": {
      const n = ctx.level ?? current;
      return n === null ? [] : (ta.levels[n - 1]?.escalationIds ?? []).map(person);
    }
    case "finance_reviewer":
      return ta.financeReviewerIds.map(person);
    case "posting_approver":
      return ta.postingApproverIds.map(person);
    case "principal_contacts":
      return w.people.filter((x) => x.role === "principal" && x.orgId === p.principalId && (r.contactRole === null || x.contactRole === r.contactRole || (x.contactRole ?? null) === null)).map((x) => person(x.id));
    case "customer_contact": {
      const c = w.retailPartners.find((x) => x.id === p.partnerId)?.contactId;
      return c === undefined ? [] : [person(c)];
    }
    case "admin":
      return w.people.filter((x) => x.role === "admin").map((x) => person(x.id));
    case "route_owner":
      return (ctx.routeOwnerIds ?? []).map(person);
    case "role_queue":
      return w.people.filter((x) => x.role === r.role).map((x) => person(x.id));
    default:
      return [];
  }
}

const fill = (tpl: string, tokens: Record<string, string>): string => tpl.replace(/\{\{(\w+)\}\}/g, (_, k: string) => tokens[k] ?? "");

/** The outbox entries one event on one activity produces, by the active notification rules (English templates; one entry per person). */
export function activityNotices(w: NoticeWorld, event: NotificationEvent, p: TradeActivity, ctx: NoticeContext): Array<Omit<NotificationLogEntry, "id">> {
  const ta = p.tradeActivity;
  const level = ctx.level ?? levelOfStage(ta.stageCode)?.level ?? null;
  const position = level === null ? null : (levelStage(w.stageMap, "activity", level as 1 | 2 | 3 | 4)?.position ?? null);
  const principal = w.principals.find((x) => x.id === p.principalId);
  const tokens: Record<string, string> = {
    activity: `${p.name} (${p.id})`,
    initiator: w.people.find((x) => x.id === p.ownerId)?.name ?? p.ownerId,
    amount: ctx.amountText ?? String(p.plannedSpend),
    level: level === null ? "" : String(level),
    position: position === null ? "" : positionLabel(position),
    actor: ctx.actorName ?? "",
    reason: ctx.reason ?? "",
    days: String(ctx.days ?? settingValue(w.policySettings, "sla.approvalDays")),
    customer: w.retailPartners.find((x) => x.id === p.partnerId)?.name ?? p.partnerId,
    principal: principal?.name ?? p.principalId,
    cofunding: ta.cofundingPct === null ? "" : String(ta.cofundingPct),
    startDate: p.start.slice(0, 10),
    dueDate: ta.proofDueAt?.slice(0, 10) ?? ""
  };
  const out: Array<Omit<NotificationLogEntry, "id">> = [];
  for (const rule of w.notificationRules.filter((r) => r.active && r.event === event)) {
    const seen = new Set<string>();
    for (const spec of rule.recipients)
      for (const to of noticeRecipients(spec, p, w, { ...ctx, level })) {
        const key = to.personId ?? to.label;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          ruleId: rule.id, event, recipientPersonId: to.personId, recipientLabel: to.label, channel: rule.channel, subject: fill(rule.subjectEn, tokens), body: fill(rule.bodyEn, tokens),
          record: { flow: "promotions", id: p.id }, at: ctx.at, status: "sent"
        });
      }
  }
  return out;
}
