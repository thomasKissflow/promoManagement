// Kissflow rows → World: the inverse of the seeding map (tooling/kf/seed/mapping.mjs, backend worktree), collection by
// collection. Pure: no I/O, no clock. The result is the design-date world Kissflow holds; hydrate.ts shifts it.
//
// What Kissflow does not store (the map's `unmapped`, GATE-24 "UI-only") is rebuilt from where the map says it lives:
// the PG Activity Log (who approved, when a plan was submitted), agent runs, AI outputs and the claim documents.
// Where no source exists the field gets a stated default, never an invented fact; every such default is listed in
// RECONSTRUCTED so /dev/kf and the report can say which values are not read from Kissflow.
import {
  AGENT_KEYS, COLLECTION_KEYS, RECORD_KIND_COLLECTION, type ActivityEntry, type Actor, type AgentKey, type AgentPolicy, type AgentRun, type AiOutput, type AiOutputKind, type AiSettings, type ApprovalEntry,
  type AuthorityRule, type Brand, type Category, type Claim, type ClaimLine, type ClaimPack, type CreditNote, type Dispute, type DisputeMessage, type ErpInvoice, type Evidence, type EvidenceVerdict, type Mechanic,
  type MatchResult, type NextCycleRecommendation, type PaymentConfirmation, type Person, type Policy, type Principal, type Promotion, type PromotionLine, type PromotionStage, type PromotionStatus, type RecordKind,
  type RecordRef, type RetailPartner, type Scorecard, type SeasonalWindow, type SellOutWeek, type Settlement, type Sku, type Store, type StoreReadiness, type StoreVisit, type SupportEnvelope, type TradeBudget,
  type TradeTerms, type World, CONFIG_ID_FROM_KEY, CONFIG_POLICY_DEFAULTS, LOCKED_POLICY_KEYS, type ApprovalLevel, type ApprovalRule, type ConfigStatus, type DirectoryRow, type LevelMode, type PolicyKey,
  type PolicySetting, type PostingRule, type StageMapRow, ACTIVITY_LABELS, ACTIVITY_LIST_VALUES, ACTIVITY_STAGE_CODES, EMPTY_ACTIVITY_FINANCE, EMPTY_CANCELLATION, EMPTY_DEDUCTION_LINK, EMPTY_LINE_CLAIM,
  type ActivityLevelSlot, type ActivityRouting, type ActivityStageCode, type FinanceDecision, type RoutingSnapshot, type RoutingTrigger, type TradeActivityFields,
  DEDUCTION_LIST_VALUES, DEDUCTION_STAGE_CODES, POSTING_LABELS, type ActivityAcceptance, type DeductionFields, type DeductionStageCode, type DisputeRouting, type PostingLine, type PostingSetFields,
  CHANGE_LIST_VALUES, type ChangeRequest, type DeductionClaim, type TradeActivity,
  AGREEMENT_LIST_VALUES, type Agreement, type AgreementAnnexure, type AgreementStageCode, type AgreementTerm, type RebateAccrual, type RebatePostingSet, type RebateSettlement, type RebateStageCode
} from "@/domain/types";
import { routeAgreement } from "@/domain/engines/agreement";
import { cancelApproverChain, cancelPhaseOf } from "@/domain/engines/changeRequest";
import { claimDueAt as claimDueAtOf, deductionClaimers } from "@/domain/engines/deductionClaim";
import { legacyPairFor } from "../legacyStage";
import { levelOfStage } from "@/domain/engines/activity";
import { isStageMoveAction } from "@/domain/engines/activityFlow";
import { proofPhaseFrom } from "@/domain/engines/decisionRecord";
import { addDays } from "@/lib/time";
import { stepDef } from "./blueprint";
import { FLOWS, type FlowKey } from "./flows";
import type { KfRow } from "./transport";
import { aed, afterLead, bool, codes, date, dateTime, invert, json, leadId, multi, num, pct, refId, text } from "./values";
import { POLICY_FIELDS, RECORD_TYPE, V } from "./vocab";

export type RawFlows = Partial<Record<FlowKey, KfRow[]>>;

/** Business id ↔ Kissflow item id, per flow, built at load from each flow's business-id field. */
export interface KfIdMap {
  /** flow → business id → Kissflow item id. */
  byBusinessId: Record<FlowKey, Map<string, string>>;
  /** Kissflow item id → { flow, business id }. */
  byItemId: Map<string, { flow: FlowKey; id: string }>;
  /** Process items: Kissflow item id → the activity instance id the list returned (the writer re-reads the current one). */
  activityInstance: Map<string, string>;
  /** Board status name → Kissflow status id, as the cards read at load carry them (the writer's moves need the id). */
  statusIds: Map<string, string>;
}

export interface InverseResult {
  world: World;
  ids: KfIdMap;
  /** Rows skipped or values that could not be read, one line each (shown on /dev/kf). */
  warnings: string[];
  /**
   * The highest ACT number over every PG Activity Log row, the [TEST] and [RETIRED] rows the world leaves out included:
   * a new row takes a number above it, so it never repeats an id a left-out row already holds (live-03).
   */
  activityIdFloor: number;
}

/** The highest ACT-n over every PG Activity Log row's title (left-out rows included); 0 when there is none. */
export function activityIdFloorOf(rows: readonly KfRow[]): number {
  return rows.reduce((m, r) => Math.max(m, Number(/ACT-(\d+)/.exec(typeof r.Log_Title === "string" ? r.Log_Title : "")?.[1] ?? 0)), 0);
}

/** World fields Kissflow does not hold, and how the reader fills them (the report and /dev/kf list these). */
export const RECONSTRUCTED: readonly string[] = [
  "people.id: ps-<first name> (PG Person has no code field; the business key is the name)",
  "skus.id: the SKU code (the seed's internal SKU id is not stored)",
  "seasonalWindows.kind: from the window name (UI-only, GATE-24)",
  "supportEnvelopes.approvedById: the principal's trade contact; approvedAt: the approval day (a Date field)",
  "envelopeRequests.requestedById / submittedAt: the envelopeRequest.* activity rows, else the Commercial Finance person and no time",
  "promotions.approvals / submittedAt / createdAt / revision: the promotion.* activity rows",
  "promotions.stage within a Kissflow step: Proposal = proposal until agreed, then budget; Claim and Settlement = claim while any claim line is undecided, then settle",
  "tradeTerms.status: from the terms dates; sentAt / acceptedAt: the day (Date fields)",
  "claims.channel / sourceDocumentName / receivedAt: the PG Claim Document row",
  "matchResults.erpInvoiceIds / evidenceIds: the partner's invoices in the line's months and the promotion's evidence in its stores (the seed's rule)",
  "creditNotes: one per settlement, issued at the settlement instant",
  "claimPacks.draftedBy / draftedAt / submittedAt / confirmedById: the claimPack.* activity rows and the Principal Reporter's run",
  "paymentConfirmations.proofDocumentName: blank (Payment_Proof is an attachment, not seeded); recordedById: the claimPack.paid activity row, else the first Claims Analyst",
  "scorecards.createdAt: the earliest scorecard activity row, else its earliest AI output, else the promotion's end; finalisedById: the scorecard.finalised row, else the owner",
  "evidence.override.check / at: the evidence.overridden activity row, else the first non-passing check and the capture time",
  "agentRuns.outcome of an undone run: done (Kissflow stores Undone instead)",
  "approvalRules.amountMin: Min_Amount 0 reads as no floor (the live field is required, so no floor is written as 0); the hidden Required_Authority_Level is always None",
  "approverDirectory / notificationRules / stageMap / policySettings ids: from the directory key, rule code, stage code or policy key (CONFIG_ID_FROM_KEY, the seed's rule)",
  "delegations.appliedOn / revertedOn: the day (Date fields)",
  "postingRules.debitNoteRequired / taxCalculated on a rule kind that does not use them: blank unless Kissflow holds Yes",
  "principals / retailPartners / brands / skus / people rebase fields: left out when Kissflow has no value, so the engines' defaults apply",
  "promotions.tradeActivity.stageCode: from the Kissflow step through PG Stage Map (completed = ACT.DONE; rejected, withdrawn or a [RETIRED] draft = ACT.CANCELLED); Stage_Code is a text copy read only as a last resort",
  "promotions.tradeActivity.levels approvers: a User that is one person's Kissflow user is that person; the shared demo user stands for the persons of record without one (D30); approvedById / approvedAt: the activity.l<n>_approved row since the routing, else the stamp fields unless a resubmit, a send-back or a level-n row superseded them (D113)",
  "promotions.tradeActivity.stageEnteredAt: the latest activity row that moved the item; principalDecision.byId / at: the activity.principal_* row, else the principal's contact and the last level decided (else the routing time; Kissflow keeps no decision date, D113)",
  "promotions.tradeActivity.customerChain: the account's chain code; cofundingInitial, revisionScope, the Phase 3 finance and Phase 4 cancellation groups beyond the flags: blank",
  "promotionLines.tradeLine.lineStatus / changeRequestId: active, none (Phase 4 writes them); claim.proofAt / invoiceDate: blank (not stored)",
  "claims.deduction (rebase T3.3): stageEnteredAt from the latest deduction.* activity row; channelNote blank (the channel note is the claim format); claimDocument.uploadedBy from the deduction.received row, else Claim Intake; linkedActivityIds: the one Promotion of an Applied link; proposedActivityId only while Proposed; the M2 request from Link_Status Proposed with \"(M2\" in Match_Note; legacy status: closed once every line is decided with nothing disputed (D74)",
  "claims: a legacy claim rejected \"[RETIRED] …\" is left out with its children; a legacy claim a deduction with the same id replaced is left out and its children alias to the deduction (D53)",
  "settlements.postingSet (rebase T3.3): reversed from Park_Status; postedById from Posted_By_Person, else the posting.approved row; creditNotes.status void when the settlement reads Reversed",
  "promotions.tradeActivity.finance.openArms: the arm steps in _current_context; acceptance.decidedById / decidedAt: the activity.principal_* row; reviewClosedAt: the activity.review_closed row",
  "disputes.route.reason: the route row's reason; a dispute owner without a Kissflow user is read from Owner_Person_Ids"
];

/** Read for a required effective-from left blank in Kissflow: in effect from the start. */
const OPEN_START = "2000-01-01T00:00:00+04:00";
const EMPTY_WORLD = (): World => Object.fromEntries(COLLECTION_KEYS.map((k) => [k, []])) as unknown as World;

const byOrder = <T>(xs: T[], key: (x: T) => string | number): T[] =>
  [...xs].sort((a, b) => {
    const ka = key(a), kb = key(b);
    return typeof ka === "number" && typeof kb === "number" ? ka - kb : String(ka).localeCompare(String(kb), "en", { numeric: true });
  });

const inv = {
  persona: invert(V.persona),
  orgType: invert(V.orgType),
  accountTier: invert(V.accountTier),
  channel: invert(V.channel),
  claimFormat: invert(V.claimFormat),
  language: invert(V.language),
  cadence: invert(V.cadence),
  calcRule: invert(V.calcRule),
  agent: invert(V.agent),
  envelopeStatus: invert(V.envelopeStatus),
  requestType: invert(V.requestType),
  origin: invert(V.origin),
  visitStatus: invert(V.visitStatus),
  check: invert(V.check),
  geofence: invert(V.geofence),
  evidenceSource: invert(V.evidenceSource),
  intakeChannel: invert(V.intakeChannel),
  extractionSource: invert(V.extractionSource),
  intakeBy: invert(V.intakeBy),
  actorType: invert(V.actorType),
  disputeReason: invert(V.disputeReason),
  disputeStatus: invert(V.disputeStatus),
  runOutcome: invert(V.runOutcome),
  trigger: invert(V.trigger),
  aiFeature: invert(V.aiFeature),
  aiState: invert(V.aiState),
  checkSource: invert(V.checkSource),
  overrideVerdict: invert(V.overrideVerdict),
  packCadence: invert(V.packCadence),
  // the trade activity (rebase T2.1 lists)
  activityStatus: invert(ACTIVITY_LABELS.activityStatus),
  accountLevel: invert(ACTIVITY_LABELS.accountLevel),
  activityOrigin: (v: unknown) => (text(v) === "Bulk Import" ? "bulk_import" : text(v) === "Retroactive" ? "retroactive" : null) as "bulk_import" | "retroactive" | null,
  principalCheckpoint: invert({ pre_plan: "Pre-plan", post_approval: "Post-approval", both: "Both" }),
  engagement: invert({ portal: "Portal", notify_only: "Offline" }),
  claimSource: invert(ACTIVITY_LABELS.claimSource),
  lineType: invert(ACTIVITY_LABELS.lineType),
  // D57: one list map, five values (the "Claim or co-funding change" outcome writes Claim change and/or Co-funding change).
  financeDecision: invert(ACTIVITY_LIST_VALUES.financeDecision),
  // Phase 3 (T3.3)
  proofStatus: invert(ACTIVITY_LIST_VALUES.proofStatus),
  disputeRouteTo: invert(ACTIVITY_LIST_VALUES.disputeRouteTo),
  principalAcceptance: invert({ accepted: "Accept", disputed: "Dispute" }),
  deductionChannel: invert(DEDUCTION_LIST_VALUES.channel),
  classification: invert(DEDUCTION_LIST_VALUES.classification),
  closeOutcome: invert(DEDUCTION_LIST_VALUES.closeOutcome),
  matchStatus: invert(DEDUCTION_LIST_VALUES.matchStatus),
  linkStatus: invert({ proposed: "Proposed", applied: "Applied", blocked: "Blocked" }),
  parkStatus: invert(POSTING_LABELS.parkStatus),
  postingSource: invert(POSTING_LABELS.source),
  postingDocument: invert(POSTING_LABELS.document),
  // Phase 4 (T4.2)
  changeType: invert(CHANGE_LIST_VALUES.changeType),
  applyMode: invert(CHANGE_LIST_VALUES.applyMode),
  cancelPhase: invert(ACTIVITY_LABELS.cancelPhase),
  revisionScope: invert(ACTIVITY_LABELS.revisionScope),
  // Phase 5 (T5.2)
  agrKind: invert(AGREEMENT_LIST_VALUES.kind), agrAccountLevel: invert(AGREEMENT_LIST_VALUES.accountLevel), rebateBase: invert(AGREEMENT_LIST_VALUES.rebateBase), vatBasis: invert(AGREEMENT_LIST_VALUES.vatBasis),
  family: invert(AGREEMENT_LIST_VALUES.family), calcType: invert(AGREEMENT_LIST_VALUES.calcType), fundedBy: invert(AGREEMENT_LIST_VALUES.fundedBy), frequency: invert(AGREEMENT_LIST_VALUES.frequency),
  accrualBasis: invert(AGREEMENT_LIST_VALUES.basis), accrualStatus: invert(AGREEMENT_LIST_VALUES.accrualStatus),
  // the configuration lists (rebase T1.1)
  ...(Object.fromEntries(Object.entries(V.config).map(([k, labels]) => [`c_${k}`, invert(labels as Record<string, string>)])) as { [K in keyof typeof V.config as `c_${K}`]: (v: unknown) => keyof (typeof V.config)[K] | null })
};

/** Process item state: `_status` (Draft, InProgress, Completed, Rejected, Withdrawn) and `_current_step`. */
/** The principal decides after the internal levels: without its own activity row, its time is the last level decided (else the routing). */
function principalFallbackAt(levels: readonly ActivityLevelSlot[], routedAt: string): string {
  return levels.map((l) => l.approvedAt).filter((x): x is string => x !== null).sort().at(-1) ?? routedAt;
}

function processState(row: KfRow): { state: "draft" | "inprogress" | "completed" | "rejected" | "withdrawn"; step: string | null } {
  const s = (text(row._status) ?? "").toLowerCase().replace(/[^a-z]/g, "");
  const step = text(row._current_step);
  const state = s === "completed" ? "completed" : s === "rejected" ? "rejected" : s === "withdrawn" ? "withdrawn" : s === "draft" ? "draft" : "inprogress";
  return { state, step: state === "completed" ? "Closed" : step };
}

/** "2026-07-01…" to "2026-08-31…" → ["2026-07", "2026-08"] (calendar months, both ends included). */
function monthsBetween(startIso: string, endIso: string): string[] {
  const out: string[] = [];
  let y = Number(startIso.slice(0, 4)), m = Number(startIso.slice(5, 7));
  const endY = Number(endIso.slice(0, 4)), endM = Number(endIso.slice(5, 7));
  for (let guard = 0; (y < endY || (y === endY && m <= endM)) && guard < 120; guard++) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m === 13) [y, m] = [y + 1, 1];
  }
  return out;
}

