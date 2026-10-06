// Seed slice S2 (rebase design v2 §8.1, Phase 2): the 24 promotions reseeded as trade activities, with type, unit,
// account, co-funding, references, checkpoints and a stage code spread across the Phase 2 stages: drafts, a send-back,
// a principal return, funds review, a level pending past its deadline, a level in its overdue twin, approved, customer
// acceptance, readiness, a customer hold, execution, review, completed and cancelled.
//
// Every legacy stage and status stays as it was and agrees with its stage code (services/legacyStage.ts pairAgrees,
// tested): screens read the stage code (D62/D95); the pair is kept only as a read projection for Kissflow (fix-1: no legacy write path is left).
//
// Routing is code-true: the routing engine resolves every submitted activity from the directory at its submit time.
// Activities submitted before the rebase were routed under the Lean preset (today's amount tiers, which is how the
// legacy process routed: funds review always, then the amount-tier level); routing is frozen at submit, so they keep
// it. New submits, Ramadan Hydration's in Act 7 included, route under the active Governed preset.
import {
  EMPTY_ACTIVITY_FINANCE, EMPTY_CANCELLATION, EMPTY_DEDUCTION_LINK, EMPTY_LINE_CLAIM, type ActivityLevelSlot, type ActivityLineFields, type ActivityStageCode, type Id,
  type IsoDateTime, type Promotion, type PromotionLine, type TradeActivity, type TradeActivityFields
} from "@/domain/types";
import { levelOfStage, routeActivity, withRouting, type ActivityRoutingData } from "@/domain/engines/activity";
import { addDays } from "@/lib/time";
import { buildSeedConfig } from "./config";
import { at } from "./constants";
import { brands, principals } from "./masters";
import { supportEnvelopes } from "./money";
import { retailPartners } from "./partners";
import { people } from "./people";

/** Stage codes past finance review (the same set the forward map writes Send to posting at, forward.ts PAST_FINANCE). */
const PAST_FINANCE_STAGES: ReadonlySet<string> = new Set(["ACT.POST_APPR", "ACT.ERP", "ACT.P_ACCEPT", "ACT.P_DISPUTE", "ACT.P_DISPUTE_INIT", "ACT.P_DISPUTE_L3", "ACT.P_DISPUTE_EXTRA", "ACT.REVIEW", "ACT.DONE"]);

const CONFIG = buildSeedConfig();
const DATA: ActivityRoutingData = { ...CONFIG, people, retailPartners, principals };

/** Principal co-funding by principal (Halden's 60% is Act 6's figure). */
const COFUNDING: Record<string, number> = { "pr-halden": 60, "pr-orchardline": 100, "pr-verdalia": 50 };
/** Principal references (fictional, the principal's own numbering). */
const PRINCIPAL_CODE: Record<string, string> = { "pr-halden": "HAL", "pr-orchardline": "ORC", "pr-verdalia": "VER" };

type Row = {
  type: string;
  stage: ActivityStageCode;
  /** Overrides the principal's co-funding; null = not entered yet. */
  cofunding?: number | null;
  /** An early draft without its references yet. */
  noReferences?: boolean;
};

/** Where each activity stands on the new spine. Each code agrees with its legacy stage and status (services/legacyStage.ts). */
const ROWS: Record<string, Row> = {
  "PRM-2026-0131": { type: "at-off-shelf", stage: "ACT.DONE" },
  "PRM-2026-0133": { type: "at-off-shelf", stage: "ACT.DONE" },
  "PRM-2026-0135": { type: "at-in-store", stage: "ACT.DONE" },
  "PRM-2026-0137": { type: "at-in-store", stage: "ACT.REVIEW" },
  // Design S2: Summer Chill sits at execution until Phase 3 builds finance review (legacy stage "claim" is kept).
  "PRM-2026-0142": { type: "at-off-shelf", stage: "ACT.EXEC" },
  "PRM-2026-0144": { type: "at-off-shelf", stage: "ACT.EXEC" },
  "PRM-2026-0145": { type: "at-sell-in", stage: "ACT.EXEC" },
  "PRM-2026-0147": { type: "at-in-store", stage: "ACT.EXEC" },
  "PRM-2026-0149": { type: "at-off-shelf", stage: "ACT.EXEC" },
  "PRM-2026-0150": { type: "at-sell-in", stage: "ACT.EXEC" },
  "PRM-2026-0151": { type: "at-sell-in", stage: "ACT.EXEC" },
  "PRM-2026-0152": { type: "at-seasonal", stage: "ACT.ACCEPT" },
  // Act 8: readiness runs because the type requires it.
  "PRM-2026-0153": { type: "at-off-shelf", stage: "ACT.READY" },
  "PRM-2026-0156": { type: "at-seasonal", stage: "ACT.REQ" },
  // Past its level-2 deadline, not yet moved: the Deadline Shepherd's overdue-twin side trip.
  "PRM-2026-0157": { type: "at-in-store", stage: "ACT.L2" },
  "PRM-2026-0158": { type: "at-seasonal", stage: "ACT.HOLD" },
  "PRM-2026-0161": { type: "at-flyer", stage: "ACT.APPROVED" },
  "PRM-2026-0163": { type: "at-shelf-branding", stage: "ACT.FUNDS" },
  "PRM-2026-0166": { type: "at-sell-in", stage: "ACT.L2_OD" },
  "PRM-2026-0168": { type: "at-sell-in", stage: "ACT.CANCELLED" },
  "PRM-2026-0170": { type: "at-off-shelf", stage: "ACT.FUNDS" },
  "PRM-2026-0172": { type: "at-seasonal", stage: "ACT.PRINCIPAL_RET" },
  "PRM-2026-0174": { type: "at-seasonal", stage: "ACT.REQ", cofunding: null, noReferences: true },
  // Act 6: the Next-Cycle Planner's draft, built and submitted live.
  "PRM-2027-0007": { type: "at-seasonal", stage: "ACT.REQ" }
};

