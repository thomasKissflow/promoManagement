// Seed slice S3 (rebase design v2 §8.1, Phase 3; checklist §2): the deductions, their line matches and decisions, the
// posting rounds and the dispute routes, on top of S2. Additive and idempotent: it moves no S2 activity backwards and
// keeps every story number. Every computed value comes from the engines, run on the assembled world.
//
// What changes on the spine:
// - The 12 claims read as PG Deductions (D53): six decided before the rebase at DED.DONE, the six overnight ones at
//   DED.MATCH with the Exception Queue Worker's proposed links (D55: it proposes, never applies).
// - Every claim line carries its match (Matched / Duplicate / Unmatched, D58), invoice no., brand and the line decision of
//   record (the Settler cleared the overnight lines at the old settlement times, so the claim cycle stays 4.2 days).
// - The 14 settlements read as PG Posting Sets (D54): eight posted pre-rebase rounds and the six overnight ones reversed
//   before posting ("superseded by the rebase"), each with its documents from the Phase 1 split (fund check NA for history).
// - PRM-2026-0145 moves EXEC → FIN: SQ-DN-3290 (decided 22 Sep) is linked; the open over-claim dispute keeps finance
//   review with the analyst.
// - Each dispute carries its PG Dispute Route (D59).
// The legacy claim, line, settlement and credit-note values stay what the unrebuilt screens read until T3.4 (D62, D74).
// The Palmgate portal claim (D65) is built here but kept out of the world until the deduction screens land (T3.4, D75):
// a thirteenth claim now would move the legacy inbox and cockpit counts the unrebuilt screens and their specs assert.
// Matching and round numbering follow D76; the fund check reads the fund position of D73.
import type {
  Actor, Claim, ClaimLine, ClaimLineMatchFields, DeductionChannel, DeductionFields, DeductionStageCode, Id, IsoDateTime, MatchStatus, PostingSetFields, Promotion, Settlement, TradeActivity, World
} from "@/domain/types";
import {
  classifyDeduction, cofundingInitialOnEntry, customerDisputeRouting, deductionLinkPatch, isTradeActivity, matchDeductionLine, nextPostingRound, postingSetFrom, previewRound,
  principalOrigin, recordedMatchStatus, roundLinesOf, undecidedAmount
} from "@/domain/engines";
import { at } from "./constants";

type DeductionRow = { channel: DeductionChannel; channelNote?: string; stage: DeductionStageCode };

/** Checklist §2.2. The six overnight deductions are at matching with a proposed link; the rest are history. */
export const S3_DEDUCTIONS: Record<string, DeductionRow> = {
  "DF-CLM-0588": { channel: "email", stage: "DED.DONE" },
  "DN-PG-2187": { channel: "email", stage: "DED.DONE" },
  "DN-PG-2244": { channel: "email", stage: "DED.DONE" },
  "DF-CLM-0590": { channel: "email", stage: "DED.DONE" },
  "DN-PG-2263": { channel: "email", stage: "DED.DONE" },
  "SQ-DN-3290": { channel: "whatsapp", stage: "DED.DONE" },
  "DN-PG-2291": { channel: "statement", stage: "DED.MATCH" },
  "DF-CLM-0612": { channel: "email", channelNote: "Excel attachment", stage: "DED.MATCH" },
  "DF-CLM-0613": { channel: "email", stage: "DED.MATCH" },
  "SQ-DN-3307": { channel: "whatsapp", stage: "DED.MATCH" },
  "DF-CLM-0614": { channel: "email", stage: "DED.MATCH" },
  "DF-CLM-0615": { channel: "email", stage: "DED.MATCH" }
};

/** PRM-2026-0145 at finance review: SQ-DN-3290 linked after its decision on 22 Sep (12:00), so finance review opened at 12:05. */
export const S3_FIN = { activityId: "PRM-2026-0145", deductionId: "SQ-DN-3290", linkedAt: at("2026-09-22", "12:05") } as const;
/** When the rebase reseed reversed the never-posted overnight settlements (before the demo morning). */
export const S3_REVERSED_AT = at("2026-09-24", "06:30");
export const S3_REVERSAL_REASON = "Superseded by the rebase: cleared lines post at posting approval.";

const claimIntake: Actor = { kind: "agent", agent: "claim_intake" };

function find<T extends { id: string }>(xs: readonly T[], id: string, what: string): T {
  const x = xs.find((y) => y.id === id);
  if (x === undefined) throw new Error(`slice S3: unknown ${what} ${id}`);
  return x;
}
const activityOf = (w: World, id: Id): TradeActivity => {
  const p = find(w.promotions, id, "activity");
  if (!isTradeActivity(p)) throw new Error(`slice S3: ${id} is not a trade activity`);
  return p;
};

