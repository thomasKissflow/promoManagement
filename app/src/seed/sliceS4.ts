// Seed slice S4 (rebase design v2 §8.1, Phase 4; scope list 2026-10-20): four change requests and two deductions, on
// top of S3. It changes no existing record: the cancels are recorded and wait for the activity's step holder to apply
// them (M2, design §2.5: the requester does not hold the step), the revise is a draft, and the claims are recorded on
// their deductions (a link or a retroactive activity is applied at DED.DONE, design §2.7 step 6). So no Acts 1–9 story
// number moves; the side trips apply them live. Every verdict, claimer list and class comes from the engines.
//
// - CHG-2026-0001 Cancel before the start: New Year Juice Stack (PRM-2026-0158, on hold), raised by Grace Mathew
//   (level 2 of record); agreement issued, so applying it goes to the cancellation approver (level 3).
// - CHG-2026-0002 Cancel during the campaign: Crisps Bulk Rebate (PRM-2026-0150, in market), raised by Khalid Nasser,
//   the level-2 person from the directory (the activity has no level 2 of record); the customer is notified.
// - CHG-2026-0003 Cancel after the end: Bars Back to School (PRM-2026-0144, ended 10 Sep, no line proof), raised by
//   Grace Mathew; the finance controller decides first, then level 3.
// - CHG-2026-0004 Revise (draft): Spring Water Multipack (PRM-2026-0161, approved), dates a week later, by the initiator
//   Rania Aziz; dates only, so only the first level of record re-approves (level 4: it was routed before the rebase).
// - SQ-DN-3296 (Souqline, North): two unmatched lines; Khalid Nasser claimed AED 12,000 to Soap Bulk Deal
//   (PRM-2026-0151); Partially claimed, AED 6,600 waits at Close.
// - DF-CLM-0607 (Dunefresh, South): one unmatched tasting line, AED 9,800, at the sales unit claim with nothing claimed:
//   the "unclaimed → claim → retroactive" side trip.
// Kept out of buildSeedWorld until the Phase 4 services and the Kissflow mapping land (T4.2 part 2), as S3 kept the
// portal claim out until its screens landed: there it becomes `w.changeRequests = applySliceS4(w)`.
import type { ChangeRequest, Claim, ClaimLine, DeductionFields, Id, IsoDateTime, TradeActivity, World } from "@/domain/types";
import {
  cancelEligibility, checkDeductionClaim, claimDueAt, claimOutcome, deductionClaimers, isTradeActivity, matchDeductionLine, reviseEligibility, routeAfterMatch, type ChangeCheckInput
} from "@/domain/engines";
import { at } from "./constants";

export const S4_CHANGE_IDS = ["CHG-2026-0001", "CHG-2026-0002", "CHG-2026-0003", "CHG-2026-0004"] as const;
export const S4_DEDUCTION_IDS = ["SQ-DN-3296", "DF-CLM-0607"] as const;

type CancelRow = { id: Id; activityId: Id; requesterId: Id; at: IsoDateTime; reason: string };
const CANCELS: CancelRow[] = [
  { id: "CHG-2026-0001", activityId: "PRM-2026-0158", requesterId: "ps-grace", at: at("2026-09-23", "16:20"), reason: "Dunefresh confirmed its January planogram drops the juice stacks; cancel before the start." },
  { id: "CHG-2026-0002", activityId: "PRM-2026-0150", requesterId: "ps-khalid", at: at("2026-09-23", "11:05"), reason: "Souqline closed two branches for refit: the volume tiers cannot be reached this campaign." },
  { id: "CHG-2026-0003", activityId: "PRM-2026-0144", requesterId: "ps-grace", at: at("2026-09-22", "15:40"), reason: "The second display wave never ran; Dunefresh agreed to cancel the activity after the end." }
];
const REVISE = {
  id: "CHG-2026-0004", activityId: "PRM-2026-0161", requesterId: "ps-rania", at: at("2026-09-23", "10:15"),
  newStart: at("2027-04-08"), newEnd: at("2027-05-07"), reason: "Palmgate moved its spring catalogue by a week."
};

function find<T extends { id: string }>(xs: readonly T[], id: string, what: string): T {
  const x = xs.find((y) => y.id === id);
  if (x === undefined) throw new Error(`slice S4: unknown ${what} ${id}`);
  return x;
}
const activityOf = (w: World, id: Id): TradeActivity => {
  const p = find(w.promotions, id, "activity");
  if (!isTradeActivity(p)) throw new Error(`slice S4: ${id} is not a trade activity`);
  return p;
};
const checkInput = (w: World, a: TradeActivity, requesterId: Id, asOf: IsoDateTime, crs: ChangeRequest[], selfId: Id): ChangeCheckInput => ({
  activity: a, activityLines: w.promotionLines.filter((l) => l.promotionId === a.id), requesterId, asOf, data: w, claims: w.claims, changeRequests: crs, selfId
});