/**
 * Act 6's bounce flag "brand not under the principal": the Al Barsha gondola end was copied with the crisps brand from
 * the store's current display booking. Every other line takes its SKU's brand, else the header brand.
 */
const LINE_BRAND: Record<string, Id> = { "PRM-2027-0007-L1": "br-orchard-crisps" };

const LINE_KPI: Record<string, string> = {
  "mech-price-off": "Incremental cases over baseline",
  "mech-foc": "Free cases delivered",
  "mech-qps": "Cases above the threshold",
  "mech-display": "Display in place for the full window",
  "mech-listing": "SKU listed in every store",
  "mech-flyer": "Flyer insertion published",
  "mech-sampling": "Sessions held",
  "mech-loyalty": "Member spend on promoted SKUs"
};

/** The principal return (PRM-2026-0172): routed and approved internally, then disputed by the principal. */
const RETURN = {
  routedAt: at("2026-09-17", "09:30"),
  reason: "The suhoor bars display overlaps our Ramadan gondola booking at Palmgate. Split the display weeks and resubmit."
};
/** The customer hold (PRM-2026-0158). */
const HOLD = { at: at("2026-09-16", "12:00"), reason: "Dunefresh asked to hold the New Year stacks until its January planogram is confirmed." };
/** When the Deadline Shepherd moved PRM-2026-0166 into its overdue twin. */
const TWIN_ENTERED = at("2026-09-22", "06:00");
/** PRM-2026-0152's agreement went to Palmgate's portal with its terms (legacy trade terms, sent 22 Sep). */
const ACCEPT_ENTERED = at("2026-09-22", "11:00");

const round2 = (x: number): number => Math.round(x * 100) / 100;
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

function find<T extends { id: string }>(xs: readonly T[], id: string, what: string): T {
  const x = xs.find((y) => y.id === id);
  if (x === undefined) throw new Error(`activities seed: unknown ${what} ${id}`);
  return x;
}

/** The PG Activity Line fields for a legacy line: brand, lump-sum or quantity, per-line tax from the brand's class. */
export function tradeLineFor(l: PromotionLine, header: Pick<Promotion, "brandId">, skuBrandOf: (skuId: string) => string): ActivityLineFields {
  const brand = find(brands, LINE_BRAND[l.id] ?? (l.skuId === null ? header.brandId : skuBrandOf(l.skuId)), "brand");
  const entity = CONFIG.legalEntities[0];
  const taxClass = brand.taxClass ?? entity.defaultTaxClass;
  const rate = CONFIG.taxClasses.find((t) => t.status === "active" && t.classCode === taxClass && t.country === entity.country);
  if (rate === undefined) throw new Error(`activities seed: no ${entity.country} rate for tax class ${taxClass}`);
  const taxAmount = round2((l.plannedSpend * rate.ratePct) / 100);
  return {
    brandId: brand.id,
    subCategoryId: brand.categoryId,
    lineType: l.skuId === null && l.storeId === null && l.plannedQty === 1 ? "lump_sum" : "quantity",
    contributionAmount: l.plannedSpend,
    taxClass,
    taxRatePct: rate.ratePct,
    taxAmount,
    amountInclTax: round2(l.plannedSpend + taxAmount),
    lineKpi: LINE_KPI[l.mechanicId] ?? "Delivered as planned",
    description: l.note,
    lineStatus: "active",
    changeRequestId: null,
    claim: { ...EMPTY_LINE_CLAIM }
  };
}