/** The line decision of record: the latest settlement or dispute on a fully decided line (D55); null while undecided. */
function decisionOf(w: World, line: ClaimLine): { by: Actor; at: IsoDateTime } | null {
  if (undecidedAmount(line) > 0) return null;
  const events = [
    ...w.settlements.filter((s) => s.allocations.some((a) => a.lineId === line.id)).map((s) => ({ by: s.approvedBy, at: s.approvedAt })),
    ...w.disputes.filter((d) => d.claimLineId === line.id).map((d) => ({ by: d.raisedBy, at: d.raisedAt }))
  ].sort((a, b) => a.at.localeCompare(b.at));
  return events.at(-1) ?? null;
}

/** The brand the line states: its SKU's brand, else the brand of the activity lines it was read against. */
function statedBrand(w: World, line: ClaimLine): Id | null {
  if (line.skuId !== null) return find(w.skus, line.skuId, "SKU").brandId;
  const first = w.promotionLines.find((l) => line.promotionLineIds.includes(l.id));
  return first?.tradeLine?.brandId ?? null;
}

function moveToFinance(w: World): void {
  const act = activityOf(w, S3_FIN.activityId);
  const claim = find(w.claims, S3_FIN.deductionId, "deduction");
  const lines = w.promotionLines.filter((l) => l.promotionId === act.id);
  const patch = deductionLinkPatch({
    activity: act,
    activityLines: lines,
    deduction: { id: claim.id, statementReference: claim.id, statementAmount: claim.documentTotal, documentName: claim.sourceDocumentName },
    matchedLines: w.claimLines.filter((l) => l.claimId === claim.id && l.match?.matchStatus === "matched")
  });
  for (const l of lines) if (patch.lineClaims[l.id] !== undefined && l.tradeLine !== undefined) l.tradeLine.claim = patch.lineClaims[l.id];
  const ta = act.tradeActivity;
  const principal = find(w.principals, act.principalId, "principal");
  const entity = find(w.legalEntities, ta.legalEntityId, "legal entity");
  act.tradeActivity = {
    ...ta,
    stageCode: "ACT.FIN",
    stageEnteredAt: S3_FIN.linkedAt,
    cofundingInitial: cofundingInitialOnEntry(ta),
    deduction: patch.deduction,
    finance: { ...ta.finance, claimTotalGross: patch.totals.gross, claimBase: patch.totals.base, claimTax: patch.totals.tax, principalOrigin: principalOrigin(principal, entity) }
  };
}

function postingRounds(w: World): void {
  const byActivity = new Map<Id, Settlement[]>();
  for (const s of w.settlements) {
    const activityId = s.claimId === null ? null : find(w.claims, s.claimId, "claim").promotionId;
    if (activityId === null) continue;
    byActivity.set(activityId, [...(byActivity.get(activityId) ?? []), s]);
  }
  for (const [activityId, sets] of byActivity) {
    const act = activityOf(w, activityId);
    const activityLines = w.promotionLines.filter((l) => l.promotionId === activityId);
    const partner = find(w.retailPartners, act.partnerId, "retail partner");
    // Posted rounds first by approval date, then the reversed ones as the next round's attempts (D67 numbering).
    const ordered = [...sets].sort((a, b) => Number(b.status === "posted") - Number(a.status === "posted") || a.approvedAt.localeCompare(b.approvedAt));
    // Numbered from the sets assigned in this pass only, so applying the slice again gives the same rounds (idempotent).
    const assigned: PostingSetFields[] = [];
    for (const s of ordered) {
      const posted = s.status === "posted";
      const next = nextPostingRound(assigned, activityId);
      const preview = previewRound(act, roundLinesOf(s, w.claimLines), activityLines, w, null);
      if (preview.status !== "ready") throw new Error(`slice S3: ${s.id} does not split: ${preview.issues.join(" ")}`);
      const cn = find(w.creditNotes, s.creditNoteId, "credit note");
      s.postingSet = postingSetFrom(preview, {
        setId: s.id, activity: act, round: next.round, attempt: next.attempt, parkStatus: posted ? "posted" : "reversed", creditNoteId: cn.id, preRebase: true,
        parkedAt: posted ? s.approvedAt : null, postedAt: posted ? cn.issuedAt : null, postedById: null, customerAccount: partner.settlementAccount ?? null,
        reversal: posted ? undefined : { reason: S3_REVERSAL_REASON, at: S3_REVERSED_AT }
      });
      assigned.push(s.postingSet);
    }
  }
}