function changeRequests(w: World): ChangeRequest[] {
  const out: ChangeRequest[] = [];
  for (const r of CANCELS) {
    const a = activityOf(w, r.activityId);
    const ok = cancelEligibility(checkInput(w, a, r.requesterId, r.at, out, r.id));
    if (!ok.eligible || ok.applyMode !== "m2") throw new Error(`slice S4: ${r.id} is not an M2 cancel: ${ok.summary}`);
    out.push({
      id: r.id, stageCode: "CHG.DONE", changeType: "cancel", targetActivityId: a.id, requesterId: r.requesterId, createdAt: r.at, submittedAt: r.at, reason: r.reason, reasonToRevise: null,
      newStart: null, newEnd: null, newSubTypeId: null, lineChanges: [], eligibilityResult: ok.summary, applyMode: ok.applyMode, cancelPhase: ok.phase, revisionScope: null
    });
  }
  const a = activityOf(w, REVISE.activityId);
  const request = { newStart: REVISE.newStart, newEnd: REVISE.newEnd, newSubTypeId: null, lineChanges: [], reasonToRevise: REVISE.reason };
  const ok = reviseEligibility({ ...checkInput(w, a, REVISE.requesterId, REVISE.at, out, REVISE.id), request });
  if (!ok.eligible) throw new Error(`slice S4: ${REVISE.id} is not eligible: ${ok.summary}`);
  out.push({
    id: REVISE.id, stageCode: "CHG.REQ", changeType: "revise", targetActivityId: a.id, requesterId: REVISE.requesterId, createdAt: REVISE.at, submittedAt: null, reason: null,
    reasonToRevise: REVISE.reason, newStart: REVISE.newStart, newEnd: REVISE.newEnd, newSubTypeId: null, lineChanges: [], eligibilityResult: ok.summary, applyMode: null, cancelPhase: null,
    revisionScope: ok.scope
  });
  return out;
}

type LineRow = Pick<ClaimLine, "mechanicId" | "description" | "retailerRef" | "claimedAmount" | "claimedQty"> & { period: [string, string]; brandId: Id | null };
type DeductionRow = {
  id: Id; partnerId: Id; principalId: Id; channel: "whatsapp" | "email"; received: IsoDateTime; matchedAt: IsoDateTime; lines: LineRow[];
  claim: { claimerId: Id; activityId: Id; amount: number; description: string; at: IsoDateTime } | null;
};
const DEDUCTIONS: DeductionRow[] = [
  {
    id: "SQ-DN-3296", partnerId: "rp-souqline", principalId: "pr-verdalia", channel: "whatsapp", received: at("2026-09-16", "10:20"), matchedAt: at("2026-09-16", "10:45"),
    lines: [
      { mechanicId: "mech-foc", description: "Bulk deal free goods, Pure range, 10–20 Sep (no SKU stated)", retailerRef: "SQ-3296-1", period: ["2026-09-10", "2026-09-20"], claimedQty: 1, claimedAmount: 12_000, brandId: "br-verdalia-pure" },
      { mechanicId: "mech-display", description: "Entrance pallet rental, September", retailerRef: "SQ-3296-2", period: ["2026-09-01", "2026-09-30"], claimedQty: 1, claimedAmount: 6_600, brandId: null }
    ],
    claim: { claimerId: "ps-khalid", activityId: "PRM-2026-0151", amount: 12_000, description: "Pure range free goods under the Soap Bulk Deal, 10–20 Sep", at: at("2026-09-21", "14:30") }
  },
  {
    id: "DF-CLM-0607", partnerId: "rp-dunefresh", principalId: "pr-halden", channel: "email", received: at("2026-09-18", "09:40"), matchedAt: at("2026-09-18", "10:05"),
    lines: [{ mechanicId: "mech-sampling", description: "Weekend tasting stand, Halden Spring, 15–20 Sep", retailerRef: "DF-0607-1", period: ["2026-09-15", "2026-09-20"], claimedQty: 6, claimedAmount: 9_800, brandId: "br-halden-spring" }],
    claim: null
  }
];