/** Envelope use after the plan at submit (%): every plan submitted on the envelope by then, this one included. */
function utilisationAtSubmit(p: Promotion, all: readonly Promotion[], submittedAt: IsoDateTime): number | null {
  const env = supportEnvelopes.find((e) => e.id === p.envelopeId);
  if (env === undefined || env.cap <= 0) return null;
  const used = sum(all.filter((x) => x.envelopeId === env.id && (x.id === p.id || (x.submittedAt !== null && x.submittedAt <= submittedAt))).map((x) => x.plannedSpend));
  return round2((used / env.cap) * 100);
}

const APPROVED_ON: readonly ActivityStageCode[] = ["ACT.APPROVED", "ACT.ACCEPT", "ACT.READY", "ACT.HOLD", "ACT.EXEC", "ACT.REVIEW", "ACT.DONE"];

/** The PG Trade Activity fields for one seeded promotion (lines already carry their trade-line fields). */
export function tradeActivityFor(p: Promotion, lines: readonly PromotionLine[], all: readonly Promotion[]): TradeActivityFields {
  const row = ROWS[p.id];
  if (row === undefined) throw new Error(`activities seed: no S2 row for ${p.id}`);
  const partner = find(retailPartners, p.partnerId, "retail partner");
  const principal = find(principals, p.principalId, "principal");
  const type = find(CONFIG.activityTypes, row.type, "activity type");
  const entity = find(CONFIG.legalEntities, partner.legalEntityId ?? "le-main", "legal entity");
  const own = lines.filter((l) => l.promotionId === p.id);
  const plannedTax = round2(sum(own.map((l) => l.tradeLine?.taxAmount ?? 0)));
  const seq = p.id.slice(-4);
  const references = row.noReferences !== true;
  const base: TradeActivityFields = {
    legalEntityId: entity.id,
    salesUnitId: partner.salesUnitId ?? "su-central",
    // A chain with a settlement account plans at chain level; otherwise the specific account is chosen (§2.2).
    accountLevel: partner.chainCode != null && partner.settlementAccount != null ? "chain" : "account",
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
    cofundingPct: row.cofunding === undefined ? (COFUNDING[p.principalId] ?? 100) : row.cofunding,
    cofundingInitial: null,
    principalReference: references ? `${PRINCIPAL_CODE[p.principalId] ?? "PR"}-${p.id.slice(4, 8)}-${seq}` : null,
    isSellOut: false,
    supportingDocumentRef: references ? `${p.id}-plan.pdf` : null,
    currency: entity.currency,
    activityOrigin: p.origin === "agent" ? "next_cycle_planner" : "manual",
    bulkBatch: null,
    bulkSequence: null,
    levels: ([1, 2, 3, 4] as const).map((level): ActivityLevelSlot => ({ level, approverIds: [], escalationIds: [], slaBreached: false, approvedById: null, approvedAt: null })),
    routing: null,
    financeReviewerIds: [],
    postingApproverIds: [],
    principalCheckpoint: principal.checkpoint ?? "post_approval",
    principalWorkspace: principal.workspaceAccess ?? true,
    customerEngagement: partner.engagement === "portal" ? "portal" : "notify_only",
    readinessRequired: type.optionalSteps.includes("readiness"),
    reviewRequired: type.optionalSteps.includes("review"),
    principalDecision: null,
    stageCode: row.stage,
    stageEnteredAt: null,
    activityStatus: null,
    holdReason: null,
    sendBackCount: 0,
    revisionRound: 0,
    revisionScope: null,
    agreementIssued: APPROVED_ON.includes(row.stage),
    proofDueAt: null,
    // live-05 (D118): an activity seeded past finance review went to posting, and the live walk through Finance review recorded
    // Send to posting (Kissflow moves on only with a decision; forward.ts PAST_FINANCE): Rehearsal holds the same.
    finance: { ...EMPTY_ACTIVITY_FINANCE, financeDecision: PAST_FINANCE_STAGES.has(row.stage) ? ["send_to_posting"] : [] },
    deduction: { ...EMPTY_DEDUCTION_LINK },
    cancellation: { ...EMPTY_CANCELLATION, cancelApproverIds: [] }
  };

  const routedAt = p.submittedAt ?? (row.stage === "ACT.PRINCIPAL_RET" ? RETURN.routedAt : null);
  if (routedAt === null) return { ...base, stageEnteredAt: p.createdAt };

  const draft: TradeActivity = { ...p, tradeActivity: base };
  const outcome = routeActivity(draft, DATA, routedAt, { trigger: "submit", utilisationPct: utilisationAtSubmit(p, all, routedAt), preset: "lean" });
  if (outcome.blocked) throw new Error(`activities seed: ${p.id} does not route: ${outcome.blockReasons.join(" ")}`);
  const ta = withRouting(base, outcome);
  const assigned = ta.levels.filter((l) => l.approverIds.length > 0).map((l) => l.level);

  // The legacy funds decision is the funds review of record (Lean: funds review always).
  const funds = p.approvals.find((a) => a.step === "funds");
  const fundsAt = funds?.at ?? addDays(routedAt, 1);
  // Levels approved: the last at the legacy authority time (submit + 5 days, 16:00), earlier ones the day before.
  const levelAt = (i: number): IsoDateTime => (i === assigned.length - 1 ? addDays(at(routedAt.slice(0, 10), "16:00"), 5) : addDays(at(routedAt.slice(0, 10), "14:00"), 4));
  const passedLevels = APPROVED_ON.includes(row.stage) || row.stage === "ACT.PRINCIPAL_RET";
  const lv = levelOfStage(row.stage);
  const levels = ta.levels.map((slot): ActivityLevelSlot => {
    const i = assigned.indexOf(slot.level);
    if (passedLevels && i >= 0) return { ...slot, approvedById: slot.approverIds[0], approvedAt: levelAt(i) };
    if (lv?.overdue === true && slot.level === lv.level) return { ...slot, slaBreached: true };
    return slot;
  });
  const lastInternal = assigned.length > 0 ? levelAt(assigned.length - 1) : fundsAt;
  // The principal decides 20 hours after the internal chain, before the legacy terms are generated (a day after).
  const principalAt = addDays(lastInternal, 20 / 24);
  const principalDecision =
    ta.routing?.principalStep !== true || !passedLevels
      ? null
      : { outcome: row.stage === "ACT.PRINCIPAL_RET" ? ("disputed" as const) : ("approved" as const), reason: row.stage === "ACT.PRINCIPAL_RET" ? RETURN.reason : null, byId: principal.contactId, at: principalAt };

  const check = (ok: boolean, why: string) => {
    if (!ok) throw new Error(`activities seed: ${p.id} at ${row.stage}: ${why}`);
  };
  // The stage must be one the routing reaches: funds review that runs, the first level that runs, a principal step that runs.
  if (row.stage === "ACT.FUNDS") check(ta.routing?.fundsReview === true, "funds review does not run");
  if (lv !== null) check(assigned[0] === lv.level, `level ${lv.level} is not the first level that runs`);
  if (row.stage === "ACT.PRINCIPAL_RET") check(ta.routing?.principalStep === true, "the principal step does not run");

  const legacyLast = p.approvals[p.approvals.length - 1]?.at ?? fundsAt;
  const entered: Partial<Record<ActivityStageCode, IsoDateTime | null>> = {
    "ACT.REQ": funds?.decision === "sent_back" ? funds.at : p.createdAt,
    "ACT.FUNDS": routedAt,
    "ACT.PRINCIPAL_RET": principalAt,
    "ACT.APPROVED": principalAt,
    "ACT.ACCEPT": ACCEPT_ENTERED,
    // Readiness opens when the customer accepts: the legacy terms are accepted three days after they are generated.
    "ACT.READY": addDays(legacyLast, 4),
    "ACT.HOLD": HOLD.at,
    "ACT.EXEC": p.start,
    "ACT.CANCELLED": fundsAt,
    // Finance-era history is Phase 3's slice.
    "ACT.REVIEW": null,
    "ACT.DONE": null
  };
  const cancelled = row.stage === "ACT.CANCELLED";
  return {
    ...ta,
    levels,
    principalDecision,
    // A level is entered when funds review approves (Lean: the first level after funds); its twin when the Shepherd moved it.
    stageEnteredAt: lv !== null ? (lv.overdue ? TWIN_ENTERED : fundsAt) : (entered[row.stage] ?? null),
    activityStatus: row.stage === "ACT.HOLD" ? "on_hold_by_customer" : APPROVED_ON.includes(row.stage) ? "confirmed_in_progress" : null,
    holdReason: row.stage === "ACT.HOLD" ? HOLD.reason : null,
    sendBackCount: funds?.decision === "sent_back" ? 1 : 0,
    cancellation: cancelled
      ? { ...base.cancellation, activityCancelled: true, cancellationReason: funds?.note ?? "Not approved at funds review.", cancelRaisedById: funds?.byId ?? null, cancelRaisedAt: fundsAt, cancelPhase: "before_start" }
      : base.cancellation
  };
}