function deductionFields(w: World, c: Claim, row: DeductionRow): DeductionFields {
  const lines = w.claimLines.filter((l) => l.claimId === c.id).sort((a, b) => a.lineNo - b.lineNo);
  const amountOf = (s: MatchStatus) => lines.filter((l) => l.match?.matchStatus === s).reduce((a, l) => a + l.claimedAmount, 0);
  const done = row.stage === "DED.DONE";
  const decided = lines.map((l) => l.match?.decidedAt ?? null).filter((x): x is IsoDateTime => x !== null).sort();
  const firstMatch = w.matchResults.find((m) => m.claimLineId === lines[0]?.id)?.matchedAt ?? c.receivedAt;
  const linkedAt = c.id === S3_FIN.deductionId ? S3_FIN.linkedAt : done ? (decided[0] ?? null) : null;
  const proposed = done ? null : (lines.map((l) => matchDeductionLine(w, l.id)).find((m) => m.status === "matched")?.activityId ?? null);
  if (!done && proposed !== c.promotionId) throw new Error(`slice S3: ${c.id} matches ${proposed ?? "nothing"}, not ${c.promotionId}`);
  const matched = amountOf("matched");
  const unmatched = amountOf("unmatched");
  const partner = find(w.retailPartners, c.partnerId, "retail partner");
  return {
    stageCode: row.stage,
    stageEnteredAt: done ? (decided.at(-1) ?? c.receivedAt) : firstMatch,
    channel: row.channel,
    channelNote: row.channelNote ?? null,
    settlementAccount: partner.settlementAccount ?? null,
    statementReference: c.id,
    statementAmount: c.documentTotal,
    statementDate: c.receivedAt,
    description: null,
    suspectedSalesUnitIds: [],
    claimDocument: { id: `CD-${c.id}`, channel: row.channel, documentName: c.sourceDocumentName, receivedAt: c.receivedAt, uploadedBy: claimIntake },
    supportingDocumentRef: null,
    matchedAmount: matched,
    duplicateAmount: amountOf("duplicate"),
    unmatchedAmount: unmatched,
    claimedAmount: 0,
    claimerIds: [],
    forceSubmitted: false,
    claimRoute: null,
    classification: done ? classifyDeduction({ matched, unmatched }) : null,
    closeOutcome: null,
    linkedActivityIds: done && c.promotionId !== null ? [c.promotionId] : [],
    linkedAt,
    proposedActivityId: proposed,
    preRebase: done
  };
}

/** Applies slice S3 to the assembled S2 world, in place. */
export function applySliceS3(w: World): void {
  // 1. What each line states (invoice no., brand) and its decision of record.
  for (const l of w.claimLines) {
    const decision = decisionOf(w, l);
    const match: ClaimLineMatchFields = { matchStatus: "unmatched", matchReason: "", duplicateOfLineId: null, invoiceNo: l.retailerRef, brandId: statedBrand(w, l), decidedBy: decision?.by ?? null, decidedAt: decision?.at ?? null };
    l.match = match;
  }
  // 2. PRM-2026-0145 to finance review (before matching, so SQ-DN-3307 sees it at finance review).
  for (const l of w.claimLines.filter((x) => x.claimId === S3_FIN.deductionId)) Object.assign(l.match as ClaimLineMatchFields, { matchStatus: recordedMatchStatus(w, l) });
  moveToFinance(w);
  // 3. Match status: the matching engine for deductions at matching, the record for history (D64).
  for (const c of w.claims) {
    const row = S3_DEDUCTIONS[c.id];
    if (row === undefined) throw new Error(`slice S3: no deduction row for ${c.id}`);
    for (const l of w.claimLines.filter((x) => x.claimId === c.id)) {
      const m = l.match as ClaimLineMatchFields;
      if (row.stage === "DED.MATCH") {
        const r = matchDeductionLine(w, l.id);
        Object.assign(m, { matchStatus: r.status, matchReason: r.reason, duplicateOfLineId: r.duplicateOfLineId });
      } else {
        const status = recordedMatchStatus(w, l);
        Object.assign(m, { matchStatus: status, matchReason: status === "matched" ? `Matched before the rebase to ${l.promotionId} (${l.promotionLineIds.length === 1 ? l.promotionLineIds[0] : `${l.promotionLineIds.length} lines`}).` : "Not matched before the rebase.", duplicateOfLineId: null });
      }
    }
  }
  // 4. The deduction fields.
  for (const c of w.claims) c.deduction = deductionFields(w, c, S3_DEDUCTIONS[c.id]);
  // 5. Posting rounds.
  postingRounds(w);
  // 6. Dispute routes.
  for (const d of w.disputes) {
    // A line dispute routes by its deduction's activity; a claim-pack dispute by the pack's activity (one per pack in the seed).
    const claim = d.claimId === null ? undefined : w.claims.find((c) => c.id === d.claimId);
    const pack = d.claimPackId === null ? undefined : w.claimPacks.find((x) => x.id === d.claimPackId);
    const activityId = claim?.promotionId ?? (pack?.promotionIds.length === 1 ? pack.promotionIds[0] : null);
    const p: Promotion | undefined = activityId === null ? undefined : w.promotions.find((x) => x.id === activityId);
    const route = customerDisputeRouting(d, w.disputeRoutes, p !== undefined && isTradeActivity(p) ? p : null, w, d.raisedAt);
    if (route !== null) d.route = route;
  }
}