function addDeduction(w: World, row: DeductionRow): void {
  const partner = find(w.retailPartners, row.partnerId, "retail partner");
  const ext = partner.claimFormat === "excel_claim" ? "xlsx" : partner.claimFormat === "scanned_image" ? "jpg" : "pdf";
  const total = row.lines.reduce((s, l) => s + l.claimedAmount, 0);
  const claim: Claim = {
    id: row.id, partnerId: row.partnerId, principalId: row.principalId, promotionId: null, format: partner.claimFormat ?? "pdf_deduction_note", language: "en",
    channel: row.channel === "whatsapp" ? "whatsapp_inbox" : "email_inbox", sourceDocumentName: `${row.id}.${ext}`, receivedAt: row.received, documentTotal: total, intakeConfidence: null,
    intakeSource: "manual", status: "open"
  };
  const lines: ClaimLine[] = row.lines.map((l, i) => ({
    id: `${row.id}-L${i + 1}`, claimId: row.id, lineNo: i + 1, promotionId: null, promotionLineIds: [], mechanicId: l.mechanicId, skuId: null, storeIds: [], description: l.description,
    retailerRef: l.retailerRef, periodStart: at(l.period[0]), periodEnd: at(l.period[1]), claimedQty: l.claimedQty, claimedAmount: l.claimedAmount, acceptedAmount: 0, disputedAmount: 0,
    recoveredAmount: 0, writtenOffAmount: 0,
    match: { matchStatus: "unmatched", matchReason: "", duplicateOfLineId: null, invoiceNo: l.retailerRef, brandId: l.brandId, decidedBy: null, decidedAt: null }
  }));
  w.claims.push(claim);
  w.claimLines.push(...lines);
  // The matching engine decides each line; S4's lines are the remainder nothing matched.
  for (const l of lines) {
    const m = matchDeductionLine(w, l.id);
    if (m.status !== "unmatched") throw new Error(`slice S4: ${l.id} matches ${m.activityId ?? "a duplicate"}, not nothing`);
    Object.assign(l.match ?? {}, { matchReason: m.reason });
  }
  const suspected = [partner.salesUnitId].filter((x): x is Id => typeof x === "string");
  const claimers = deductionClaimers({ suspectedSalesUnitIds: suspected }, row.principalId, w, row.matchedAt);
  const base: DeductionFields = {
    stageCode: "DED.UNIT_CLAIM", stageEnteredAt: row.matchedAt, channel: row.channel, channelNote: null, settlementAccount: partner.settlementAccount ?? null, statementReference: row.id,
    statementAmount: total, statementDate: row.received, description: null, suspectedSalesUnitIds: suspected,
    claimDocument: { id: `CD-${row.id}`, channel: row.channel, documentName: claim.sourceDocumentName, receivedAt: row.received, uploadedBy: { kind: "human", personId: "ps-mariam" } },
    supportingDocumentRef: null, matchedAmount: 0, duplicateAmount: 0, unmatchedAmount: total, claimedAmount: 0, claimerIds: claimers.personIds, forceSubmitted: false, claimRoute: null,
    classification: null, closeOutcome: null, linkedActivityIds: [], linkedAt: null, proposedActivityId: null, preRebase: false, claim: null,
    claimDueAt: claimDueAt(row.matchedAt, w.policySettings)
  };
  const route = routeAfterMatch(base, claimers.personIds);
  if (route.next !== "DED.UNIT_CLAIM") throw new Error(`slice S4: ${row.id} does not reach the sales unit claim: ${claimers.note}`);
  base.claimRoute = route.claimRoute;
  base.classification = claimOutcome(base, null, { forced: false }).classification;
  claim.deduction = base;
  if (row.claim === null) return;
  const c = { kind: "link" as const, ...row.claim, principalId: null, brandId: null, activityTypeId: null, cofundingPct: null };
  const target = activityOf(w, row.claim.activityId);
  const issues = checkDeductionClaim({ deduction: { id: claim.id, partnerId: claim.partnerId, deduction: base }, claim: c, target, targetLines: w.promotionLines.filter((l) => l.promotionId === target.id), world: w });
  if (issues.length > 0) throw new Error(`slice S4: the claim on ${row.id} is refused: ${issues.join(" ")}`);
  const { next, ...outcome } = claimOutcome(base, c, { forced: false });
  // As claimDeduction records it: the claimer's link is a proposal on the deduction for the analyst (Link_Status Proposed).
  claim.promotionId = target.id;
  claim.deduction = { ...base, ...outcome, stageCode: next, stageEnteredAt: row.claim.at, proposedActivityId: target.id, linkStatus: "proposed", linkedById: row.claim.claimerId };
}

/** Applies slice S4 to the assembled S3 world in place (two deductions and their lines) and returns its four change requests. */
export function applySliceS4(w: World): ChangeRequest[] {
  for (const row of DEDUCTIONS) if (!w.claims.some((c) => c.id === row.id)) addDeduction(w, row);
  return changeRequests(w);
}