/** A person's id: "ps-" + the first name (PG Person has no code; the seed's ids follow this rule). */
export function personIdFor(name: string, taken: Set<string>): string {
  const first = (name.trim().split(/\s+/)[0] ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const base = `ps-${first || "person"}`;
  if (!taken.has(base)) return base;
  const full = `ps-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  let id = full;
  for (let i = 2; taken.has(id); i++) id = `${full}-${i}`;
  return id;
}

/** The seed id a row carries in its business-key field, or null when it has none. */
export function businessIdOf(flow: FlowKey, row: KfRow): string | null {
  const key = FLOWS[flow].businessKey;
  switch (flow) {
    case "tradeBudget": {
      const m = /Seed record (\S+?)\.(?:\s|$)/.exec(text(row.Budget_Notes) ?? "");
      return m?.[1] ?? null;
    }
    case "agreementTerm": case "agreementAnnexure": case "rebateAccrual":
    case "promotionLine": case "storeReadiness": case "storeVisit": case "evidence": case "scorecard": case "settlement": case "postingLine": case "claimLine": case "agentRun": case "aiOutput": case "dispute": case "activityLog": case "authorityMatrix":
    case "legalEntity": case "salesUnit": case "activityType": case "delegation": case "notificationLog": case "taxClass": case "glAccount": case "postingRule": case "principalMargin": case "disputeRoute":
      return leadId(row[key]);
    // Configuration rows keyed by a code: the World id derives from it (CONFIG_ID_FROM_KEY, the seed's rule).
    case "approverDirectory": case "notificationRule": case "stageMap": {
      const code = text(row[key]);
      if (code === null) return null;
      return flow === "approverDirectory" ? CONFIG_ID_FROM_KEY.approverDirectory(code) : flow === "notificationRule" ? CONFIG_ID_FROM_KEY.notificationRules(code) : CONFIG_ID_FROM_KEY.stageMap(code);
    }
    case "policy": {
      const k = text(row[key]);
      return k !== null && k in CONFIG_POLICY_DEFAULTS ? CONFIG_ID_FROM_KEY.policySettings(k) : k;
    }
    default:
      return text(row[key]);
  }
}

/**
 * Rows left out of the world: rows titled "[TEST …]" (the in-app self-test and the kf:contract run), rows the writer
 * retired instead of deleting ("[RETIRED] …", a promotion line dropped by a plan edit), and every row that points at one
 * of those (a [TEST] promotion's lines, claims and activity rows). Nothing in Kissflow is deleted.
 */
const TITLE_FIELD: Partial<Record<FlowKey, string>> = { promotion: "Promotion_Title", claim: "Claim_Title", claimPack: "Pack_Title", envelopeRequest: "Request_Title", agreement: "Agreement_Title" };
const isTestRow = (flow: FlowKey, row: KfRow): boolean => {
  const key = text(row[FLOWS[flow].businessKey]) ?? "";
  const title = TITLE_FIELD[flow] !== undefined ? (text(row[TITLE_FIELD[flow] as string]) ?? "") : "";
  return key.includes("[TEST") || title.replace(/^\[RETIRED\] /, "").startsWith("[TEST");
};
const isRetired = (flow: FlowKey, row: KfRow): boolean => (text(row[FLOWS[flow].businessKey]) ?? "").startsWith("[RETIRED");

/** The note the retire procedure rejects with (design v2 §10.3, P7); the services' own retire carries it too. */
export const RETIRED_MARK = "[RETIRED]";
/**
 * A legacy PG Promotion row the rebase retired (design v2 §10.3, check-v2 #29–#30): it has no trade-activity fields
 * (no Stage_Code, activity type or legal entity), and it is Rejected with a "[RETIRED]" reject note (`_note`, P7), or titled
 * "[RETIRED] …" (a legacy draft cannot be rejected). A trade activity ended on the new graph keeps its Stage_Code and
 * reads as ACT.CANCELLED instead.
 */
/** A PG Promotion row that carries trade-activity fields (T2.1); without them it is a legacy promotion. */
const isActivityRow = (row: KfRow): boolean => text(row.Stage_Code) !== null || refId(row.Activity_Type) !== null || refId(row.Legal_Entity) !== null;
export function isRetiredLegacy(row: KfRow): boolean {
  if (isActivityRow(row)) return false;
  if ((text(row.Promotion_Title) ?? "").startsWith(RETIRED_MARK)) return true;
  const notes: unknown[] = Array.isArray(row._note) ? row._note : [];
  return (
    processState(row).state === "rejected" &&
    notes.some((n) => typeof n === "object" && n !== null && String((n as { Type?: unknown }).Type ?? "").toLowerCase() === "reject" && String((n as { Note?: unknown }).Note ?? "").includes(RETIRED_MARK))
  );
}

interface LeftOut {
  out: Set<string>;
  /**
   * Legacy promotion rows replaced by a trade activity with the same business id: old item id → the activity's item id;
   * and a child row of such a row that the activity also has a row for (same business id): old row → the activity's row.
   */
  aliases: Map<string, string>;
  /** One line per open child item of a retired legacy row (check-v2 #31). */
  notes: string[];
}

/**
 * Item ids of the left-out rows, parents first (the flows are read in FLOW_KEYS order: masters, then records).
 * `includeTest` keeps the [TEST] rows (the kf:contract run reads its own records back); retired rows always go.
 *
 * Legacy promotions (no trade-activity fields) are left out when retired, or when a trade activity with the same business id
 * exists (the phase reseed creates a new item: a rejected or completed legacy item cannot be moved onto the new graph).
 * Such a row is aliased to the activity, so its children (lines, readiness, visits, evidence, claims) resolve to the
 * activity instead of being lost; a retired row with no replacement takes its children with it.
 */
/** A PG Claim row that carries the PG Deduction fields (rebase T3.1); without them it is a legacy claim. */
export const isDeductionRow = (row: KfRow): boolean => text(row.Intake_Channel) !== null || text(row.Statement_Reference) !== null;
/** A legacy claim the retire procedure ended (D53): rejected with a "[RETIRED]" note, or titled "[RETIRED] …". */
export function isRetiredLegacyClaim(row: KfRow): boolean {
  if (isDeductionRow(row)) return false;
  if ((text(row.Claim_Title) ?? "").startsWith(RETIRED_MARK)) return true;
  const notes: unknown[] = Array.isArray(row._note) ? row._note : [];
  return processState(row).state === "rejected" && notes.some((n) => typeof n === "object" && n !== null && String((n as { Type?: unknown }).Type ?? "").toLowerCase() === "reject" && String((n as { Note?: unknown }).Note ?? "").includes(RETIRED_MARK));
}

function leftOut(raw: RawFlows, includeTest: boolean, keepRetiredLegacyClaims = false): LeftOut {
  const out = new Set<string>();
  const aliases = new Map<string, string>();
  const notes: string[] = [];
  const promotions = raw.promotion ?? [];
  const keyOf = (row: KfRow) => text(row[FLOWS.promotion.businessKey]);
  const activityByKey = new Map<string, string>();
  for (const row of promotions) {
    const key = keyOf(row);
    if (key !== null && isActivityRow(row) && !isRetired("promotion", row) && (includeTest || !isTestRow("promotion", row)) && !activityByKey.has(key)) activityByKey.set(key, row._id);
  }
  const retiredLegacy = new Set<string>();
  for (const row of promotions) {
    if (isActivityRow(row)) continue;
    const key = keyOf(row);
    const replacement = key === null ? undefined : activityByKey.get(key);
    if (isRetiredLegacy(row) || replacement !== undefined) {
      out.add(row._id);
      retiredLegacy.add(row._id);
      if (replacement !== undefined) aliases.set(row._id, replacement);
    }
  }
  // D53 (the D50 pattern for claims): a legacy PG Claim row replaced by a deduction with the same business id is left out
  // and aliased to it, so its claim lines, documents, settlements, match results and dispute cards follow the deduction; a
  // retired legacy claim with no deduction yet takes its children with it (kf:rebase seed-s3 reads them while it replaces it).
  const deductionByKey = new Map<string, string>();
  for (const row of raw.claim ?? []) {
    const key = text(row[FLOWS.claim.businessKey]);
    if (key !== null && isDeductionRow(row) && !isRetired("claim", row) && (includeTest || !isTestRow("claim", row)) && !deductionByKey.has(key)) deductionByKey.set(key, row._id);
  }
  for (const row of raw.claim ?? []) {
    if (isDeductionRow(row)) continue;
    const key = text(row[FLOWS.claim.businessKey]);
    const replacement = key === null ? undefined : deductionByKey.get(key);
    if (replacement !== undefined || (isRetiredLegacyClaim(row) && !keepRetiredLegacyClaims)) {
      out.add(row._id);
      if (replacement !== undefined) aliases.set(row._id, replacement);
    }
  }
  // A child row on a replaced legacy item gives way to the activity's own row with the same business id. The reseed
  // creates fresh rows when the old ones were out of the world with their parent (a re-titled draft, live 5 Oct: the
  // lines of PRM-2026-0172, -0174 and PRM-2027-0007); anything still pointing at the old row reads the new one.
  const onReplaced = (row: KfRow) => Object.entries(row).some(([k, v]) => !k.startsWith("_") && refId(v) !== null && aliases.has(refId(v) as string));
  for (const flow of Object.keys(FLOWS) as FlowKey[]) {
    if (flow === "promotion" || flow === "person" || aliases.size === 0) continue;
    const own = new Map<string, string>();
    for (const row of raw[flow] ?? []) {
      const id = onReplaced(row) ? null : businessIdOf(flow, row);
      if (id !== null && !own.has(id)) own.set(id, row._id);
    }
    for (const row of raw[flow] ?? []) {
      const id = onReplaced(row) ? businessIdOf(flow, row) : null;
      const mine = id === null ? undefined : own.get(id);
      if (mine === undefined) continue;
      out.add(row._id);
      aliases.set(row._id, mine);
    }
  }
  const dead = (id: string) => out.has(id) && !aliases.has(id);
  const pointsAtOut = (row: KfRow) => Object.entries(row).some(([k, v]) => !k.startsWith("_") && ((refId(v) !== null && dead(refId(v) as string)) || (k === "Record_Id" && typeof v === "string" && dead(v))));
  // Until nothing more is left out: a row may point at one read later (an AI output's Record_Id names a dispute card
  // on a [TEST] claim, and AI outputs are read before disputes). Live, 26 Sep: the kf:contract letters AI-N-0001/0002.
  for (let grew = true; grew; ) {
    grew = false;
    for (const flow of Object.keys(FLOWS) as FlowKey[])
      for (const row of raw[flow] ?? [])
        if (!out.has(row._id) && (isRetired(flow, row) || (!includeTest && isTestRow(flow, row)) || pointsAtOut(row))) {
          out.add(row._id);
          grew = true;
        }
  }
  // check-v2 #31: open child process items of a retired legacy row are named, whether they follow the activity or go.
  for (const flow of Object.keys(FLOWS) as FlowKey[]) {
    if (flow === "promotion" || FLOWS[flow].family !== "process") continue;
    for (const row of raw[flow] ?? []) {
      const parent = Object.entries(row).map(([k, v]) => (k.startsWith("_") ? null : refId(v))).find((id): id is string => id !== null && retiredLegacy.has(id));
      const state = processState(row).state;
      if (parent === undefined || (state !== "inprogress" && state !== "draft")) continue;
      const who = text(row[FLOWS[flow].businessKey]) ?? row._id;
      const legacy = promotions.find((x) => x._id === parent);
      notes.push(
        aliases.has(parent)
          ? `${FLOWS[flow].name} ${who} is open on the retired legacy promotion ${legacy === undefined ? parent : (keyOf(legacy) ?? parent)}; it now reads under the trade activity with the same id`
          : `${FLOWS[flow].name} ${who} is open on the retired legacy promotion ${legacy === undefined ? parent : (keyOf(legacy) ?? parent)}, which has no trade activity; it is left out of the world (close it in Kissflow)`
      );
    }
  }
  return { out, aliases, notes };
}

export function inverse(raw: RawFlows, opts: { includeTest?: boolean; keepRetiredLegacyClaims?: boolean } = {}): InverseResult {
  const seen = new Set<string>();
  const warnings: string[] = [];
  /** One line per distinct problem, capped: a flow read before its masters must not flood the page. */
  const warn = (s: string) => {
    if (seen.has(s)) return;
    seen.add(s);
    if (warnings.length < 200) warnings.push(s);
    else if (warnings.length === 200) warnings.push("… more warnings not shown");
  };
  const { out: excluded, aliases, notes: retiredNotes } = leftOut(raw, opts.includeTest === true, opts.keepRetiredLegacyClaims === true);
  for (const n of retiredNotes) warn(n);
  const rows = (flow: FlowKey): KfRow[] => (raw[flow] ?? []).filter((r) => !excluded.has(r._id));
  const w = EMPTY_WORLD();

  // ── pass 1: business ids for every row, and the id map ────────────────────────────────────────────────────────
  const ids: KfIdMap = { byBusinessId: Object.fromEntries(Object.keys(FLOWS).map((k) => [k, new Map()])) as KfIdMap["byBusinessId"], byItemId: new Map(), activityInstance: new Map(), statusIds: new Map() };
  const takenPeople = new Set<string>();
  const bizRows = new Map<FlowKey, Array<{ id: string; row: KfRow }>>();
  for (const flow of Object.keys(FLOWS) as FlowKey[]) {
    const list: Array<{ id: string; row: KfRow }> = [];
    for (const row of rows(flow)) {
      let id: string | null;
      if (flow === "person") {
        const name = text(row.Person_Name);
        id = name === null ? null : personIdFor(name, takenPeople);
        if (id !== null) takenPeople.add(id);
      } else id = businessIdOf(flow, row);
      if (id === null) {
        warn(`${FLOWS[flow].name}: item ${row._id} has no ${FLOWS[flow].businessKey}; skipped`);
        continue;
      }
      // PG ERP Invoice holds one row per invoice line; PG Policy / AI Settings are key-value rows: all share an id map.
      if (!ids.byBusinessId[flow].has(id)) ids.byBusinessId[flow].set(id, row._id);
      else if (flow !== "erpInvoice" && flow !== "authorityMatrix") warn(`${FLOWS[flow].name}: ${id} appears more than once in Kissflow; the first is used`);
      ids.byItemId.set(row._id, { flow, id });
      const aiid = text(row._activity_instance_id);
      if (aiid !== null) ids.activityInstance.set(row._id, aiid);
      const statusName = text(row._status_name), statusId = text(row._status_id);
      if (FLOWS[flow].family === "case" && statusName !== null && statusId !== null) ids.statusIds.set(statusName, statusId);
      list.push({ id, row });
    }
    bizRows.set(flow, list);
  }
  // A legacy promotion replaced by a trade activity reads as that activity wherever a child still points at it.
  for (const [legacy, activity] of aliases) {
    const hit = ids.byItemId.get(activity);
    if (hit !== undefined) ids.byItemId.set(legacy, hit);
  }
  const all = (flow: FlowKey) => bizRows.get(flow) ?? [];
  /** A Reference field → the target's business id (null when blank or not loaded). */
  const ref = (v: unknown, flow: FlowKey, quiet = false): string | null => {
    const kfId = refId(v);
    if (kfId === null) return null;
    const hit = ids.byItemId.get(kfId);
    if (hit === undefined || hit.flow !== flow) {
      if (!quiet) warn(`${FLOWS[flow].name}: a reference to item ${kfId} did not resolve (not in Kissflow, or not loaded)`);
      return null;
    }
    return hit.id;
  };

  /** A rebase field (T1.1) is left out when Kissflow has no value, so the engines' defaults apply to rows seeded before it. */
  const opt = <K extends string, T>(k: K, v: T | null): { [P in K]?: T } => (v === null ? {} : ({ [k]: v } as { [P in K]: T }));
  // ── people first: masters name them ──────────────────────────────────────────────────────────────────────────
  for (const { id, row } of all("person")) {
    const orgKind = inv.orgType(row.Org_Type) ?? "distributor";
    const role = inv.persona(row.Persona);
    if (role === null) warn(`PG Person ${id}: persona "${text(row.Persona)}" is not a known role`);
    w.people.push({
      id, name: text(row.Person_Name) ?? id, role: role ?? "executive", title: text(row.Job_Title) ?? "", orgKind,
      orgId: orgKind === "principal" ? ref(row.Principal, "principal") : orgKind === "retail" ? ref(row.Retail_Partner, "retailPartner") : null,
      approverLevel: ((num(row.Authority_Level_Code) ?? 0) as Person["approverLevel"]),
      ...opt("status", inv.c_personStatus(row.Person_Status)), ...opt("contactRole", inv.c_contactRole(row.Contact_Role)), ...opt("kissflowUserId", text(row.Kissflow_User_Id))
    });
  }
  const personByName = new Map(w.people.map((p) => [p.name, p.id]));
  const person = (name: unknown, what: string): string => {
    const n = text(name);
    if (n === null) return "";
    const id = personByName.get(n);
    if (id === undefined) warn(`${what}: no PG Person named "${n}"`);
    return id ?? "";
  };
  const firstOfRole = (role: Person["role"]) => w.people.find((p) => p.role === role)?.id ?? "";
  /** "Budget Guardian" → an agent actor; a person's name → a human actor. */
  const actorByName = (name: unknown, what: string): Actor => {
    const agent = inv.agent(name);
    return agent !== null ? { kind: "agent", agent } : { kind: "human", personId: person(name, what) };
  };

  // ── masters ───────────────────────────────────────────────────────────────────────────────────────────────────
  for (const { id, row } of all("principal"))
    w.principals.push({
      id, name: text(row.Principal_Name) ?? id, market: text(row.Market) ?? "", contactId: person(row.Trade_Contact_Name, `principal ${id}`), reportingExpectation: text(row.Reporting_Expectations) ?? "",
      ...opt("originCountry", text(row.Origin_Country)), ...opt("workspaceAccess", bool(row.Workspace_Access)), supplierAccount: text(row.Supplier_Account), fundAccount: text(row.Fund_Account),
      ...opt("taxApplicable", bool(row.Tax_Applicable)), ...opt("checkpoint", inv.c_checkpoint(row.Checkpoint)), ...opt("claimPackCadence", inv.packCadence(row.Claim_Pack_Cadence))
    } satisfies Principal);
  const categoryByName = new Map(all("category").map(({ id, row }) => [text(row.Category_Name) ?? id, id]));
  for (const { id, row } of byOrder(all("category"), (x) => num(x.row.Sort_Order) ?? 9999)) {
    const parent = text(row.Parent_Category);
    w.categories.push({ id, name: text(row.Category_Name) ?? id, parentId: parent === null ? null : (categoryByName.get(parent) ?? parent) } satisfies Category);
  }
  for (const { id, row } of all("brand"))
    w.brands.push({
      id, name: text(row.Brand_Name) ?? id, principalId: ref(row.Principal, "principal") ?? "", categoryId: ref(row.Category, "category") ?? "", ...(bool(row.Is_Delisted) === true ? { delisted: true } : {}),
      ...opt("taxClass", text(row.Tax_Class))
    } satisfies Brand);
  for (const { id, row } of all("sku"))
    w.skus.push({
      id, code: id, barcode: text(row.Barcode) ?? "", name: text(row.SKU_Name) ?? id, brandId: ref(row.Brand, "brand") ?? "", categoryId: ref(row.Category, "category") ?? "", uom: "case",
      unitsPerCase: num(row.Units_Per_Case) ?? 1, listPrice: aed(row.List_Price) ?? 0, unitCost: aed(row.Unit_Cost) ?? 0, ...opt("taxClassByCountry", json<Record<string, string>>(row.Tax_Class_By_Country))
    } satisfies Sku);
  for (const { id, row } of all("retailPartner"))
    w.retailPartners.push({
      id, name: text(row.Retail_Partner_Name) ?? id, group: text(row.Retail_Group) ?? "", format: inv.channel(row.Banner_Format) ?? "supermarket", claimFormat: inv.claimFormat(row.Claim_Format) ?? "pdf_deduction_note",
      tier: inv.accountTier(row.Account_Tier) ?? "standard", contactId: person(row.Claims_Contact_Name, `partner ${id}`),
      ...opt("legalEntityId", ref(row.Legal_Entity, "legalEntity")), ...opt("salesUnitId", ref(row.Sales_Unit, "salesUnit")), ...opt("customerGroup", inv.c_customerGroup(row.Customer_Group)),
      ...opt("outletClass", inv.c_outletClass(row.Outlet_Class)), chainCode: text(row.Chain_Code), settlementAccount: text(row.Settlement_Account), ...opt("originCountry", text(row.Origin_Country)),
      ...opt("engagement", inv.c_engagement(row.Engagement_Mode))
    } satisfies RetailPartner);
  for (const { id, row } of all("store"))
    w.stores.push({
      id, partnerId: ref(row.Retail_Partner, "retailPartner") ?? "", name: text(row.Store_Name) ?? id, city: text(row.City) ?? "", lat: num(row.Latitude) ?? 0, lng: num(row.Longitude) ?? 0,
      channel: inv.channel(row.Channel) ?? "supermarket", tier: ((text(row.Store_Tier) ?? "C") as Store["tier"])
    } satisfies Store);
  for (const { id, row } of all("mechanic")) {
    const desc = text(row.Claim_Calc_Description) ?? "";
    const m = /^([\s\S]*) \(qty unit: (.*); proof: (\w+)\)$/.exec(desc);
    const formula = inv.calcRule(row.Claim_Calc_Rule);
    if (formula === null) warn(`PG Mechanic ${id}: claim rule "${text(row.Claim_Calc_Rule)}" is not known`);
    w.mechanics.push({
      id, name: text(row.Mechanic_Name) ?? id, shortName: text(row.Short_Name) ?? text(row.Mechanic_Name) ?? id,
      claimRule: { formula: formula ?? "fixed_fee", description: m?.[1] ?? desc, qtyUnit: m?.[2] ?? "", tolerancePct: pct(row.Tolerance_Pct) ?? 0, evidence: ((m?.[3] ?? (bool(row.Requires_Photo_Evidence) ? "photo" : "document")) as Mechanic["claimRule"]["evidence"]) }
    } satisfies Mechanic);
  }
  const mechanicByName = new Map(w.mechanics.map((m) => [m.name, m.id]));
  for (const { id, row } of all("seasonalWindow")) {
    const name = text(row.Window_Name) ?? id;
    const kind: SeasonalWindow["kind"] = /ramadan|eid/i.test(name) ? "religious" : /national day/i.test(name) ? "national" : /school/i.test(name) ? "school" : /festival|sale|shopping/i.test(name) ? "retail" : "season";
    w.seasonalWindows.push({ id, name, kind, start: date(row.Window_Start) ?? "", end: date(row.Window_End) ?? "", approximate: bool(row.Dates_Estimated) ?? false } satisfies SeasonalWindow);
  }
  w.seasonalWindows = byOrder(w.seasonalWindows, (x) => x.start);

  // Authority matrix: one Kissflow row per (mechanic × tier) of a rule, regrouped by the rule id that leads Rule_Name.
  const rules = new Map<string, KfRow[]>();
  // Rows with a Preset are approval rules (rebase T1.3), read below with the configuration.
  for (const { id, row } of all("authorityMatrix")) if (text(row.Preset) === null) rules.set(id, [...(rules.get(id) ?? []), row]);
  const ruleOrder: Array<[number, AuthorityRule]> = [];
  for (const [id, group] of rules) {
    const first = group[0] as KfRow;
    const label = (text(first.Rule_Name) ?? "").split(" · ").slice(1).join(" · ").replace(/ \[[^\]]*\]$/, "");
    const notes = /steps (.+?); mechanics (.+?); tiers (.+?)\.$/.exec(text(first.Rule_Notes) ?? "");
    const list = (s: string | undefined) => (s === undefined || s === "any" ? [] : s.split(",").map((x) => x.trim()).filter(Boolean));
    const mechanicIds = notes !== null ? list(notes[2]) : [...new Set(group.map((r) => ref(r.Mechanic, "mechanic")).filter((x): x is string => x !== null))];
    const tiers = notes !== null ? list(notes[3]) : [...new Set(group.map((r) => inv.accountTier(r.Account_Tier)).filter((x) => x !== null))];
    const steps = notes !== null ? list(notes[1].replace(/ \+ /g, ",")) : num(first.Authority_Step_Required) === 1 ? ["funds", "authority"] : ["funds"];
    const maxAmount = aed(first.Max_Amount);
    ruleOrder.push([
      num(first.Rule_Order) ?? 999,
      { id, minAmount: aed(first.Min_Amount) ?? 0, maxAmount, mechanicIds, partnerTiers: tiers as AuthorityRule["partnerTiers"], steps: steps as AuthorityRule["steps"], approverLevel: ((num(first.Required_Authority_Level_Code) ?? 0) as AuthorityRule["approverLevel"]), label }
    ]);
  }
  w.authorityRules = ruleOrder.sort((a, b) => a[0] - b[0]).map(([, r]) => r);

  // PG Policy: the tolerance record (policy.*) and the agent policies (agent.<agent>.<value>) as key/value rows.
  const seedRecord = (row: KfRow, field: string) => /Seed record (\S+?)\.(?:\s|$)/.exec(text(row[field]) ?? "")?.[1] ?? null;
  const policyRows = all("policy").filter(({ id }) => id.startsWith("policy."));
  if (policyRows.length > 0) {
    const values = new Map(policyRows.map(({ id, row }) => [id.slice("policy.".length), num(row.Numeric_Value)]));
    const missing = POLICY_FIELDS.filter((k) => values.get(k) === null || values.get(k) === undefined);
    if (missing.length > 0) warn(`PG Policy is missing ${missing.map((k) => `policy.${k}`).join(", ")}; the tolerance policy is not loaded`);
    else w.policies.push({ id: seedRecord(policyRows[0]!.row, "Policy_Description") ?? "policy-default", ...(Object.fromEntries(POLICY_FIELDS.map((k) => [k, values.get(k) as number])) as Omit<Policy, "id">) } satisfies Policy);
  }
  const agentPolicy = new Map<AgentKey, AgentPolicy>();
  for (const { id, row } of all("policy")) {
    const m = /^agent\.([a-z_]+)\.(.+)$/.exec(id);
    if (m === null) continue;
    const agent = m[1] as AgentKey;
    if (!AGENT_KEYS.includes(agent)) {
      warn(`PG Policy ${id}: unknown agent`);
      continue;
    }
    const ap = agentPolicy.get(agent) ?? { id: seedRecord(row, "Policy_Description") ?? `ap-${agent.replace(/_/g, "-")}`, agent, enabled: bool(row.Is_Enabled) ?? true, values: {} };
    ap.values[m[2] as string] = num(row.Numeric_Value) ?? 0;
    agentPolicy.set(agent, ap);
  }
  w.agentPolicies = AGENT_KEYS.flatMap((k) => (agentPolicy.has(k) ? [agentPolicy.get(k) as AgentPolicy] : []));

  const settingRows = all("aiSettings");
  if (settingRows.length > 0) {
    const get = (k: string) => settingRows.find((x) => x.id === k)?.row;
    const features: Record<string, boolean> = {};
    for (const { id, row } of settingRows) if (id.startsWith("feature.")) features[id.slice("feature.".length)] = bool(row.Is_Enabled) ?? false;
    const keyStatus = text(get("key_status")?.Setting_Value);
    w.aiSettings.push({
      id: seedRecord(settingRows[0]!.row, "Setting_Notes") ?? "ai-settings", model: text(get("model")?.Setting_Value) ?? "", liveModel: text(get("live_model")?.Setting_Value) ?? "",
      keyStatus: keyStatus === "configured" ? "configured" : "not_configured", dailyCallCap: num(get("daily_call_cap")?.Numeric_Value) ?? 0, features
    } satisfies AiSettings);
  }

  // ── configuration (rebase T1.3; runs/promotion-governance/CONFIG-FLOWS.md) ───────────────────────────────────
  // Kissflow's own order is kept (creation order, as seeded). A list value the reader does not know is reported and
  // read as the field's stated default; blanks read as null where the World allows it.
  const sel = <T>(decode: (v: unknown) => T | null, v: unknown, what: string): T | null => {
    const out = decode(v);
    if (out === null && text(v) !== null) warn(`${what}: "${text(v)}" is not a known list item`);
    return out;
  };
  const cstatus = (row: KfRow, what: string): ConfigStatus => sel(inv.c_configStatus, row.Config_Status, what) ?? "active";
  for (const { id, row } of all("legalEntity"))
    w.legalEntities.push({ id, code: text(row.Entity_Code) ?? "", name: afterLead(row.Entity_Name), country: text(row.Country) ?? "", currency: text(row.Currency_Code) ?? "", defaultTaxClass: text(row.Default_Tax_Class) ?? "", status: cstatus(row, `PG Legal Entity ${id}`) });
  for (const { id, row } of all("salesUnit"))
    w.salesUnits.push({ id, code: text(row.Unit_Code) ?? "", name: afterLead(row.Unit_Name), unitType: sel(inv.c_unitType, row.Unit_Type, `PG Sales Unit ${id}`), legalEntityId: ref(row.Legal_Entity, "legalEntity") ?? "", status: cstatus(row, `PG Sales Unit ${id}`) });
  for (const { id, row } of all("activityType")) {
    const what = `PG Activity Type ${id}`;
    w.activityTypes.push({
      id, code: text(row.Type_Code) ?? "", activityClass: sel(inv.c_activityClass, row.Activity_Class, what) ?? "promotion", name: afterLead(row.Type_Name), postingClass: sel(inv.c_postingClass, row.Posting_Class, what) ?? "discount",
      proofRule: sel(inv.c_proofRule, row.Proof_Rule, what) ?? "document", optionalSteps: multi(row.Optional_Steps).map((x) => sel(inv.c_optionalStep, x, what)).filter((x) => x !== null), status: cstatus(row, what), notes: text(row.Type_Notes) ?? ""
    });
  }
  /**
   * A required effective-from left blank by a native edit: read as open from the start (with a warning) rather than as
   * "", which never matches and would quietly drop the rule or row from routing.
   */
  const effectiveFrom = (v: unknown, what: string): string => {
    const d = date(v);
    if (d !== null) return d;
    warn(`${what}: no effective-from date; read as in effect from the start`);
    return OPEN_START;
  };
  for (const { id, row } of all("authorityMatrix")) {
    if (text(row.Preset) === null) continue;
    const what = `PG Authority Matrix approval rule ${id}`;
    const mode = (v: unknown): LevelMode => sel(inv.c_levelMode, v, what) ?? "off";
    const min = aed(row.Min_Amount);
    w.approvalRules.push({
      id, name: afterLead(row.Rule_Name), preset: sel(inv.c_preset, row.Preset, what) ?? "custom", process: sel(inv.c_ruleProcess, row.Rule_Process, what) ?? "activity", order: num(row.Rule_Order) ?? 0,
      cofundingMin: num(row.Cofunding_Min) ?? 0, cofundingMax: num(row.Cofunding_Max) ?? 100, principalWorkspace: sel(inv.c_workspace, row.Principal_Workspace, what) ?? "any",
      // Min_Amount is required on the live field: 0 stands for no floor.
      amountMin: min === null || min === 0 ? null : min, amountMax: aed(row.Max_Amount), utilisationMin: num(row.Utilisation_Min), activityTypeId: ref(row.Activity_Type, "activityType"),
      customerGroup: sel(inv.c_customerGroup, row.Customer_Group, what), accountTier: sel(inv.accountTier, row.Account_Tier, what),
      levelModes: [mode(row.L1_Mode), mode(row.L2_Mode), mode(row.L3_Mode), mode(row.L4_Mode)], fundsMode: sel(inv.c_fundsMode, row.Funds_Mode, what) ?? "off",
      principalMode: sel(inv.c_principalMode, row.Principal_Mode, what) ?? "off", effectiveFrom: effectiveFrom(row.Effective_From, what), effectiveTo: date(row.Effective_To), status: bool(row.Is_Active) === false ? "retired" : "active",
      notes: text(row.Rule_Notes) ?? ""
    } satisfies ApprovalRule);
  }
  for (const { id, row } of all("approverDirectory")) {
    const what = `PG Approver Directory ${id}`;
    const position = sel(inv.c_position, row.Position, what);
    if (position === null) warn(`${what}: no position; skipped`);
    else
      w.approverDirectory.push({
        id, key: text(row.Directory_Key) ?? id, processScope: sel(inv.c_directoryScope, row.Process_Scope, what) ?? "all", position, roleType: sel(inv.c_directoryRoleType, row.Role_Type, what) ?? "primary",
        personId: ref(row.Person, "person") ?? "", legalEntityId: ref(row.Legal_Entity, "legalEntity"), salesUnitId: ref(row.Sales_Unit, "salesUnit"), principalId: ref(row.Principal, "principal"),
        customerGroup: sel(inv.c_customerGroup, row.Customer_Group, what), outletClass: sel(inv.c_outletClass, row.Outlet_Class, what), customerChain: text(row.Customer_Chain),
        customerAccountId: ref(row.Customer_Account, "retailPartner"), priority: num(row.Priority_Rank) ?? 100, effectiveFrom: effectiveFrom(row.Effective_From, what), effectiveTo: date(row.Effective_To), status: cstatus(row, what),
        source: sel(inv.c_directorySource, row.Source, what) ?? "manual", notes: text(row.Notes) ?? ""
      } satisfies DirectoryRow);
  }
  for (const { id, row } of all("delegation")) {
    const what = `PG Delegation ${id}`;
    w.delegations.push({
      id, fromPersonId: ref(row.From_Person, "person") ?? "", toPersonId: ref(row.To_Person, "person") ?? "", kind: sel(inv.c_delegationKind, row.Kind, what) ?? "cover", position: sel(inv.c_position, row.Position_Filter, what),
      salesUnitId: ref(row.Sales_Unit_Filter, "salesUnit"), startDate: date(row.Start_Date) ?? "", endDate: date(row.End_Date), reassignOpenTasks: bool(row.Reassign_Open_Tasks) ?? false,
      status: sel(inv.c_delegationStatus, row.Delegation_Status, what) ?? "planned", appliedOn: date(row.Applied_On), revertedOn: date(row.Reverted_On), log: json<World["delegations"][number]["log"]>(row.Log_JSON) ?? []
    });
  }
  for (const { id, row } of all("notificationRule")) {
    const what = `PG Notification Rule ${id}`;
    w.notificationRules.push({
      id, code: text(row.Rule_Code) ?? id, event: sel(inv.c_notificationEvent, row.Event, what) ?? "submitted", recipients: json<World["notificationRules"][number]["recipients"]>(row.Recipients_JSON) ?? [],
      channel: sel(inv.c_notificationChannel, row.Channel, what) ?? "in_app", subjectEn: text(row.Subject_EN) ?? "", bodyEn: text(row.Body_EN) ?? "", subjectAr: text(row.Subject_AR) ?? "", bodyAr: text(row.Body_AR) ?? "",
      daysOffset: num(row.Days_Offset) ?? 0, active: bool(row.Is_Active) ?? true
    });
  }
  for (const { id, row } of all("notificationLog")) {
    const what = `PG Notification Log ${id}`;
    w.notificationLog.push({
      id, ruleId: ref(row.Notification_Rule, "notificationRule"), event: sel(inv.c_notificationEvent, row.Event, what) ?? "submitted", recipientPersonId: ref(row.Recipient_Person, "person"), recipientLabel: text(row.Recipient_Label) ?? "",
      channel: sel(inv.c_notificationChannel, row.Channel, what) ?? "in_app", subject: afterLead(row.Log_Subject), body: text(row.Body) ?? "", record: { flow: text(row.Record_Flow) ?? "", id: text(row.Record_Id) ?? "" },
      at: dateTime(row.Sent_At) ?? "", status: sel(inv.c_notificationStatus, row.Delivery_Status, what) ?? "queued"
    });
  }
  for (const { id, row } of all("stageMap")) {
    const what = `PG Stage Map ${id}`;
    const level = num(row.Approval_Level);
    w.stageMap.push({
      id, process: sel(inv.c_stageProcess, row.Stage_Process, what) ?? "activity", stageCode: text(row.Stage_Code) ?? "", nativeStepId: text(row.Native_Step_Id), nativeStepName: text(row.Native_Step_Name),
      label: text(row.Stage_Label) ?? "", spineStage: sel(inv.c_spineStage, row.Spine_Stage, what) ?? "request", approvalLevel: level === 1 || level === 2 || level === 3 || level === 4 ? (level as ApprovalLevel) : null,
      position: sel(inv.c_position, row.Position, what), overdueTwinOf: text(row.Overdue_Twin_Of), erpStatus: text(row.ERP_Status), erpSendBackStatus: text(row.ERP_SendBack_Status), erpCancelStatus: text(row.ERP_Cancel_Status),
      cancelPhase: sel(inv.c_cancelPhase, row.Cancel_Phase, what), openClosed: sel(inv.c_openClosed, row.Open_Closed, what) ?? "open", sortOrder: num(row.Sort_Order) ?? 0, status: cstatus(row, what)
    } satisfies StageMapRow);
  }
  for (const { id, row } of all("taxClass"))
    w.taxClasses.push({
      id, classCode: text(row.Class_Code) ?? "", name: afterLead(row.Tax_Class_Name), country: text(row.Country) ?? "", kind: sel(inv.c_taxKind, row.Tax_Kind, `PG Tax Class ${id}`) ?? "standard", ratePct: num(row.Rate_Pct) ?? 0,
      taxCode: text(row.Tax_Code) ?? "", status: cstatus(row, `PG Tax Class ${id}`)
    });
  for (const { id, row } of all("glAccount"))
    w.glAccounts.push({
      id, component: sel(inv.c_glComponent, row.Component, `PG GL Account ${id}`) ?? "distributor_share", name: afterLead(row.GL_Name), account: text(row.Account_No) ?? "", documentType: text(row.Document_Type) ?? "",
      postingKey: text(row.Posting_Key) ?? "", taxCode: text(row.Tax_Code) ?? "", status: cstatus(row, `PG GL Account ${id}`)
    });
  for (const { id, row } of all("postingRule")) {
    const what = `PG Posting Rule ${id}`;
    const kind = sel(inv.c_postingRuleKind, row.Rule_Kind, what) ?? "recovery";
    // A switch the rule's kind does not use stays blank (null); Kissflow may answer false for a Boolean never set.
    const used = (v: unknown, k: PostingRule["kind"]) => (kind === k ? bool(v) : bool(v) === true ? true : null);
    w.postingRules.push({
      id, kind, principalOrigin: sel(inv.c_principalOrigin, row.Principal_Origin, what), postingClass: sel(inv.c_postingClass, row.Posting_Class, what), fundCheck: sel(inv.c_fundCheck, row.Fund_Check, what),
      entityCountry: text(row.Entity_Country), customerCountry: text(row.Customer_Country), method: sel(inv.c_recoveryMethod, row.Recovery_Method, what), documentType: text(row.Document_Type), postingKey: text(row.Posting_Key),
      debitNoteRequired: used(row.Debit_Note_Required, "recovery"), taxCode: text(row.Tax_Code), taxCalculated: used(row.Tax_Calculated, "principal_tax"), status: cstatus(row, what), notes: text(row.Rule_Notes) ?? ""
    } satisfies PostingRule);
  }
  for (const { id, row } of all("principalMargin"))
    w.principalMargins.push({
      id, principalId: ref(row.Principal, "principal") ?? "", activityClass: sel(inv.c_activityClass, row.Activity_Class, `PG Principal Margin ${id}`), activityTypeId: ref(row.Activity_Type, "activityType"),
      marginPct: num(row.Margin_Pct) ?? 0, status: cstatus(row, `PG Principal Margin ${id}`)
    });
  for (const { id, row } of all("disputeRoute")) {
    const what = `PG Dispute Route ${id}`;
    w.disputeRoutes.push({
      id, reason: sel(inv.c_disputeReason, row.Reason, what) ?? "not_in_plan", label: afterLead(row.Route_Name), category: sel(inv.c_disputeCategory, row.Dispute_Category, what) ?? "other",
      counterparty: sel(inv.c_counterparty, row.Counterparty, what) ?? "both", routeTo: sel(inv.c_routeTo, row.Route_To, what) ?? "finance", requiresExtraApproval: bool(row.Requires_Extra_Approval) ?? false,
      slaDays: num(row.SLA_Days) ?? 10, active: bool(row.Is_Active) ?? true
    });
  }
  // Policy keys (§3.6) share PG Policy with the tolerance and agent rows: a row whose key is a configuration key.
  for (const { row } of all("policy")) {
    const key = text(row.Policy_Key);
    if (key === null || !(key in CONFIG_POLICY_DEFAULTS)) continue;
    const k = key as PolicyKey;
    const stored = json<PolicySetting["value"]>(row.Value_JSON);
    if (stored === null) warn(`PG Policy ${key}: no readable Value_JSON; the default applies`);
    // A key fixed in code keeps its shipped value whatever the row says (a native edit cannot unlock or flip it).
    const fixed = LOCKED_POLICY_KEYS.has(k) && stored !== null && JSON.stringify(stored) !== JSON.stringify(CONFIG_POLICY_DEFAULTS[k]);
    if (fixed) warn(`PG Policy ${key}: fixed in code; the stored value is ignored`);
    const value = fixed ? null : stored;
    w.policySettings.push({
      id: CONFIG_ID_FROM_KEY.policySettings(k), key: k, value: value ?? CONFIG_POLICY_DEFAULTS[k], label: text(row.Policy_Name) ?? k, group: sel(inv.c_policyGroup, row.Policy_Group, `PG Policy ${key}`) ?? "routing",
      unit: text(row.Value_Unit), assumption: bool(row.Is_Assumption) ?? false, locked: LOCKED_POLICY_KEYS.has(k) || (bool(row.Is_Locked) ?? false), note: text(row.Policy_Description) ?? ""
    });
  }

  // ── money ─────────────────────────────────────────────────────────────────────────────────────────────────────
  for (const { id, row } of all("tradeBudget")) w.tradeBudgets.push({ id, principalId: ref(row.Principal, "principal") ?? "", fiscalYear: text(row.Fiscal_Year) ?? "", amount: aed(row.Budget_Amount) ?? 0 } satisfies TradeBudget);
  const principalContact = (principalId: string | null) => w.principals.find((p) => p.id === principalId)?.contactId ?? null;
  /** GATE-13: a Requested envelope row stands for a pending New Envelope request; the UI world holds it only once approved. */
  const requestedEnvelopes = new Set<string>();
  for (const { id, row } of all("supportEnvelope")) {
    const status = inv.envelopeStatus(row.Envelope_Status) ?? "approved";
    if (status === "requested") {
      requestedEnvelopes.add(id);
      continue;
    }
    const principalId = ref(row.Principal, "principal") ?? "";
    const approvedAt = date(row.Principal_Approved_On);
    w.supportEnvelopes.push({
      id, name: text(row.Envelope_Title) ?? id, principalId, brandIds: codes(row.Brand_Codes), categoryIds: codes(row.Categories_Covered).map((n) => categoryByName.get(n) ?? n), tradeBudgetId: ref(row.Trade_Budget, "tradeBudget") ?? "",
      periodStart: date(row.Period_Start) ?? "", periodEnd: date(row.Period_End) ?? "", supportRatePct: pct(row.Support_Rate_Pct) ?? 0, cap: aed(row.Envelope_Cap) ?? 0, status,
      approvedById: approvedAt !== null ? principalContact(principalId) : null, approvedAt, reportingCadence: inv.cadence(row.Expected_Reporting) ?? "per_promotion"
    } satisfies SupportEnvelope);
  }

  // Activity first among the records: several UI-only fields are read from it.
  const activity: ActivityEntry[] = [];
  const activityRefs: Array<{ entry: ActivityEntry; type: string | null; number: string | null }> = [];
  for (const { id, row } of all("activityLog")) {
    const kind = inv.actorType(row.Actor_Type) ?? "human";
    const actor: Actor = kind === "agent" ? { kind: "agent", agent: inv.agent(row.Agent) ?? inv.agent(row.Actor_Name) ?? "claim_intake" } : { kind: "human", personId: person(row.Actor_Name, `activity ${id}`) };
    const entry: ActivityEntry = { id, at: dateTime(row.Occurred_At) ?? "", actor, action: text(row.Action) ?? "", recordRef: { kind: "promotion", id: "" }, summary: text(row.Detail) ?? "", note: text(row.Reason) };
    activity.push(entry);
    activityRefs.push({ entry, type: text(row.Record_Type), number: text(row.Record_Number) });
  }
  const activityFor = (number: string, action: (a: string) => boolean) =>
    byOrder(activityRefs.filter((x) => x.number === number && action(x.entry.action)).map((x) => x.entry), (e) => `${e.at} ${e.id}`);
  const firstAct = (number: string, actions: string[]) => activityFor(number, (a) => actions.includes(a))[0] ?? null;
  const lastAct = (number: string, actions: string[]) => activityFor(number, (a) => actions.includes(a)).at(-1) ?? null;
  const humanOf = (e: ActivityEntry | null) => (e !== null && e.actor.kind === "human" ? e.actor.personId : null);

  for (const { id, row } of all("envelopeRequest")) {
    const { state, step } = processState(row);
    const status: World["envelopeRequests"][number]["status"] =
      state === "rejected" || state === "withdrawn" ? "rejected" : state === "draft" || step === "Request" ? "draft" : step === "Principal Approval" ? "pending" : "approved";
    const principalId = w.principals.find((p) => p.name === text(row.Principal_Name))?.id ?? "";
    if (principalId === "") warn(`PG Envelope Request ${id}: no PG Principal named "${text(row.Principal_Name)}"`);
    const envelope = ref(row.Support_Envelope, "supportEnvelope");
    const created = firstAct(id, ["envelopeRequest.created", "envelope.requested"]);
    const submitted = lastAct(id, ["envelopeRequest.submitted", "envelope.requested"]);
    const decided = lastAct(id, ["envelopeRequest.approved", "envelopeRequest.rejected"]);
    const decidedAt = decided?.at ?? date(row.Principal_Decided_On);
    w.envelopeRequests.push({
      id, kind: inv.requestType(row.Request_Type) ?? "top_up", principalId, envelopeId: envelope !== null && !requestedEnvelopes.has(envelope) ? envelope : null, name: text(row.Request_Title) ?? id,
      amount: aed(row.Requested_Amount) ?? 0, brandIds: codes(row.Brand_Codes), periodStart: date(row.Requested_Period_Start) ?? "", periodEnd: date(row.Requested_Period_End) ?? "", objective: text(row.Justification) ?? "", status,
      requestedById: humanOf(created) ?? firstOfRole("finance"), submittedAt: status === "draft" ? null : (submitted?.at ?? null),
      decidedById: status === "approved" || status === "rejected" ? (humanOf(decided) ?? principalContact(principalId)) : null, decidedAt: status === "approved" || status === "rejected" ? decidedAt : null,
      note: text(row.Principal_Decision_Note)
    });
  }

  // ── plan ──────────────────────────────────────────────────────────────────────────────────────────────────────
  for (const { id, row } of all("promotionLine")) {
    const plannedQty = num(row.Planned_Quantity) ?? 0, plannedSpend = aed(row.Planned_Spend) ?? 0;
    let unitRate = num(row.Unit_Rate) ?? num(row.Discount_Per_Unit) ?? num(row.Unit_Cost) ?? num(row.Display_Fee) ?? num(row.Listing_Fee) ?? 0;
    // The seeding map writes rates in whole fils (0.125 → 0.13), while the planned spend is exact: when the stored rate
    // no longer multiplies out, the rate is spend ÷ quantity (it rounds back to the stored rate).
    if (plannedQty > 0 && Math.round(plannedQty * unitRate * 100) !== Math.round(plannedSpend * 100)) {
      const exact = plannedSpend / plannedQty;
      if (Math.round(exact * 100) === Math.round(unitRate * 100)) unitRate = exact;
    }
    const line: PromotionLine = {
      id, promotionId: ref(row.Promotion, "promotion") ?? "", mechanicId: ref(row.Mechanic, "mechanic") ?? "", skuId: ref(row.SKU, "sku"), storeId: ref(row.Store, "store"), plannedQty, unitRate, plannedSpend,
      targetQty: num(row.Target_Quantity), note: text(row.Line_Reason)
    };
    // PG Activity Line fields (rebase T2.1), when the row carries them.
    if (text(row.Line_Type) !== null || refId(row.Brand) !== null)
      line.tradeLine = {
        brandId: ref(row.Brand, "brand") ?? "", subCategoryId: ref(row.Sub_Category, "category"), lineType: inv.lineType(row.Line_Type) ?? "quantity", contributionAmount: aed(row.Contribution_Amount),
        taxClass: text(row.Tax_Class) ?? "", taxRatePct: num(row.Tax_Rate_Pct) ?? 0, taxAmount: aed(row.Tax_Amount) ?? 0, amountInclTax: aed(row.Amount_Incl_Tax) ?? 0, lineKpi: text(row.Line_KPI) ?? "",
        description: text(row.Line_Description), lineStatus: "active", changeRequestId: null,
        claim: {
          ...EMPTY_LINE_CLAIM, customerInvoiceNo: text(row.Customer_Invoice_No), contractNo: text(row.Contract_No), claimAmountGross: aed(row.Claim_Amount_Gross), claimBase: aed(row.Claim_Base), claimTax: aed(row.Claim_Tax),
          proofRef: text(row.Proof_Ref), proofStatus: inv.proofStatus(row.Proof_Status)
        }
      };
    w.promotionLines.push(line);
  }
  const lineNo = (l: PromotionLine) => Number(/-L(\d+)$/.exec(l.id)?.[1] ?? 9999);
  w.promotionLines = [...w.promotionLines].sort((a, b) => a.promotionId.localeCompare(b.promotionId) || lineNo(a) - lineNo(b));

  // AI outputs and the next-cycle recommendations they carry (Output_JSON on the rationale row, GATE-21).
  const aiRefs: Array<{ out: AiOutput; type: string | null; number: string | null; feature: string | null }> = [];
  for (const { id, row } of all("aiOutput")) {
    const out: AiOutput = {
      id, kind: "reallocation_note", recordRef: { kind: "promotion", id: "" }, tag: text(row.AI_Tag) === "AI + rules" ? "AI + rules" : "AI", state: inv.aiState(row.AI_State) ?? (bool(row.Is_Current) === false ? "stale" : "ready"),
      model: text(row.AI_Model) ?? "", basis: text(row.Sources) ?? "", generatedAt: dateTime(row.Generated_At) ?? "", text: text(row.Output_Text) ?? "", textAr: text(row.Output_Text_Arabic)
    };
    // A live output's provenance (Output_JSON.live + Tokens_In/Out): the card reuses it while its facts hold.
    const live = json<{ live?: { factsKey?: unknown; latencyMs?: unknown } }>(row.Output_JSON)?.live;
    if (live !== undefined && typeof live.factsKey === "string" && live.factsKey !== "") out.live = { factsKey: live.factsKey, inputTokens: num(row.Tokens_In) ?? 0, outputTokens: num(row.Tokens_Out) ?? 0, latencyMs: typeof live.latencyMs === "number" ? live.latencyMs : 0 };
    aiRefs.push({ out, type: text(row.Record_Type), number: text(row.Record_Number), feature: text(row.AI_Feature) });
    const meta = json<{ recommendation?: Omit<NextCycleRecommendation, "rationaleId"> }>(row.Output_JSON);
    const rec = meta?.recommendation;
    if (rec !== undefined) w.nextCycleRecommendations.push({ ...rec, rationaleId: id });
  }
  const recommendationFor = (promotionId: string) => w.nextCycleRecommendations.find((r) => r.createdPromotionId === promotionId) ?? null;

  const claimRows = all("claim");
  const claimLineRows = all("claimLine");
  const undecidedOnPromotion = (promotionRef: string): boolean | null => {
    const claims = claimRows.filter((c) => ref(c.row.Promotion, "promotion", true) === promotionRef && processState(c.row).state !== "rejected");
    if (claims.length === 0) return null;
    const claimKf = new Set(claims.map((c) => c.row._id));
    const lines = claimLineRows.filter((l) => claimKf.has(refId(l.row.Claim) ?? ""));
    return lines.some(({ row: l }) => (aed(l.Claimed_Amount) ?? 0) - (aed(l.Accepted_Amount) ?? 0) - (aed(l.Disputed_Amount) ?? 0) - (aed(l.Recovered_Amount) ?? 0) - (aed(l.Written_Off_Amount) ?? 0) > 0.005);
  };

  // ── the trade activity (rebase T2.1 fields) ──────────────────────────────────────────────────────────────────
  const yes = (v: unknown): boolean => text(v) === "Yes";
  /**
   * User / MultiUser values → PG Person ids. A user that is exactly one person's Kissflow_User_Id is that person; any
   * other user (the one-account demo, D30: every cast member is the presenter) stands for the persons of record who
   * have no Kissflow user of their own. Approvers who are not of record therefore show up, and re-verification catches them.
   */
  const personsFor = (users: string[], ofRecord: readonly string[]): string[] => {
    if (users.length === 0) return [];
    const out: string[] = [];
    let shared = false;
    for (const u of users) {
      const owners = w.people.filter((x) => x.kissflowUserId === u);
      if (owners.length === 1) out.push((owners[0] as Person).id);
      else shared = true;
    }
    if (shared) out.push(...ofRecord.filter((pid) => (w.people.find((x) => x.id === pid)?.kissflowUserId ?? null) === null));
    return [...new Set(out)];
  };
  const usersOf = (v: unknown): string[] => (Array.isArray(v) ? v : v === null || v === undefined || v === "" ? [] : [v]).map((x) => refId(x) ?? text(x)).filter((x): x is string => x !== null);
  const stageByStep = (step: string | null): ActivityStageCode | null => {
    if (step === null) return null;
    const row = w.stageMap.find((r) => r.process === "activity" && r.nativeStepName === step);
    return (row?.stageCode as ActivityStageCode | undefined) ?? null;
  };
  /** The stage code Kissflow's state says (the step through PG Stage Map); the Stage_Code text copy only as a last resort. */
  const activityCode = (row: KfRow, state: ReturnType<typeof processState>["state"], step: string | null): ActivityStageCode => {
    if (state === "completed") return "ACT.DONE";
    if (state === "rejected" || state === "withdrawn") return "ACT.CANCELLED";
    if (state === "draft" && (text(row.Promotion_Title) ?? "").startsWith("[RETIRED]")) return "ACT.CANCELLED";
    const code = stageByStep(step) ?? ((step !== null ? stepDef("promotion", step)?.code : undefined) as ActivityStageCode | undefined) ?? null;
    if (code !== null) return code;
    const copy = text(row.Stage_Code);
    if (copy !== null && (ACTIVITY_STAGE_CODES as readonly string[]).includes(copy)) return copy as ActivityStageCode;
    warn(`PG Promotion ${text(row.Promotion_Reference) ?? row._id}: step "${step ?? "(none)"}" is not in the stage map; read as a request`);
    return "ACT.REQ";
  };
  const hasActivityFields = isActivityRow;
  const activityFields = (id: string, row: KfRow, code: ActivityStageCode, ownerId: string, principalId: string): TradeActivityFields => {
    const what = `PG Promotion ${id}`;
    const rj = json<{ snapshot?: RoutingSnapshot; inputs?: ActivityRouting["inputs"]; routedAt?: string; trigger?: RoutingTrigger; levelNotes?: string[] }>(row.Routing_JSON);
    const routing: ActivityRouting | null =
      rj?.snapshot === undefined
        ? null
        : {
            snapshot: rj.snapshot, hash: text(row.Routing_Hash) ?? "", explanation: text(row.Routing_Explanation) ?? "", levelNotes: rj.levelNotes ?? ["", "", "", ""],
            noMatchLevels: codes(row.No_Match_Levels).map(Number).filter((n): n is ApprovalLevel => n === 1 || n === 2 || n === 3 || n === 4), fundsReview: yes(row.Funds_Review_Required),
            principalStep: yes(row.Principal_Approval_Required), inputs: rj.inputs ?? { utilisationPct: null, accountTier: null, principalWorkspace: true }, routedAt: rj.routedAt ?? "", trigger: rj.trigger ?? "submit"
          };
    const routedDay = routing?.routedAt.slice(0, 10) ?? "";
    const history = activityFor(id, () => true);
    const routedAt = history.findLastIndex((e) => e.action === "activity.submitted" || e.action === "promotion.submitted");
    /** The level a send-back returned to (0 = Request or not readable: every level runs again), from "Sent … back from A to B". */
    const sentBackTo = (summary: string): number => {
      const label = / back from .+ to (.+)$/.exec(summary)?.[1]?.trim();
      const code = label === undefined ? undefined : (w.stageMap.find((r) => r.process === "activity" && r.label === label)?.stageCode ?? (ACTIVITY_STAGE_CODES as readonly string[]).find((c) => c === label));
      return code === undefined ? 0 : (levelOfStage(code as ActivityStageCode)?.level ?? 0);
    };
    /** Decisions of record for level n start after the latest routing and after the latest send-back to level n or before (the steps from the target run again). */
    const cutFor = (n: number): number => history.reduce((cut, e, i) => (i > cut && e.action === "activity.sent_back" && sentBackTo(e.summary) <= n ? i : cut), routedAt);
    const levels = ([1, 2, 3, 4] as const).map((n): ActivityLevelSlot => {
      const snap = routing?.snapshot.levels.find((l) => l.level === n);
      const approverIds = personsFor(usersOf(row[`Level_${n}_Approver`]), snap?.personIds ?? []);
      const escalationIds = personsFor(usersOf(row[`Level_${n}_Escalation`]), snap?.escalationPersonIds ?? []);
      // The decision of record: the level's own activity row since the routing; else the stamp fields (a stamp from before
      // the latest routing is a pass a principal return or send-back superseded, and is not read).
      const cut = cutFor(n);
      const row1 = history.filter((e, i) => e.action === `activity.l${n}_approved` && i > cut).at(-1) ?? null;
      const day = date(row[`Level_${n}_Approved_On`]);
      // Without an activity row that runs the level again (a resubmit, a send-back) or decides it (a decision taken in the
      // native form, or a seeded item), the stamps are read. Other activity rows (finance review, the link, posting) do
      // not supersede them: a seeded activity keeps its levels of record through Act 2–4 on a fresh read (close fix-B, D113).
      const rerun = history.some((e) => e.action === "activity.submitted" || e.action === "activity.sent_back" || e.action === `activity.l${n}_approved`);
      const fresh = day !== null && day.slice(0, 10) >= routedDay && !rerun;
      const approvedById = row1 !== null ? humanOf(row1) : fresh ? (personsFor(usersOf(row[`Level_${n}_Approved_By`]), approverIds)[0] ?? null) : null;
      return { level: n, approverIds, escalationIds, slaBreached: yes(row[`SLA_Breached_L${n}`]), approvedById, approvedAt: row1 !== null ? row1.at : fresh && approvedById !== null ? day : null };
    });
    const typeId = ref(row.Activity_Type, "activityType") ?? "";
    const type = w.activityTypes.find((t) => t.id === typeId);
    const decision = text(row.Principal_Decision);
    // The principal's plan decision comes before the money moves; a principal row from the first ERP completion on is the
    // proof acceptance (proofPhaseFrom), read into `acceptance` below.
    const proofFrom = proofPhaseFrom(activityFor(id, (a) => a === "activity.erp_completed"));
    const inProof = (e: ActivityEntry) => proofFrom !== null && Date.parse(e.at) >= proofFrom;
    const decided = activityFor(id, (a) => a === "activity.principal_approved" || a === "activity.principal_disputed").filter((e) => !inProof(e)).at(-1) ?? null;
    const accepted = activityFor(id, (a) => a === "activity.principal_accepted" || a === "activity.principal_disputed").filter((e) => e.action === "activity.principal_accepted" || inProof(e)).at(-1) ?? null;
    const ended = lastAct(id, ["activity.withdrawn", "activity.retired", "promotion.rejected"]);
    const moved = activityFor(id, isStageMoveAction).at(-1) ?? null;
    const onHold = inv.activityStatus(row.Activity_Status) === "on_hold_by_customer";
    const fd = multi(row.Finance_Decision).map((x) => inv.financeDecision(x)).filter((x): x is FinanceDecision => x !== null);
    // Inside the finance rework Kissflow holds one step per open arm (T3.3).
    const ctx = Array.isArray(row._current_context) ? (row._current_context as Array<Record<string, unknown>>) : [];
    const arms = ctx.map((c) => stageByStep(text(c._context_current_step))).filter((c): c is ActivityStageCode => c !== null && (["ACT.FIN_PROOF", "ACT.FIN_MD", "ACT.FIN_RET", "ACT.R1", "ACT.R2", "ACT.R3", "ACT.R4"] as string[]).includes(c));
    const acceptance: ActivityAcceptance | undefined =
      text(row.Principal_Acceptance_Required) === null && text(row.Principal_Acceptance) === null
        ? undefined
        : {
            required: yes(row.Principal_Acceptance_Required), disputeApproverIds: personsFor(usersOf(row.Dispute_Approver), []), disputeExtraApproverIds: personsFor(usersOf(row.Dispute_Extra_Approver), []),
            outcome: inv.principalAcceptance(row.Principal_Acceptance), disputeReason: sel(inv.c_disputeReason, row.Dispute_Reason, what), disputeRouteTo: inv.disputeRouteTo(row.Dispute_Route_To),
            requiresExtraApproval: yes(row.Requires_Extra_Approval), disputeSlaDays: num(row.Dispute_SLA_Days), disputeResponse: text(row.Dispute_Response),
            decidedById: humanOf(accepted), decidedAt: accepted?.at ?? null
          };
    const reviewClosed = lastAct(id, ["activity.review_closed"]);
    return {
      legalEntityId: ref(row.Legal_Entity, "legalEntity") ?? "", salesUnitId: ref(row.Sales_Unit, "salesUnit") ?? "", accountLevel: inv.accountLevel(row.Account_Level) ?? "account",
      customerGroup: sel(inv.c_customerGroup, row.Customer_Group, what), outletClass: sel(inv.c_outletClass, row.Outlet_Class, what), customerChain: w.retailPartners.find((r) => r.id === ref(row.Retail_Partner, "retailPartner", true))?.chainCode ?? null,
      settlementAccount: text(row.Settlement_Account), activityTypeId: typeId, activityClass: type?.activityClass ?? sel(inv.c_activityClass, row.Activity_Class, what) ?? "promotion",
      activityTypeName: text(row.Activity_Type_Name) ?? type?.name ?? "", postingClass: sel(inv.c_postingClass, row.Posting_Class, what) ?? "discount",
      plannedTax: aed(row.Planned_Tax) ?? 0, plannedSpendInclTax: aed(row.Planned_Spend_Incl_Tax) ?? 0, cofundingPct: num(row.Principal_Cofunding_Pct), cofundingInitial: num(row.Cofunding_Initial),
      principalReference: text(row.Principal_Reference), isSellOut: bool(row.Is_Sell_Out) === true, supportingDocumentRef: text(row.Supporting_Document_Ref), currency: text(row.Currency_Code) ?? "",
      activityOrigin: inv.activityOrigin(row.Origin) ?? (inv.origin(row.Origin) === "agent" ? "next_cycle_planner" : "manual"), bulkBatch: text(row.Bulk_Batch), bulkSequence: num(row.Bulk_Sequence),
      levels, routing, financeReviewerIds: personsFor(usersOf(row.Finance_Reviewer), []), postingApproverIds: personsFor(usersOf(row.Posting_Approver), []),
      principalCheckpoint: inv.principalCheckpoint(row.Principal_Checkpoint) ?? "none", principalWorkspace: text(row.Principal_Workspace) === null ? (routing?.inputs.principalWorkspace ?? true) : yes(row.Principal_Workspace),
      customerEngagement: inv.engagement(row.Customer_Engagement) ?? "notify_only", readinessRequired: yes(row.Readiness_Required), reviewRequired: yes(row.Review_Required),
      principalDecision:
        decision === null
          ? null
          : { outcome: decision === "Dispute" ? "disputed" : "approved", reason: text(row.Principal_Decision_Reason), byId: humanOf(decided) ?? w.principals.find((x) => x.id === principalId)?.contactId ?? "", at: decided?.at ?? principalFallbackAt(levels, routing?.routedAt ?? "") },
      stageCode: code, stageEnteredAt: moved?.at ?? null, activityStatus: inv.activityStatus(row.Activity_Status), holdReason: onHold ? text(row.Hold_Reason) : null,
      sendBackCount: num(row.Send_Back_Count) ?? 0, revisionRound: num(row.Revision_Round) ?? 0, revisionScope: inv.revisionScope(row.Revision_Scope), agreementIssued: yes(row.Agreement_Issued), proofDueAt: date(row.Proof_Due_Date),
      ...(text(row.Revise_Requested) !== null ? { reviseRequested: yes(row.Revise_Requested) } : {}),
      ...(yes(row.Proof_Overdue) ? { proofOverdue: true } : {}),
      ...(reviewClosed !== null ? { reviewClosedAt: reviewClosed.at, reviewClosedById: humanOf(reviewClosed) } : {}),
      finance: {
        ...EMPTY_ACTIVITY_FINANCE, financeDecision: fd, financeComments: text(row.Finance_Comments), commentsForPrincipal: text(row.Comments_For_Principal), claimTotalGross: aed(row.Claim_Total_Gross),
        claimBase: aed(row.Claim_Base), claimTax: aed(row.Claim_Tax), principalOrigin: sel(inv.c_principalOrigin, row.Principal_Origin, what), fundCheck: sel(inv.c_fundCheck, row.Fund_Check, what),
        fundAvailableAtCheck: aed(row.Fund_Available_At_Check), recoveryMethod: sel(inv.c_recoveryMethod, row.Recovery_Method, what), principalTaxCalculated: text(row.Principal_Tax_Calculated) === null ? null : yes(row.Principal_Tax_Calculated),
        marginPct: num(row.Margin_Pct), postingSetId: ref(row.Posting_Set, "settlement", true), erpStatus: text(row.ERP_Status), reapprovalR3Required: yes(row.Reapproval_R3_Required), reapprovalR4Required: yes(row.Reapproval_R4_Required),
        ...(arms.length > 0 ? { openArms: arms } : {})
      },
      deduction: {
        ...EMPTY_DEDUCTION_LINK, claimSource: inv.claimSource(row.Claim_Source) ?? "execution", deductionId: ref(row.Deduction, "claim", true), statementReference: text(row.Statement_Reference), statementAmount: aed(row.Statement_Amount),
        deductionClaimAmount: aed(row.Deduction_Claim_Amount), deductionProofRef: text(row.Deduction_Proof_Ref), deductionInvoiceNo: text(row.Deduction_Invoice_No), deductionContractNo: text(row.Deduction_Contract_No),
        unrecognisedDescription: text(row.Unrecognised_Description)
      },
      ...(acceptance !== undefined ? { acceptance } : {}),
      cancellation: {
        ...EMPTY_CANCELLATION, cancelApproverIds: [], activityCancelled: yes(row.Activity_Cancelled), cancellationReason: text(row.Cancellation_Reason) ?? (code === "ACT.CANCELLED" ? (ended?.note ?? null) : null),
        cancelFinalActorId: personsFor(usersOf(row.Cancel_Final_Actor), [ownerId])[0] ?? null,
        // Phase 4: a cancel through a change request (the request, the raiser and the approvers are resolved once the
        // change requests are read, below).
        ...(text(row.Cancel_Raised_Stage) !== null
          ? { cancelRaisedStage: text(row.Cancel_Raised_Stage) as ActivityStageCode, cancelRaisedAt: date(row.Cancel_Raised_On), cancelPhase: inv.cancelPhase(row.Cancel_Phase) }
          : {})
      }
    };
  };

  for (const { id, row } of all("promotion")) {
    const { state, step } = processState(row);
    // Approvals: the promotion.funds_* / promotion.authority_* activity rows (who and when); the decision is the suffix.
    const approvals: ApprovalEntry[] = activityFor(id, (a) => /^promotion\.(funds|authority)_/.test(a) || a === "promotion.sent_back" || a === "promotion.rejected").map((e) => {
      const m = /^promotion\.(funds|authority)_(approved_with_note|approved|sent_back|rejected)$/.exec(e.action);
      const stepName = (m?.[1] ?? (/authority/i.test(e.summary) ? "authority" : "funds")) as ApprovalEntry["step"];
      const suffix = m?.[2] ?? (e.action === "promotion.sent_back" ? "sent_back" : "rejected");
      const decision = (suffix === "approved" && e.note !== null ? "approved_with_note" : suffix) as ApprovalEntry["decision"];
      return { step: stepName, decision, byId: humanOf(e) ?? "", at: e.at, note: e.note };
    });
    // A decision taken in the native Kissflow form leaves no activity row: read it from the item's decision fields.
    if (!approvals.some((a) => a.step === "funds") && date(row.Funds_Approved_On) !== null)
      approvals.push({ step: "funds", decision: text(row.Funds_Decision_Note) !== null ? "approved_with_note" : "approved", byId: firstOfRole("finance"), at: date(row.Funds_Approved_On) as string, note: text(row.Funds_Decision_Note) });
    if (!approvals.some((a) => a.step === "authority") && date(row.Authority_Approved_On) !== null)
      approvals.push({ step: "authority", decision: text(row.Authority_Decision_Note) !== null ? "approved_with_note" : "approved", byId: firstOfRole("approver"), at: date(row.Authority_Approved_On) as string, note: text(row.Authority_Decision_Note) });
    const agreedAt = date(row.Principal_Agreed_On);
    const last = approvals.at(-1);
    let stage: PromotionStage, status: PromotionStatus;
    const isActivity = hasActivityFields(row);
    const code = isActivity ? activityCode(row, state, step) : null;
    if (code !== null) {
      // The legacy pair projected from the stage code (services/legacyStage.ts, D95), keeping the finer legacy split where
      // Kissflow's state says it (agreed or not, sent back or not, claims decided or not).
      const sendBacks = num(row.Send_Back_Count) ?? 0;
      const submittedOnce = activityFor(id, (a) => a === "promotion.submitted" || a === "activity.submitted").length > 0;
      const undecided = undecidedOnPromotion(id);
      const advancedTo = /to (\w+)$/.exec(lastAct(id, ["promotion.advanced"])?.summary ?? "")?.[1];
      const guess: { stage: PromotionStage; status: PromotionStatus } =
        code === "ACT.REQ" || code === "ACT.PRINCIPAL_RET" || code === "ACT.UPLOAD"
          ? sendBacks > 0 || (code === "ACT.PRINCIPAL_RET" && submittedOnce) ? { stage: "build", status: "sent_back" } : { stage: agreedAt !== null ? "budget" : code === "ACT.PRINCIPAL_RET" ? "budget" : "proposal", status: "draft" }
          : code === "ACT.EXEC" || code === "ACT.EXEC_LATE"
            ? { stage: advancedTo === "claim" || advancedTo === "settle" ? (advancedTo as PromotionStage) : undecided === null ? "execute" : undecided ? "claim" : "settle", status: "approved" }
            : code === "ACT.CANCELLED"
              ? { stage: submittedOnce ? "approve" : "proposal", status: state === "rejected" || lastAct(id, ["promotion.rejected", "activity.withdrawn", "activity.retired"])?.action === "promotion.rejected" ? "rejected" : "withdrawn" }
              : { stage: "approve", status: "approved" };
      ({ stage, status } = legacyPairFor(code, guess, { sendBackCount: sendBacks }));
    } else if (state === "completed") [stage, status] = ["closed", "closed"];
    else if (state === "rejected" || state === "withdrawn") [stage, status] = step === "Proposal" || state === "withdrawn" ? ["proposal", "withdrawn"] : ["approve", "rejected"];
    else
      switch (step) {
        case "Proposal": case "Principal Agreement": case "Retail Partner Agreement":
          [stage, status] = [agreedAt !== null ? "budget" : "proposal", "draft"];
          break;
        case "Build":
          // Sent back to Build, or agreed by the three parties and still being built (the services' "budget" stage).
          [stage, status] = last?.decision === "sent_back" ? ["build", "sent_back"] : agreedAt !== null ? ["budget", "draft"] : ["build", "draft"];
          break;
        case "Funds Approval": [stage, status] = ["approve", "pending_funds"]; break;
        case "Authority Approval": [stage, status] = ["approve", "pending_authority"]; break;
        case "Publish Terms": case "Terms Acceptance": [stage, status] = ["publish", "approved"]; break;
        case "Stock Readiness": [stage, status] = ["readiness", "approved"]; break;
        case "Execution": [stage, status] = ["execute", "approved"]; break;
        case "Claim and Settlement": [stage, status] = [undecidedOnPromotion(id) === false ? "settle" : "claim", "approved"]; break;
        case "Review": [stage, status] = ["review", "approved"]; break;
        default:
          warn(`PG Promotion ${id}: step "${step ?? "(none)"}" is not in the blueprint; read as a draft proposal`);
          [stage, status] = ["proposal", "draft"];
      }
    // A later "promotion.advanced" row (the services' advance) names the stage inside one Kissflow step.
    const advanced = lastAct(id, ["promotion.advanced"]);
    const movedTo = advanced !== null ? /to (\w+)$/.exec(advanced.summary)?.[1] : undefined;
    if (code === null && status === "approved" && (movedTo === "claim" || movedTo === "settle") && stage !== movedTo && (stage === "claim" || stage === "settle")) stage = movedTo;
    const lines = w.promotionLines.filter((l) => l.promotionId === id);
    const created = firstAct(id, ["promotion.created"]) ?? activityFor(id, () => true)[0] ?? null;
    if (created === null) warn(`PG Promotion ${id}: no activity row; createdAt is the Kissflow creation time (not shifted to the demo calendar)`);
    const submitted = lastAct(id, ["promotion.submitted"]);
    const hold = bool(row.On_Hold) === true ? { at: dateTime(row.Held_At) ?? "", by: actorByName(row.Held_By, `promotion ${id} hold`), reason: text(row.Hold_Reason) ?? "" } : null;
    const promotion: Promotion = {
      id, name: (text(row.Promotion_Title) ?? id).replace(/^\[RETIRED\] /, ""), principalId: ref(row.Principal, "principal") ?? "", brandId: ref(row.Primary_Brand, "brand") ?? "", partnerId: ref(row.Retail_Partner, "retailPartner") ?? "",
      envelopeId: ref(row.Support_Envelope, "supportEnvelope") ?? "", ownerId: ref(row.Promotion_Owner, "person") ?? "", seasonalWindowId: ref(row.Seasonal_Window, "seasonalWindow"), start: date(row.Start_Date) ?? "", end: date(row.End_Date) ?? "",
      stage, status, origin: inv.origin(row.Origin) ?? "manual", sourceRecommendationId: recommendationFor(id)?.id ?? null, objective: text(row.Objective) ?? "", successMetric: text(row.Success_Metric) ?? "",
      partnerCommitment: text(row.Agreed_Slots), proposalAgreedAt: agreedAt, storeIds: codes(row.Store_Codes), mechanicIds: [...new Set(lines.map((l) => l.mechanicId))], plannedSpend: aed(row.Planned_Spend) ?? 0,
      requestedSpend: aed(row.Requested_Spend), submittedAt: submitted?.at ?? null, approvals, revision: 0, createdAt: created?.at ?? dateTime(row._created_at) ?? ""
    };
    // revision: resubmissions after a send-back (submit() counts them), i.e. submits after the first send-back.
    const firstSentBack = approvals.find((a) => a.decision === "sent_back");
    if (firstSentBack !== undefined) promotion.revision = activityFor(id, (a) => a === "promotion.submitted").filter((e) => e.at > firstSentBack.at).length;
    if (code !== null) {
      promotion.tradeActivity = activityFields(id, row, code, promotion.ownerId, promotion.principalId);
      // On_Hold / Hold_Reason carry the customer's hold from approval on (Activity_Status says which); the Budget Guardian holds only plans in progress.
      if (promotion.tradeActivity.activityStatus === "on_hold_by_customer") delete promotion.hold;
      else if (hold !== null) promotion.hold = hold;
    } else if (hold !== null) promotion.hold = hold;
    w.promotions.push(promotion);

    // Trade terms live on the promotion (Terms + Acceptance sections): one set, from Terms_Generated_At on.
    const generatedAt = dateTime(row.Terms_Generated_At);
    if (generatedAt !== null) {
      const sentDay = date(row.Terms_Published_On);
      const sentAt = sentDay !== null && sentDay.slice(0, 10) === generatedAt.slice(0, 10) ? generatedAt : sentDay;
      const acceptedAt = date(row.Terms_Accepted_On);
      const acceptedName = text(row.Accepted_By_Name);
      w.tradeTerms.push({
        id: `TT-${id.replace(/^PRM-/, "")}`, promotionId: id, partnerId: promotion.partnerId, language: inv.language(row.Terms_Language) === "en" ? "en" : "en+ar",
        status: acceptedAt !== null ? "accepted" : sentAt !== null ? "sent" : "draft", generatedAt, sentAt, acceptedAt, acceptedById: acceptedName === null ? null : person(acceptedName, `terms of ${id}`),
        slotsCommitted: text(row.Committed_Slots), erpOrderRef: text(row.ERP_Order_Reference)
      } satisfies TradeTerms);
    }
  }
  const promotion = (id: string | null) => (id === null ? undefined : w.promotions.find((p) => p.id === id));

  // ── execution ─────────────────────────────────────────────────────────────────────────────────────────────────
  for (const { id, row } of all("storeReadiness")) {
    const redispatch = text(row.Variance_Resolution) === "Re-dispatch" || text(row.Readiness_Status) === "Re-dispatched";
    w.storeReadiness.push({
      id, promotionId: ref(row.Promotion, "promotion") ?? "", storeId: ref(row.Store, "store") ?? "", plannedQty: num(row.Planned_Quantity) ?? 0, erpStockQty: num(row.ERP_Stock_Quantity) ?? 0,
      checkedAt: dateTime(row.Stock_Checked_At) ?? "", confirmBy: dateTime(row.Confirmation_Deadline) ?? "", confirmedQty: num(row.Confirmed_Quantity), confirmedAt: dateTime(row.Confirmed_At),
      receivedQty: num(row.Received_Quantity), receivedAt: dateTime(row.Received_At), redispatchRequested: redispatch
    } satisfies StoreReadiness);
  }
  for (const { id, row } of all("storeVisit")) {
    const visit: StoreVisit = {
      id, promotionId: ref(row.Promotion, "promotion") ?? "", storeId: ref(row.Store, "store") ?? "", merchandiserId: ref(row.Merchandiser, "person") ?? "", scheduledFor: dateTime(row.Scheduled_For) ?? date(row.Planned_Date) ?? "",
      status: inv.visitStatus(row.Visit_Status) ?? "scheduled", visitedAt: dateTime(row.Visited_At), checklist: json<StoreVisit["checklist"]>(row.Checklist_JSON) ?? [], note: text(row.Issue_Note)
    };
    const updates = json<NonNullable<StoreVisit["updates"]>>(row.Updates_JSON);
    const nudges = json<NonNullable<StoreVisit["nudges"]>>(row.Nudges_JSON);
    if (updates !== null && updates.length > 0) visit.updates = updates;
    if (nudges !== null && nudges.length > 0) visit.nudges = nudges;
    w.storeVisits.push(visit);
  }
  for (const { id, row } of all("evidence")) {
    const labels = new Map((text(row.AI_Note) ?? "").split("; ").map((part) => {
      const i = part.indexOf(": ");
      return [part.slice(0, i), part.slice(i + 2)] as const;
    }));
    const visible = num(row.SKUs_Visible), expected = num(row.SKUs_Expected);
    const verdicts: EvidenceVerdict[] = [];
    for (const check of ["display", "skus", "price"] as const) {
      const label = labels.get(check);
      if (label === undefined) continue;
      const state = check === "display" ? inv.check(row.Display_Check) : check === "price" ? inv.check(row.Price_Check) : visible === null || expected === null ? null : visible >= expected ? "pass" : visible > 0 ? "warn" : "fail";
      verdicts.push({ check, state: state ?? "warn", label });
    }
    const capturedAt = dateTime(row.Captured_At) ?? "";
    const overrideState = inv.overrideVerdict(row.Override_Verdict);
    const overridden = lastAct(id, ["evidence.overridden"]);
    const overrideCheck = (["display", "skus", "price"] as const).find((c) => overridden?.summary.toLowerCase().includes(c)) ?? verdicts.find((v) => v.state !== "pass")?.check ?? "display";
    w.evidence.push({
      id, visitId: ref(row.Store_Visit, "storeVisit"), promotionId: ref(row.Promotion, "promotion") ?? "", storeId: ref(row.Store, "store") ?? "", capturedAt,
      capturedBy: { kind: inv.evidenceSource(row.Evidence_Source) ?? "field", personId: person(row.Captured_By_Name, `evidence ${id}`) }, lat: num(row.Latitude) ?? 0, lng: num(row.Longitude) ?? 0,
      geofence: inv.geofence(row.Geofence_Check) ?? "unknown", photo: json<Evidence["photo"]>(row.Illustration_JSON) ?? { kind: "illustration", seed: id, display: false, priceTag: "none", brandHue: 0 }, verdicts,
      source: inv.checkSource(row.Check_Source) ?? "pending", aiConfidence: num(row.AI_Confidence),
      override: overrideState === null ? null : { byId: person(row.Override_By_Name, `evidence ${id} override`), check: overrideCheck, state: overrideState, note: text(row.Override_Reason) ?? "", at: overridden?.at ?? capturedAt }
    } satisfies Evidence);
  }

  // ── performance (simulated series) ────────────────────────────────────────────────────────────────────────────
  for (const { id, row } of all("sellOut"))
    w.sellOut.push({ id, skuId: ref(row.SKU, "sku") ?? "", partnerId: ref(row.Retail_Partner, "retailPartner") ?? "", weekStart: date(row.Week_Start) ?? "", units: num(row.Units_Sold) ?? 0 } satisfies SellOutWeek);
  const brandPrincipal = new Map(w.brands.map((b) => [b.id, b.principalId]));
  const skuPrincipal = new Map(w.skus.map((s) => [s.id, brandPrincipal.get(s.brandId) ?? ""]));
  const invoices = new Map<string, ErpInvoice>();
  for (const { id, row } of all("erpInvoice")) {
    const skuId = ref(row.SKU, "sku") ?? "";
    const inv0 = invoices.get(id) ?? { id, partnerId: ref(row.Retail_Partner, "retailPartner") ?? "", principalId: skuPrincipal.get(skuId) ?? "", invoiceDate: date(row.Invoice_Date) ?? "", lines: [] };
    inv0.lines.push({ skuId, qty: num(row.Quantity) ?? 0, unitPrice: aed(row.Unit_Price) ?? 0 });
    invoices.set(id, inv0);
  }
  w.erpInvoices = [...invoices.values()];

  // ── claims ────────────────────────────────────────────────────────────────────────────────────────────────────
  const docByClaim = new Map<string, KfRow>();
  for (const { row } of all("claimDocument")) {
    const c = ref(row.Claim, "claim");
    if (c !== null && !docByClaim.has(c)) docByClaim.set(c, row);
  }
  const dedStage = (state: ReturnType<typeof processState>["state"], step: string | null): DeductionStageCode => {
    if (state === "completed") return "DED.DONE";
    const hit = w.stageMap.find((r) => r.process === "deduction" && r.nativeStepName === step)?.stageCode ?? (step !== null ? stepDef("claim", step)?.code : undefined);
    return ((DEDUCTION_STAGE_CODES as readonly string[]).includes(hit ?? "") ? hit : "DED.INTAKE") as DeductionStageCode;
  };
  /** The PG Deduction fields (rebase T3.1), when the row carries them; the claim's legacy status is the line projection (D74). */
  const deductionOf = (id: string, row: KfRow, doc: KfRow | undefined, state: ReturnType<typeof processState>["state"], step: string | null): DeductionFields | undefined => {
    const channel = inv.deductionChannel(row.Intake_Channel);
    if (channel === null) return undefined;
    const what = `PG Deduction ${id}`;
    const linkStatus = inv.linkStatus(row.Link_Status);
    const promotionRef = ref(row.Promotion, "promotion", true);
    const note = text(row.Match_Note);
    const m2 = linkStatus === "proposed" && note !== null && note.includes("(M2");
    const received = firstAct(id, ["deduction.received", "claim.received"]);
    const linkedBy = text(row.Linked_By_Name) === null ? null : person(row.Linked_By_Name, what) || null;
    // Phase 4 (D122, D131): the route to the sales unit claim, the claim and the close outcomes. Claimers are the directory's
    // for the suspected units (the one-account demo stands one user in for all of them, D30); the claimer and their words
    // are the deduction.claimed row; the claim's activity is the Promotion reference.
    const claimRoute = text(row.Claim_Route);
    const principalId = ref(row.Principal, "principal", true) ?? promotion(promotionRef)?.principalId ?? null;
    const suspected = (text(row.Suspected_Sales_Units) ?? "").split(",").map((x) => x.trim()).filter((x) => x !== "").map((code) => w.salesUnits.find((u) => u.code === code)?.id ?? code);
    const routed = lastAct(id, ["deduction.to_claim"]);
    const claimedAmount = aed(row.Claimed_Amount) ?? 0;
    const claimed = lastAct(id, ["deduction.claimed"]);
    const target = promotion(promotionRef) as TradeActivity | undefined;
    const retro = target?.tradeActivity?.activityOrigin === "retroactive" && target.tradeActivity.deduction.deductionId === id;
    const claim: DeductionClaim | null =
      claimedAmount > 0 && promotionRef !== null
        ? {
            kind: retro ? "retroactive" : "link", claimerId: humanOf(claimed) ?? linkedBy ?? "", amount: claimedAmount, activityId: promotionRef,
            description: claimed?.note ?? (retro ? (target?.tradeActivity.deduction.unrecognisedDescription ?? "") : ""), principalId: retro ? (target?.principalId ?? null) : null,
            brandId: retro ? (target?.brandId ?? null) : null, activityTypeId: retro ? (target?.tradeActivity.activityTypeId ?? null) : null, cofundingPct: retro ? (target?.tradeActivity.cofundingPct ?? null) : null,
            at: claimed?.at ?? ""
          }
        : null;
    const outcome = inv.closeOutcome(multi(row.Close_Outcome)[0]);
    // Kissflow's Unmatched_Amount is what is still unmatched after the claim (the Close condition reads it, D131).
    const left = Math.max(0, aed(row.Unmatched_Amount) ?? 0);
    const loop = claimRoute === null
      ? {}
      : {
          claim, ...(routed !== null ? { claimDueAt: claimDueAtOf(routed.at, w.policySettings) } : {}),
          ...(outcome === "write_off" ? { writeOffAmount: left } : outcome === "charge_back" ? { chargeBackAmount: left } : {}),
          ...(text(row.Write_off_Decision_Note) !== null ? { writeOffDecisionNote: text(row.Write_off_Decision_Note), writeOffApprovedAt: lastAct(id, ["deduction.write_off_approved"])?.at ?? date(row.Write_off_Approved_On) } : {})
        };
    return {
      stageCode: dedStage(state, step), stageEnteredAt: activityFor(id, (a) => a.startsWith("deduction.")).at(-1)?.at ?? null, channel, channelNote: null, settlementAccount: text(row.Settlement_Account),
      statementReference: text(row.Statement_Reference) ?? id, statementAmount: aed(row.Statement_Amount) ?? aed(row.Claimed_Total) ?? 0, statementDate: date(row.Statement_Date) ?? date(row.Claim_Date) ?? "",
      description: text(row.Deduction_Description), suspectedSalesUnitIds: suspected,
      claimDocument: { id: `CD-${id}`, channel, documentName: text(doc?.Document_Title) ?? id, receivedAt: dateTime(doc?.Received_At) ?? date(row.Claim_Date) ?? "", uploadedBy: received?.actor ?? { kind: "agent", agent: "claim_intake" } },
      supportingDocumentRef: text(row.Supporting_Document_Ref), matchedAmount: aed(row.Matched_Amount) ?? 0, duplicateAmount: aed(row.Duplicate_Amount) ?? 0, unmatchedAmount: Math.round(((aed(row.Unmatched_Amount) ?? 0) + claimedAmount) * 100) / 100,
      claimedAmount, claimerIds: claimRoute === null ? [] : personsFor(usersOf(row.Claimers), deductionClaimers({ suspectedSalesUnitIds: suspected }, principalId, w, routed?.at ?? dateTime(row._created_at) ?? "").personIds),
      forceSubmitted: yes(row.Force_Submitted), claimRoute, classification: inv.classification(row.Classification), closeOutcome: outcome, ...loop,
      linkedActivityIds: linkStatus === "applied" && promotionRef !== null ? [promotionRef] : [], linkedAt: linkStatus === "applied" ? dateTime(row.Linked_At) : null,
      proposedActivityId: linkStatus === "proposed" ? promotionRef : null, preRebase: yes(row.Pre_Rebase),
      ...(linkStatus !== null ? { linkStatus } : {}), linkedById: linkedBy, matchNote: note,
      pendingLink: m2 && promotionRef !== null ? { activityId: promotionRef, requestedById: linkedBy ?? "", requestedAt: dateTime(row.Linked_At) ?? "" } : null,
      closeNote: text(row.Close_Note), closedAt: dateTime(row.Closed_At)
    };
  };
  for (const { id, row } of claimRows) {
    const { state, step } = processState(row);
    const doc = docByClaim.get(id);
    const promotionId = ref(row.Promotion, "promotion");
    const deduction = deductionOf(id, row, doc, state, step);
    const voided = (text(row.Match_Note) ?? "").startsWith("[VOID]");
    w.claims.push({
      id, partnerId: ref(row.Retail_Partner, "retailPartner") ?? "", principalId: (deduction !== undefined ? ref(row.Principal, "principal", true) : null) ?? promotion(promotionId)?.principalId ?? "", promotionId, format: inv.claimFormat(row.Claim_Format) ?? "pdf_deduction_note",
      language: inv.language(row.Claim_Language) ?? "en", channel: inv.intakeChannel(doc?.Intake_Channel) ?? "partner_upload", sourceDocumentName: text(doc?.Document_Title) ?? id,
      receivedAt: dateTime(doc?.Received_At) ?? date(row.Claim_Date) ?? "", documentTotal: aed(row.Claimed_Total) ?? 0, intakeConfidence: num(row.Intake_Confidence) ?? num(doc?.Extraction_Confidence),
      intakeSource: inv.intakeBy(row.Intake_By) ?? inv.extractionSource(doc?.Extraction_Source) ?? "manual",
      status: voided || state === "rejected" || state === "withdrawn" ? "void" : deduction !== undefined ? "open" : state === "completed" ? "closed" : "open",
      ...(deduction !== undefined ? { deduction } : {})
    } satisfies Claim);
  }
  const claim = (id: string | null) => (id === null ? undefined : w.claims.find((c) => c.id === id));
  // A claim with no promotion names its principal through its lines' SKUs (filled once the lines are read).
  for (const { id, row } of claimLineRows) {
    const claimId = ref(row.Claim, "claim") ?? "";
    const single = ref(row.Promotion_Line, "promotionLine");
    const refs = codes(row.Promotion_Line_Refs);
    const store = ref(row.Store, "store");
    const stores = codes(row.Store_Codes);
    const mechanicName = text(row.Claimed_Mechanic);
    const mechanicId = mechanicName === null ? "" : (mechanicByName.get(mechanicName) ?? "");
    if (mechanicName !== null && mechanicId === "") warn(`PG Claim Line ${id}: no PG Mechanic named "${mechanicName}"`);
    w.claimLines.push({
      id, claimId, lineNo: num(row.Line_Order) ?? 0, promotionId: claim(claimId)?.promotionId ?? null, promotionLineIds: refs.length > 0 ? refs : single !== null ? [single] : [], mechanicId, skuId: ref(row.SKU, "sku"),
      storeIds: stores.length > 0 ? stores : store !== null ? [store] : [], description: text(row.Claimed_Description) ?? "", retailerRef: text(row.Retailer_Line_Reference) ?? "",
      periodStart: date(row.Period_From) ?? "", periodEnd: date(row.Period_To) ?? "", claimedQty: num(row.Claimed_Quantity) ?? 0, claimedAmount: aed(row.Claimed_Amount) ?? 0, acceptedAmount: aed(row.Accepted_Amount) ?? 0,
      disputedAmount: aed(row.Disputed_Amount) ?? 0, recoveredAmount: aed(row.Recovered_Amount) ?? 0, writtenOffAmount: aed(row.Written_Off_Amount) ?? 0,
      ...(inv.matchStatus(row.Match_Status) !== null
        ? {
            match: {
              matchStatus: inv.matchStatus(row.Match_Status) ?? "unmatched", matchReason: text(row.Match_Reason) ?? "", duplicateOfLineId: text(row.Duplicate_Of_Line), invoiceNo: text(row.Retailer_Line_Reference) ?? "",
              brandId: ref(row.Brand, "brand", true), decidedBy: dateTime(row.Decided_At) === null ? null : text(row.Decided_By) === V.actorType.agent ? { kind: "agent" as const, agent: inv.agent(row.Decided_By_Name) ?? "straight_through_settler" } : { kind: "human" as const, personId: person(row.Decided_By_Name, `claim line ${id}`) },
              decidedAt: dateTime(row.Decided_At)
            }
          }
        : {})
    } satisfies ClaimLine);
  }
  // A deduction's legacy status is the line projection (D74): closed once every line is decided and nothing is disputed.
  for (const c of w.claims)
    if (c.deduction !== undefined && c.status === "open") {
      const lines = w.claimLines.filter((l) => l.claimId === c.id);
      if (lines.length > 0 && lines.every((l) => Math.abs(l.claimedAmount - l.acceptedAmount - l.disputedAmount - l.recoveredAmount - l.writtenOffAmount) < 0.005 && l.disputedAmount === 0)) c.status = "closed";
    }
  w.claimLines = [...w.claimLines].sort((a, b) => a.claimId.localeCompare(b.claimId) || a.lineNo - b.lineNo);
  for (const c of w.claims)
    if (c.principalId === "") {
      const sku = w.claimLines.find((l) => l.claimId === c.id && l.skuId !== null)?.skuId;
      c.principalId = sku === undefined || sku === null ? "" : (skuPrincipal.get(sku) ?? "");
    }
  const lineRow = new Map(claimLineRows.map(({ id, row }) => [id, row]));

  // Agent runs (dataform rows with every RecordRef in Records_Touched_JSON).
  for (const { id, row } of all("agentRun")) {
    const actions = json<string[]>(row.Actions_JSON) ?? [];
    const summary = (text(row.Actions_Summary) ?? "").split("\n");
    const undone = bool(row.Undone) === true || text(row.Run_Outcome) === "Undone";
    const escalated = text(row.Escalated_To_Role);
    w.agentRuns.push({
      id, agent: inv.agent(row.Agent) ?? "claim_intake", trigger: { kind: inv.trigger(row.Trigger_Type) ?? "event", event: text(row.Trigger_Detail) ?? "" }, inputs: json<AgentRun["inputs"]>(row.Inputs_JSON) ?? {}, actions,
      recordsTouched: json<RecordRef[]>(row.Records_Touched_JSON) ?? [], policyApplied: json<AgentRun["policyApplied"]>(row.Policy_Values_Applied) ?? {}, confidence: num(row.Confidence),
      outcome: undone ? "done" : (inv.runOutcome(row.Run_Outcome) ?? "done"), escalatedTo: escalated === null ? null : inv.persona(escalated), undo: json<AgentRun["undo"]>(row.Undo_Reference),
      undoneAt: dateTime(row.Undone_At), model: text(row.AI_Model), tokens: num(row.Tokens_Total), idempotencyKey: text(row.Idempotency_Key) ?? id, at: dateTime(row.Started_At) ?? "",
      note: summary.slice(0, Math.max(1, summary.length - actions.length)).join("\n")
    } satisfies AgentRun);
  }
  w.agentRuns = byOrder(w.agentRuns, (r) => `${r.at} ${r.id}`);
  const touches = (r: AgentRun, kind: RecordKind, id: string) => r.recordsTouched.some((t) => t.kind === kind && t.id === id);

  // RecordRefs by Record_Type + Record_Number: the type is shared by several kinds, so the id's collection decides.
  const has = (kind: RecordKind, id: string) => (w[RECORD_KIND_COLLECTION[kind]] as Array<{ id: string }>).some((x) => x.id === id);
  const resolveRef = (type: string | null, number: string | null, what: string): RecordRef => {
    const candidates = (Object.keys(RECORD_TYPE) as RecordKind[]).filter((k) => RECORD_TYPE[k] === type);
    const id = number ?? "";
    const kind = candidates.find((k) => has(k, id)) ?? candidates[0];
    if (kind === undefined) warn(`${what}: record type "${type ?? "(blank)"}" is not known`);
    return { kind: kind ?? "promotion", id };
  };

  // Every output is listed before any is resolved: an output about another output needs the whole list.
  w.aiOutputs = aiRefs.map((x) => x.out);
  for (const x of aiRefs) {
    x.out.recordRef = resolveRef(x.type, x.number, `AI output ${x.out.id}`);
    const kind = inv.aiFeature(x.feature);
    x.out.kind = (x.feature === V.aiFeature.next_cycle_rationale
      ? x.out.recordRef.kind === "recommendation" ? "next_cycle_rationale" : x.out.recordRef.kind === "claimPack" ? "claim_pack_narrative" : "reallocation_note"
      : (kind ?? "reallocation_note")) as AiOutputKind;
  }
  const aiOutputFor = (kind: AiOutputKind, ref0: RecordRef) => w.aiOutputs.find((o) => o.kind === kind && o.recordRef.kind === ref0.kind && o.recordRef.id === ref0.id) ?? null;

  for (const { id, row } of all("matchResult")) {
    const claimLineId = ref(row.Claim_Line, "claimLine") ?? "";
    const line = w.claimLines.find((l) => l.id === claimLineId);
    const lr = lineRow.get(claimLineId);
    const agent = inv.agent(row.Matching_Agent);
    const run = agent === null ? undefined : w.agentRuns.find((r) => r.agent === agent && (touches(r, "claimLine", claimLineId) || (line !== undefined && touches(r, "claim", line.claimId))));
    const escalated = w.agentRuns.some((r) => r.agent === "exception_worker" && r.outcome === "escalated" && touches(r, "claimLine", claimLineId));
    // What the line was matched against is not stored (UI-only, GATE-24): it is the ERP invoices of the partner and
    // principal in the line's months (SKU lines) and the promotion's shelf evidence in the line's stores (photo mechanics).
    const promo = promotion(line?.promotionId ?? null);
    const months = line === undefined ? [] : monthsBetween(line.periodStart, line.periodEnd);
    const photo = w.mechanics.find((m) => m.id === line?.mechanicId)?.claimRule.evidence === "photo";
    const erpInvoiceIds = line === undefined || line.skuId === null || promo === undefined ? [] : w.erpInvoices.filter((i) => i.partnerId === promo.partnerId && i.principalId === promo.principalId && months.includes(i.invoiceDate.slice(0, 7))).map((i) => i.id);
    const evidenceIds = line === undefined || !photo || promo === undefined ? [] : w.evidence.filter((e) => e.promotionId === promo.id && (line.storeIds.length === 0 || line.storeIds.includes(e.storeId))).map((e) => e.id);
    w.matchResults.push({
      id, claimLineId, matchedAt: dateTime(row.Matched_At) ?? "", promotionLineIds: line?.promotionLineIds ?? [], erpInvoiceIds, evidenceIds, duplicateOfLineId: text(lr?.Duplicate_Of_Reference),
      agentDecision: text(lr?.Decided_By) === V.actorType.agent ? "straight_through" : escalated ? "escalated" : null, agentRunId: run?.id ?? null,
      explanationId: aiOutputFor("match_explanation", { kind: "claimLine", id: claimLineId })?.id ?? null
    } satisfies MatchResult);
  }

  const postingLinesOf = new Map<string, PostingLine[]>();
  for (const { id, row } of byOrder(all("postingLine"), (x) => num(x.row.Line_Order) ?? 0)) {
    const setId = ref(row.Posting_Set, "settlement");
    if (setId === null) continue;
    postingLinesOf.set(setId, [...(postingLinesOf.get(setId) ?? []), {
      id, postingSetId: setId, document: inv.postingDocument(row.Document) ?? "customer_credit_note", docType: text(row.Doc_Type), postingKey: text(row.Posting_Key), taxCode: text(row.Tax_Code),
      taxCalculated: yes(row.Tax_Calculated), account: text(row.Account), amountBase: aed(row.Amount_Base) ?? 0, taxAmount: aed(row.Tax_Amount) ?? 0, amountGross: aed(row.Amount_Gross) ?? 0,
      activityLineId: ref(row.Activity_Line, "promotionLine", true), erpDocNo: text(row.ERP_Doc_No), status: inv.parkStatus(row.Posting_Status) ?? "not_parked"
    }]);
  }
  // A posting set of a rebate settlement (Source Rebate settlement, D129) is read with its settlement below, not as a round.
  const rebateSetRows: Array<{ id: string; row: KfRow }> = [];
  for (const { id, row } of all("settlement")) {
    if (inv.postingSource(row.Source) === "rebate_settlement") {
      rebateSetRows.push({ id, row });
      continue;
    }
    const parkStatus = inv.parkStatus(row.Park_Status);
    const claimId = ref(row.Claim, "claim") ?? (parkStatus !== null ? null : "");
    const reversed = bool(row.Reversed) === true || text(row.ERP_Posting_Status) === "Reversed";
    const posted = text(row.ERP_Posting_Status) === V.erpPosting.posted;
    const amount = aed(row.Settlement_Amount) ?? 0;
    const approvedAt = dateTime(row.Approved_At) ?? "";
    const creditNoteId = text(row.Credit_Note_Reference) ?? `CN-${id}`;
    w.settlements.push({
      id, claimId, allocations: json<Settlement["allocations"]>(row.Allocations_JSON) ?? [], amount,
      approvedBy: text(row.Settled_By) === V.actorType.agent ? { kind: "agent", agent: inv.agent(row.Settled_By_Name) ?? "straight_through_settler" } : { kind: "human", personId: person(row.Settled_By_Name, `settlement ${id}`) },
      approvedAt, status: reversed ? "reversed" : posted ? "posted" : "approved", erpPosting: posted ? "posted" : "queued", creditNoteId,
      ...(parkStatus !== null ? { postingSet: postingSetOf(id, row, parkStatus) } : {})
    } satisfies Settlement);
    const activityPartner = w.promotions.find((p) => p.id === ref(row.Activity, "promotion", true))?.partnerId;
    w.creditNotes.push({ id: creditNoteId, settlementId: id, partnerId: claim(claimId)?.partnerId ?? activityPartner ?? "", amount, issuedAt: approvedAt, language: "en+ar", format: "e_invoice_style", status: reversed ? "void" : "issued" } satisfies CreditNote);
  }

  /** PG Posting Set fields (rebase T3.1): every ERP number is simulated; Reversed follows Park_Status. */
  function postingSetOf(id: string, row: KfRow, parkStatus: PostingSetFields["parkStatus"]): PostingSetFields {
    const what = `PG Posting Set ${id}`;
    const posted = lastAct(id, ["posting.approved"]);
    return {
      source: inv.postingSource(row.Source) ?? "activity", activityId: ref(row.Activity, "promotion") ?? "", round: num(row.Round) ?? 1, attempt: num(row.Attempt) ?? 1, legalEntityId: ref(row.Legal_Entity, "legalEntity") ?? "",
      currency: text(row.Currency) ?? "", totalGross: aed(row.Total_Gross) ?? 0, totalBase: aed(row.Total_Base) ?? 0, totalTax: aed(row.Total_Tax) ?? 0, recoveryMethod: sel(inv.c_recoveryMethod, row.Recovery_Method, what),
      fundCheck: sel(inv.c_fundCheck, row.Fund_Check, what) ?? "na", parkStatus, erpDocNumbers: text(row.ERP_Doc_Numbers), preRebase: yes(row.Pre_Rebase), idempotencyKey: text(row.Idempotency_Key) ?? "",
      parkedAt: dateTime(row.Parked_At), postedAt: dateTime(row.Posted_At), postedById: text(row.Posted_By_Person) ?? humanOf(posted), reversed: parkStatus === "reversed", reversalReason: text(row.Reversal_Reason),
      reversedAt: dateTime(row.Reversed_At), lines: postingLinesOf.get(id) ?? []
    };
  }

  // Claim packs + their per-promotion lines + the payment (Payment section of the pack).
  const packLines = new Map<string, string[]>();
  for (const { row } of byOrder(all("claimPackLine"), (x) => text(x.row.Pack_Line_Title) ?? "")) {
    const pack = ref(row.Claim_Pack, "claimPack"), promo = ref(row.Promotion, "promotion");
    if (pack !== null && promo !== null) packLines.set(pack, [...(packLines.get(pack) ?? []), promo]);
  }
  const disputeRows = all("dispute");
  for (const { id, row } of all("claimPack")) {
    const { state, step } = processState(row);
    const openPackDispute = disputeRows.some((d) => ref(d.row.Claim_Pack, "claimPack") === id && ["raised", "with_retailer", "responded"].includes(inv.disputeStatus(d.row._status_name) ?? "raised"));
    const status: ClaimPack["status"] =
      state === "completed" ? "paid" : state === "rejected" || state === "withdrawn" ? "withdrawn" : step === "Prepare" ? "draft" : step === "Principal Confirmation" ? (openPackDispute ? "disputed" : "submitted") : "confirmed";
    const principalId = ref(row.Principal, "principal") ?? "";
    const drafted = firstAct(id, ["claimPack.drafted"]);
    const reporterRun = w.agentRuns.find((r) => r.agent === "principal_reporter" && touches(r, "claimPack", id));
    const confirmed = lastAct(id, ["claimPack.confirmed"]);
    const single = ref(row.Promotion, "promotion");
    w.claimPacks.push({
      id, principalId, promotionIds: packLines.get(id) ?? (single !== null ? [single] : []), cadence: inv.cadence(row.Pack_Cadence) ?? "per_promotion", periodStart: date(row.Pack_Period_From) ?? "",
      periodEnd: date(row.Pack_Period_To) ?? "", amount: aed(row.Pack_Amount), status, draftedBy: drafted?.actor ?? { kind: "agent", agent: "principal_reporter" }, draftedAt: drafted?.at ?? reporterRun?.at ?? "",
      submittedAt: lastAct(id, ["claimPack.submitted"])?.at ?? null, confirmedAt: confirmed?.at ?? date(row.Principal_Confirmed_On), confirmedById: status === "confirmed" || status === "paid" ? (humanOf(confirmed) ?? principalContact(principalId)) : null,
      statementNo: text(row.Statement_Number), narrativeId: aiOutputFor("claim_pack_narrative", { kind: "claimPack", id })?.id ?? null
    } satisfies ClaimPack);
    const paid = aed(row.Payment_Amount);
    if (paid !== null) {
      const recorded = lastAct(id, ["claimPack.paid"]);
      w.paymentConfirmations.push({
        id: `PAY-${id.replace(/^CP-/, "")}`, claimPackId: id, amount: paid, reference: text(row.Payment_Reference) ?? "", paidAt: recorded?.at ?? date(row.Payment_Date) ?? "", proofDocumentName: "",
        recordedById: humanOf(recorded) ?? firstOfRole("claims")
      } satisfies PaymentConfirmation);
    }
  }

  /** The route a dispute card carries (D59, rebase T3.1 fields). */
  function routeOf(id: string, row: KfRow): DisputeRouting | null {
    const routeId = ref(row.Route, "disputeRoute", true);
    if (routeId === null) return null;
    const r = w.disputeRoutes.find((x) => x.id === routeId);
    const what = `PG Dispute ${id}`;
    return {
      routeId, reason: r?.reason ?? "not_in_plan", routeTo: sel(inv.c_routeTo, row.Route_To, what) ?? r?.routeTo ?? "finance", requiresExtraApproval: yes(row.Requires_Extra_Approval),
      category: sel(inv.c_disputeCategory, row.Dispute_Category, what) ?? r?.category ?? "other", slaDays: num(row.SLA_Days) ?? r?.slaDays ?? 0, ownerIds: codes(row.Owner_Person_Ids),
      ownerRole: text(row.Owner_Role) === null ? null : inv.persona(row.Owner_Role), ownerNote: text(row.Owner_Note) ?? ""
    };
  }
  for (const { id, row } of disputeRows) {
    const status = inv.disputeStatus(row._status_name) ?? inv.disputeStatus(row._status) ?? "raised";
    const claimId = ref(row.Claim, "claim"), claimPackId = ref(row.Claim_Pack, "claimPack");
    const thread = json<DisputeMessage[]>(row.Thread_JSON) ?? [];
    const raisedAt = dateTime(row.Raised_At) ?? thread[0]?.at ?? "";
    const sla = num(row.SLA_Days);
    const closed = status === "resolved" || status === "written_off";
    w.disputes.push({
      id, claimId, claimLineId: ref(row.Claim_Line, "claimLine"), claimPackId, partnerId: claimPackId === null ? (claim(claimId)?.partnerId ?? null) : null,
      principalId: claimPackId !== null ? (w.claimPacks.find((p) => p.id === claimPackId)?.principalId ?? null) : null, amount: aed(row.Disputed_Amount) ?? 0, storeIds: codes(row.Store_Codes),
      reason: inv.disputeReason(row.Dispute_Reason) ?? "not_in_plan", status, raisedBy: thread[0]?.actor ?? actorByName(row.Dispute_Owner_Name, `dispute ${id}`), raisedAt,
      slaDueAt: sla !== null && raisedAt !== "" ? addDays(raisedAt, sla) : (date(row.SLA_Due_Date) ?? ""), letterId: aiOutputFor("dispute_letter", { kind: "dispute", id })?.id ?? null, thread,
      outcome: closed ? { recovered: aed(row.Recovered_Amount) ?? 0, accepted: aed(row.Accepted_Amount) ?? 0, writtenOff: aed(row.Written_Off_Amount) ?? 0 } : null, resolvedAt: closed ? dateTime(row.Resolved_At) : null,
      ...(routeOf(id, row) !== null ? { route: routeOf(id, row) as DisputeRouting } : {})
    } satisfies Dispute);
  }

  // ── learning ──────────────────────────────────────────────────────────────────────────────────────────────────
  // A scorecard has no created field: its first activity row, else its first AI output (the review verdict is written
  // when the review opens), else the promotion's end date.
  const firstAiOn = (r: RecordRef): string | null =>
    w.aiOutputs.filter((o) => o.recordRef.kind === r.kind && o.recordRef.id === r.id && o.generatedAt !== "").map((o) => o.generatedAt).sort()[0] ?? null;
  for (const { id, row } of all("scorecard")) {
    const promotionId = ref(row.Promotion, "promotion") ?? "";
    const finalised = lastAct(id, ["scorecard.finalised"]);
    const reviewedOn = date(row.Reviewed_On);
    const final = reviewedOn !== null || finalised !== null;
    w.scorecards.push({
      id, promotionId, status: final ? "final" : "draft", createdAt: activityFor(id, () => true)[0]?.at ?? firstAiOn({ kind: "scorecard", id }) ?? promotion(promotionId)?.end ?? "", finalisedAt: final ? (finalised?.at ?? reviewedOn) : null,
      finalisedById: final ? (humanOf(finalised) ?? promotion(promotionId)?.ownerId ?? null) : null, verdictId: aiOutputFor("review_verdict", { kind: "scorecard", id })?.id ?? null
    } satisfies Scorecard);
  }

  // ── change requests (rebase Phase 4, D119, D125) ──────────────────────────────────────────────────────────────
  // Submit completes the item at once, so Requested_At is when it was raised and submitted; the cancel timing is worked out
  // from the activity's dates at that time, the revise scope from what the request changes.
  for (const { id, row } of all("changeRequest")) {
    const { state } = processState(row);
    const at = dateTime(row.Requested_At) ?? dateTime(row._created_at) ?? "";
    const changeType = inv.changeType(row.Change_Type) ?? "cancel";
    const targetActivityId = ref(row.Target_Activity, "promotion") ?? "";
    const target = promotion(targetActivityId);
    const lines = (json<Array<{ line?: string; quantity?: number | null; rate?: number | null; amount?: number | null }>>(row.Line_Changes) ?? []).map((l) => ({
      lineId: String(l.line ?? ""), plannedQty: l.quantity ?? null, unitRate: l.rate ?? null, amount: l.amount ?? null
    }));
    const newSubTypeId = ref(row.New_Sub_Type, "activityType", true);
    w.changeRequests.push({
      id, stageCode: state === "completed" ? "CHG.DONE" : "CHG.REQ", changeType, targetActivityId, requesterId: text(row.Requester_Person) ?? "", createdAt: at, submittedAt: state === "completed" ? at : null,
      reason: text(row.Cancel_Reason), reasonToRevise: text(row.Reason_To_Revise), newStart: date(row.New_Start), newEnd: date(row.New_End), newSubTypeId, lineChanges: lines,
      eligibilityResult: text(row.Eligibility_Result) ?? "", applyMode: inv.applyMode(row.Apply_Mode), cancelPhase: changeType === "cancel" && target !== undefined && at !== "" ? cancelPhaseOf(target, at) : null,
      revisionScope: changeType === "revise" ? (newSubTypeId === null && lines.length === 0 ? "dates_only" : "amount") : null
    } satisfies ChangeRequest);
  }
  w.changeRequests = byOrder(w.changeRequests, (r) => r.id);
  // An applied revise's dates are the activity's: on an activity whose first level of record is not level 1 (routed before
  // the rebase) Kissflow takes no new dates at any step the revision passes (Proposal is editable at Request, level 1 and
  // the principal's return only), so they stay on the request (D132). The n-th submitted revise is applied once the
  // revision round reaches n (D119).
  for (const p of w.promotions) {
    const ta = p.tradeActivity;
    if (ta === undefined || ta.revisionRound === 0) continue;
    const applied = w.changeRequests.filter((r) => r.targetActivityId === p.id && r.changeType === "revise" && r.stageCode === "CHG.DONE").slice(0, ta.revisionRound).at(-1);
    if (applied?.newStart != null) p.start = applied.newStart;
    if (applied?.newEnd != null) p.end = applied.newEnd;
  }
  // An activity cancelled through a change request: the request is the latest cancel on it raised by then (Cancel_Request
  // stays blank, D125); the raiser, the Cancel_Approver chain and the final actor as people (D30).
  const promotionRows = new Map(all("promotion").map((x) => [x.id, x.row]));
  for (const p of w.promotions) {
    const c = p.tradeActivity?.cancellation;
    const row = promotionRows.get(p.id);
    if (c === undefined || row === undefined || (c.cancelRaisedStage ?? null) === null) continue;
    const day = (c.cancelRaisedAt ?? "").slice(0, 10);
    const cr = w.changeRequests.filter((r) => r.targetActivityId === p.id && r.changeType === "cancel" && r.stageCode === "CHG.DONE" && (r.submittedAt ?? "").slice(0, 10) <= day).at(-1);
    c.cancelRequestId = cr?.id ?? null;
    c.cancelRaisedById = personsFor(usersOf(row.Cancel_Raised_By), cr !== undefined ? [cr.requesterId] : [])[0] ?? cr?.requesterId ?? null;
    if (cr !== undefined) c.cancelRaisedAt = cr.submittedAt;
    c.cancelApproverIds = personsFor(usersOf(row.Cancel_Approver), cancelApproverChain(p as TradeActivity, w, c.cancelRaisedAt ?? "").personIds);
    if (p.tradeActivity?.agreementIssued === true && c.cancelFinalActorId !== null) c.cancelFinalActorId = personsFor(usersOf(row.Cancel_Final_Actor), c.cancelApproverIds)[0] ?? c.cancelFinalActorId;
  }

  // ── agreements and rebates (rebase Phase 5; PHASE45-FLOWS.md, D128, D129) ──────────────────────────────────────
  for (const { id, row } of all("agreementElement"))
    w.agreementElements.push({
      id, code: id, name: text(row.Element_Name) ?? id, family: inv.family(row.Family) ?? "visibility", isSalesBased: yes(row.Is_Sales_Based), slabAllowed: yes(row.Slab_Allowed),
      defaultFrequency: inv.frequency(row.Default_Frequency) ?? "monthly", status: inv.c_configStatus(row.Config_Status) ?? "active"
    });
  const termsOf = new Map<string, AgreementTerm[]>();
  for (const { id, row } of all("agreementTerm")) {
    const agreementId = ref(row.Agreement, "agreement");
    if (agreementId === null) continue;
    termsOf.set(agreementId, [...(termsOf.get(agreementId) ?? []), {
      id, agreementId, order: num(row.Term_Order) ?? 0, title: afterLead(row.Term_Title) || id, elementId: ref(row.Element, "agreementElement") ?? "", elementFamily: inv.family(row.Element_Family) ?? "visibility",
      isSalesBased: yes(row.Is_Sales_Based), calcType: inv.calcType(row.Calc_Type) ?? "fixed", slabFrom: num(row.Slab_From), slabTo: num(row.Slab_To), ratePct: num(row.Rate_Pct), fixedAnnualAmount: aed(row.Fixed_Annual_Amount),
      fundedBy: inv.fundedBy(row.Funded_By) ?? "distributor", sharedPrincipalPct: num(row.Shared_Principal_Pct), frequency: inv.frequency(row.Frequency) ?? "monthly", nextAccrualDate: date(row.Next_Accrual_Date),
      customerScopeNote: text(row.Customer_Scope_Note), remarks: text(row.Remarks)
    }]);
  }
  const annexOf = new Map<string, AgreementAnnexure[]>();
  for (const { id, row } of all("agreementAnnexure")) {
    const agreementId = ref(row.Agreement, "agreement");
    if (agreementId === null) continue;
    annexOf.set(agreementId, [...(annexOf.get(agreementId) ?? []), {
      id, agreementId, termId: ref(row.Term, "agreementTerm", true), elementId: ref(row.Element, "agreementElement") ?? "", title: afterLead(row.Annexure_Title) || id, guidelines: text(row.Guidelines),
      fixtureDimension: text(row.Fixture_Dimension), numberOfDisplays: num(row.Number_Of_Displays), numberOfFlyers: num(row.Number_Of_Flyers), duration: text(row.Duration), regionBranch: text(row.Region_Branch),
      supplementaryRemarks: text(row.Supplementary_Remarks)
    }]);
  }
  const AGR_PAST_L1 = new Set<AgreementStageCode>(["AGR.L2", "AGR.PRINCIPAL", "AGR.PRINCIPAL_RET", "AGR.ACTIVE", "AGR.EXPIRED", "AGR.CLOSED"]);
  const AGR_PAST_L2 = new Set<AgreementStageCode>(["AGR.PRINCIPAL", "AGR.PRINCIPAL_RET", "AGR.ACTIVE", "AGR.EXPIRED", "AGR.CLOSED"]);
  for (const { id, row } of all("agreement")) {
    const { state, step } = processState(row);
    const stageCode: AgreementStageCode = state === "completed" ? "AGR.CLOSED" : ((step === null ? null : (stepDef("agreement", step)?.code as AgreementStageCode | undefined)) ?? "AGR.DRAFT");
    const created = firstAct(id, ["agreement.drafted", "agreement.submitted"]);
    const submitted = lastAct(id, ["agreement.submitted", "agreement.resubmitted"]);
    const createdAt = created?.at ?? dateTime(row._created_at) ?? "";
    const submittedAt = submitted?.at ?? (stageCode === "AGR.DRAFT" ? null : createdAt);
    const salesUnitIds = (text(row.Sales_Units) ?? "").split(",").map((x) => x.trim()).filter((x) => x !== "").map((code) => w.salesUnits.find((u) => u.code === code)?.id ?? code);
    const base = {
      id, ownerId: humanOf(created) ?? firstOfRole("finance"), legalEntityId: ref(row.Legal_Entity, "legalEntity") ?? "", routingSalesUnitId: ref(row.Routing_Sales_Unit, "salesUnit") ?? salesUnitIds[0] ?? "",
      principalId: ref(row.Principal, "principal") ?? "", customerAccountId: ref(row.Customer_Account, "retailPartner") ?? ""
    };
    // Who routing named at submit (the one-account demo stands one user in for every approver, D30): the engine again.
    const routing = submittedAt === null ? null : routeAgreement(base, w, submittedAt);
    const approvals = activityFor(id, (a) => a === "agreement.approved").filter((e) => submitted === null || e.at >= submitted.at);
    const levels = ([1, 2] as const).map((level) => {
      const ofRecord = routing?.levels[level - 1]?.approverIds ?? [];
      const approverIds = personsFor(usersOf(row[`Level_${level}_Approver`]), ofRecord);
      const past = (level === 1 ? AGR_PAST_L1 : AGR_PAST_L2).has(stageCode) && text(row[`Level_${level}_Approved_On`]) !== null;
      const act = approvals.filter((e) => approverIds.includes(humanOf(e) ?? ""))[level === 1 ? 0 : approvals.length > 1 ? 1 : 0] ?? null;
      return { level, approverIds, approvedById: past ? (personsFor(usersOf(row[`Level_${level}_Approved_By`]), approverIds)[0] ?? null) : null, approvedAt: past ? (act?.at ?? date(row[`Level_${level}_Approved_On`])) : null };
    });
    const decision = text(row.Principal_Decision);
    const decided = lastAct(id, ["agreement.principal_approved", "agreement.principal_disputed"]);
    const principalContact = w.principals.find((x) => x.id === base.principalId)?.contactId ?? "";
    const moved = activityFor(id, (a) => a.startsWith("agreement.")).at(-1);
    w.agreements.push({
      ...base, title: text(row.Agreement_Title) ?? id, kind: inv.agrKind(row.Agreement_Kind) ?? "new", accountLevel: inv.agrAccountLevel(row.Account_Level) ?? "chain", settlementAccount: text(row.Settlement_Account), salesUnitIds,
      brandId: ref(row.Brand, "brand", true), categoryId: ref(row.Category, "category", true), start: date(row.Start_Date) ?? "", end: date(row.End_Date) ?? "", rebateBase: inv.rebateBase(row.Rebate_Base) ?? "net_excl_excise",
      vatBasis: inv.vatBasis(row.VAT_Basis) ?? "excluding", comboKey: text(row.Combo_Key) ?? "", supersedes: text(row.Supersedes), stageCode, stageEnteredAt: moved?.at ?? levels.map((l) => l.approvedAt).filter((x): x is string => x !== null).sort().at(-1) ?? submittedAt ?? createdAt,
      createdAt, submittedAt, levels, principalApprovalRequired: yes(row.Principal_Approval_Required),
      principalDecision: decision === null ? null : { outcome: decision === "Dispute" ? "disputed" : "approved", reason: text(row.Principal_Decision_Reason), byId: humanOf(decided) ?? principalContact, at: decided?.at ?? levels[1]?.approvedAt ?? submittedAt ?? createdAt },
      sendBackCount: num(row.Send_Back_Count) ?? 0, routingNote: routing?.explanation ?? [], terminated: yes(row.Terminated), terminateDate: date(row.Terminate_Date), superseded: yes(row.Superseded),
      supersededBy: text(row.Superseded_By), documentRef: text(row.Agreement_Document_Ref), remarks: text(row.Remarks),
      terms: byOrder(termsOf.get(id) ?? [], (t) => t.order), annexure: byOrder(annexOf.get(id) ?? [], (x) => x.id)
    } satisfies Agreement);
  }
  w.agreements = byOrder(w.agreements, (a) => a.id);
  for (const { id, row } of all("rebateAccrual")) {
    const agreementId = ref(row.Agreement, "agreement") ?? "";
    const termId = ref(row.Term, "agreementTerm") ?? "";
    const term = termsOf.get(agreementId)?.find((t) => t.id === termId);
    const basis = inv.accrualBasis(row.Basis) ?? "fixed";
    const sales = aed(row.Sales_Amount);
    const amountBase = aed(row.Amount_Base) ?? 0;
    // The note is UI-only: said again from the stored figures.
    const note = basis === "fixed"
      ? `Fixed: ${term?.fixedAnnualAmount ?? 0} a year ÷ 12 × the months in the period.`
      : amountBase !== 0 ? `Sales ${sales ?? 0} fall in [${term?.slabFrom ?? 0}, ${term?.slabTo ?? "no upper limit"}): the whole amount at ${num(row.Rate_Pct) ?? 0}%.` : `Sales ${sales ?? 0} are outside [${term?.slabFrom ?? 0}, ${term?.slabTo ?? "no upper limit"}): 0 (kept for the audit trail).`;
    w.rebateAccruals.push({
      id, agreementId, termId, periodKey: text(row.Period_Key) ?? "", periodStart: date(row.Period_Start) ?? "", periodEnd: date(row.Period_End) ?? "", accrualKey: text(row.Accrual_Key) ?? "", basis, salesAmount: sales,
      ratePct: num(row.Rate_Pct), amountGross: aed(row.Amount_Gross) ?? 0, amountBase, amountTax: aed(row.Amount_Tax) ?? 0, fundedBy: inv.fundedBy(row.Funded_By) ?? "distributor", cofundingPct: num(row.Cofunding_Pct) ?? 0,
      status: inv.accrualStatus(row.Accrual_Status) ?? "pending", settlementId: ref(row.Settlement, "rebateSettlement", true), accruedAt: dateTime(row.Accrued_At) ?? "", note
    } satisfies RebateAccrual);
  }
  w.rebateAccruals = byOrder(w.rebateAccruals, (r) => r.id);
  const rebateSetsOf = new Map<string, RebatePostingSet[]>();
  for (const { id, row } of rebateSetRows) {
    const owner = afterLead(row.Settlement_Title);
    const set: RebatePostingSet = { ...postingSetOf(id, row, inv.parkStatus(row.Park_Status) ?? "not_parked"), id, activityId: owner, source: "rebate_settlement" };
    rebateSetsOf.set(owner, [...(rebateSetsOf.get(owner) ?? []), set]);
  }
  for (const { id, row } of all("rebateSettlement")) {
    const { state, step } = processState(row);
    const stageCode: RebateStageCode = state === "completed" ? "REB.DONE" : ((step === null ? null : (stepDef("rebateSettlement", step)?.code as RebateStageCode | undefined)) ?? "REB.FIN");
    const accrualIds = w.rebateAccruals.filter((r) => r.settlementId === id).map((r) => r.id);
    const createdAt = w.rebateAccruals.filter((r) => r.settlementId === id).map((r) => r.accruedAt).sort()[0] ?? dateTime(row._created_at) ?? "";
    const postingSets = byOrder(rebateSetsOf.get(id) ?? [], (x) => x.attempt);
    const moved = activityFor(id, (a) => a.startsWith("rebate.")).at(-1);
    const last = postingSets.at(-1);
    w.rebateSettlements.push({
      id, agreementId: ref(row.Agreement, "agreement") ?? "", principalId: ref(row.Principal, "principal") ?? "", customerAccountId: ref(row.Customer_Account, "retailPartner") ?? "",
      legalEntityId: ref(row.Legal_Entity, "legalEntity") ?? "", periodKey: text(row.Period_Key) ?? "", periodStart: date(row.Period_Start) ?? "", periodEnd: date(row.Period_End) ?? "",
      settlementKey: text(row.Settlement_Key) ?? "", accrualIds, totalGross: aed(row.Total_Gross) ?? 0, totalBase: aed(row.Total_Base) ?? 0, totalTax: aed(row.Total_Tax) ?? 0,
      principalShare: aed(row.Principal_Share) ?? 0, distributorShare: aed(row.Distributor_Share) ?? 0, stageCode,
      stageEnteredAt: moved?.at ?? (stageCode === "REB.DONE" || stageCode === "REB.ERP" ? (last?.postedAt ?? null) : stageCode === "REB.POST_APPR" ? (last?.parkedAt ?? null) : createdAt) ?? createdAt,
      createdAt, financeComments: text(row.Finance_Comments), reviewedById: text(row.Reviewed_By_Person), reviewedAt: dateTime(row.Reviewed_At), postingSets, erpDocNumbers: text(row.ERP_Doc_Numbers),
      postedAt: dateTime(row.Posted_At), remarks: text(row.Remarks)
    } satisfies RebateSettlement);
  }
  w.rebateSettlements = byOrder(w.rebateSettlements, (r) => r.id);

  for (const x of activityRefs) x.entry.recordRef = resolveRef(x.type, x.number, `activity ${x.entry.id}`);
  w.activity = byOrder(activity, (e) => e.id);
  return { world: w, ids, warnings, activityIdFloor: activityIdFloorOf(raw.activityLog ?? []) };
}