// ── The portal claim (D65), built here and kept out of the world until T3.4 ─────────────────────────────────────────

export const PORTAL_CLAIM_ID = "PC-PG-3001";
/** Received after the overnight window (Claim Intake ran 22:14–00:12) and before the demo morning. */
export const PORTAL_CLAIM_RECEIVED = at("2026-09-24", "08:40");

/** One Palmgate portal claim against Back to School Hair Care, read by Claim Intake in the analyst's session, waiting at intake. */
export function portalClaim(w: Pick<World, "promotions" | "retailPartners">): { claim: Claim; lines: ClaimLine[] } {
  const p = find(w.promotions, "PRM-2026-0149", "activity");
  const partner = find(w.retailPartners, p.partnerId, "retail partner");
  const uploadedBy: Actor = { kind: "human", personId: "ps-faisal" };
  const line: ClaimLine = {
    id: `${PORTAL_CLAIM_ID}-L1`, claimId: PORTAL_CLAIM_ID, lineNo: 1, promotionId: null, promotionLineIds: [], mechanicId: "mech-price-off", skuId: "sku-vb-ash", storeIds: [],
    description: "Price-off Botanics Argan Shampoo, 24 Aug–20 Sep", retailerRef: "PG-PO-7864", periodStart: at("2026-08-24"), periodEnd: at("2026-09-20"), claimedQty: 1_850, claimedAmount: 51_800,
    acceptedAmount: 0, disputedAmount: 0, recoveredAmount: 0, writtenOffAmount: 0,
    match: { matchStatus: "unmatched", matchReason: "Not matched yet: the deduction is at intake.", duplicateOfLineId: null, invoiceNo: "PG-PO-7864", brandId: "br-verdalia-botanics", decidedBy: null, decidedAt: null }
  };
  const claim: Claim = {
    id: PORTAL_CLAIM_ID, partnerId: partner.id, principalId: p.principalId, promotionId: null, format: partner.claimFormat ?? "pdf_deduction_note", language: "en+ar", channel: "partner_upload",
    sourceDocumentName: `${PORTAL_CLAIM_ID}.pdf`, receivedAt: PORTAL_CLAIM_RECEIVED, documentTotal: 51_800, intakeConfidence: 0.97, intakeSource: "ai", status: "open",
    deduction: {
      stageCode: "DED.INTAKE", stageEnteredAt: PORTAL_CLAIM_RECEIVED, channel: "portal_claim", channelNote: null, settlementAccount: partner.settlementAccount ?? null, statementReference: PORTAL_CLAIM_ID,
      statementAmount: 51_800, statementDate: PORTAL_CLAIM_RECEIVED, description: "Portal claim from the retail partner", suspectedSalesUnitIds: [],
      claimDocument: { id: `CD-${PORTAL_CLAIM_ID}`, channel: "portal_claim", documentName: `${PORTAL_CLAIM_ID}.pdf`, receivedAt: PORTAL_CLAIM_RECEIVED, uploadedBy }, supportingDocumentRef: null,
      matchedAmount: 0, duplicateAmount: 0, unmatchedAmount: 0, claimedAmount: 0, claimerIds: [], forceSubmitted: false, claimRoute: null, classification: null, closeOutcome: null,
      linkedActivityIds: [], linkedAt: null, proposedActivityId: null, preRebase: false
    }
  };
  return { claim, lines: [line] };
}

/** The world with the portal claim added (tests and, from T3.4, the seed). */
export function withPortalClaim(w: World): World {
  const { claim, lines } = portalClaim(w);
  return { ...w, claims: [...w.claims, claim], claimLines: [...w.claimLines, ...lines] };
}
