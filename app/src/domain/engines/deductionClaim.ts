// The deduction claim loop and close outcomes (rebase design v2 §2.7 steps 3–6, Phase 4). An unmatched remainder goes
// to "Sales unit review and claim" (Claim_Route = Sales unit) when claimers resolve: the directory persons whose scope
// covers the suspected sales units, positions filtered by deduction.claimerPositions. A claimer claims once (the POC
// keeps one claim round, scope list): link an activity of the account, or propose a retroactive activity. The
// over-claim guard keeps the claim within what is left to claim, so matched + claimed never exceeds the statement. The
// deduction is then classified Matched / Partially claimed / Unclaimed and closes the rest: Dispute, Charge-back or
// Write-off (a write-off adds Commercial Finance's approval). A retroactive activity is drafted from the claim with
// Origin Retroactive and Claim_Source Deduction: with no levels to run it goes straight to finance review (scope list).
// Pure: asOf is passed in.
import {
  type ActivityDeductionLink, type Aed, type Claim, type ClaimLine, type DeductionClaim, type DeductionClassification, type DeductionCloseOutcome, type DeductionFields,
  type DeductionStageCode, type Id, type IsoDateTime, type PromotionLine, type TradeActivity, type World
} from "@/domain/types";
import { addDays } from "@/lib/time";
import { inWindow, n, round, sum } from "./common";
import { accountMatches, executionClaimedLines, linkRefusal } from "./deductionMatch";
import { settingValue } from "./settings";

/** The Claim_Route list value that sends a remainder to the sales unit claim. */
export const CLAIM_ROUTE_SALES_UNIT = "Sales unit";
const FAR_FUTURE = "9999-12-31T00:00:00+04:00";
const aed = (x: number): string => `AED ${n(x)}`;

export type ClaimerData = Pick<World, "approverDirectory" | "people" | "policySettings" | "salesUnits">;

export interface Claimers {
  personIds: Id[];
  rowIds: Id[];
  note: string;
}

/**
 * Claimers (design §2.7 step 3, reference D1 narrowed): active primary directory rows of a claimer position whose sales
 * unit is one of the suspected units, for every principal or the deduction's own; persons who left are skipped.
 * Catch-all rows (no unit) are not claimers: they would add every backup (the reference's 7–8 claimers per item).
 */
export function deductionClaimers(d: Pick<DeductionFields, "suspectedSalesUnitIds">, principalId: Id | null, data: ClaimerData, asOf: IsoDateTime): Claimers {
  const positions = settingValue(data.policySettings, "deduction.claimerPositions");
  const rows = data.approverDirectory.filter(
    (r) =>
      r.status === "active" && r.roleType === "primary" && positions.includes(r.position) && (r.processScope === "all" || r.processScope === "deduction") &&
      inWindow(asOf, r.effectiveFrom, r.effectiveTo ?? FAR_FUTURE) && r.salesUnitId !== null && d.suspectedSalesUnitIds.includes(r.salesUnitId) &&
      (r.principalId === null || r.principalId === principalId) && (data.people.find((p) => p.id === r.personId)?.status ?? "active") === "active"
  );
  const ordered = [...rows].sort((a, b) => positions.indexOf(a.position) - positions.indexOf(b.position) || a.key.localeCompare(b.key));
  const personIds = [...new Set(ordered.map((r) => r.personId))];
  const units = d.suspectedSalesUnitIds.map((u) => data.salesUnits.find((s) => s.id === u)?.name ?? u).join(", ");
  const names = personIds.map((id) => data.people.find((p) => p.id === id)?.name ?? id).join(", ");
  return {
    personIds, rowIds: ordered.map((r) => r.id),
    note: units === "" ? "No suspected sales unit is set: the remainder goes to Close." : personIds.length === 0 ? `Nobody in the directory covers ${units}: the remainder goes to Close.` : `${names}: the directory's claimer positions for ${units}.`
  };
}

/** What is left to claim: the unmatched amount less the claim. */
export const claimRemainder = (d: Pick<DeductionFields, "unmatchedAmount" | "claimedAmount">): Aed => round(Math.max(0, d.unmatchedAmount - d.claimedAmount), 2);

/** Where matching sends the deduction in Phase 4: an unmatched remainder with claimers → the sales unit claim; else as in Phase 3. */
export function routeAfterMatch(d: Pick<DeductionFields, "unmatchedAmount" | "duplicateAmount">, claimerIds: readonly Id[]): { claimRoute: string | null; next: DeductionStageCode } {
  if (d.unmatchedAmount > 0 && claimerIds.length > 0) return { claimRoute: CLAIM_ROUTE_SALES_UNIT, next: "DED.UNIT_CLAIM" };
  return { claimRoute: null, next: d.unmatchedAmount > 0 || d.duplicateAmount > 0 ? "DED.CLOSE" : "DED.DONE" };
}

/** The claim window: the step's entry + deduction.claimWindowDays; the Deadline Shepherd force-submits after it. */
export const claimDueAt = (enteredAt: IsoDateTime, settings: World["policySettings"]): IsoDateTime => addDays(enteredAt, settingValue(settings, "deduction.claimWindowDays"));
export const claimWindowLapsed = (d: Pick<DeductionFields, "stageCode" | "claimDueAt">, asOf: IsoDateTime): boolean =>
  d.stageCode === "DED.UNIT_CLAIM" && d.claimDueAt != null && Date.parse(asOf) > Date.parse(d.claimDueAt);

/** DED.CLASSIFY after the claim: nothing left → Matched; something claimed → Partially claimed; nothing claimed → Unclaimed. */
export function classifyClaimed(d: Pick<DeductionFields, "unmatchedAmount" | "claimedAmount">): DeductionClassification {
  if (claimRemainder(d) <= 0) return "matched";
  return d.claimedAmount > 0 ? "partially_claimed" : "unclaimed";
}

/** After the claim (or the force-submit): a remainder or a duplicate → Close; else Completed. */
export const stageAfterClaim = (d: Pick<DeductionFields, "unmatchedAmount" | "claimedAmount" | "duplicateAmount">): DeductionStageCode =>
  claimRemainder(d) > 0 || d.duplicateAmount > 0 ? "DED.CLOSE" : "DED.DONE";

export type ClaimCheckWorld = Pick<World, "retailPartners" | "brands" | "activityTypes" | "policySettings" | "people">;

export interface ClaimCheckInput {
  deduction: Pick<Claim, "id" | "partnerId"> & { deduction: DeductionFields };
  claim: DeductionClaim;
  /** The activity a link names, with its lines (null for a retroactive claim). */
  target: TradeActivity | null;
  targetLines: readonly PromotionLine[];
  world: ClaimCheckWorld;
}

/** The claim's issues (empty = it may be submitted): the claimer, the over-claim guard, and the link or retroactive rules. */
export function checkDeductionClaim(i: ClaimCheckInput): string[] {
  const d = i.deduction.deduction;
  const c = i.claim;
  const issues: string[] = [];
  if (d.stageCode !== "DED.UNIT_CLAIM") issues.push(`${i.deduction.id} is not at the sales unit claim.`);
  if (!d.claimerIds.includes(c.claimerId)) issues.push(`${i.world.people.find((p) => p.id === c.claimerId)?.name ?? c.claimerId} is not a claimer of ${i.deduction.id}.`);
  if (d.claim != null) issues.push(`${i.deduction.id} is already claimed (one claim round).`);
  if (!(c.amount > 0)) issues.push("The claim amount must be above 0.");
  const left = round(d.unmatchedAmount - d.claimedAmount, 2);
  if (c.amount > left) {
    issues.push(
      `Over-claim: ${aed(c.amount)} is more than the ${aed(left)} left to claim (statement ${aed(d.statementAmount)}, matched ${aed(d.matchedAmount)}, duplicate ${aed(d.duplicateAmount)}).`
    );
  }
  if (c.description.trim() === "") issues.push("Say what the amount is for.");
  if (c.kind === "link") {
    const a = i.target;
    if (a === null || a.id !== c.activityId) issues.push("Name the activity the amount belongs to.");
    else {
      const refusal = linkRefusal(a);
      if (refusal !== null) issues.push(`${a.name} cannot take the claim: ${refusal}.`);
      if (!accountMatches(i.world, i.deduction.partnerId, d.settlementAccount, a)) issues.push(`${a.name} is not an activity of this account.`);
      if (executionClaimedLines(a, i.targetLines).length > 0) issues.push(`${a.name} is already claimed through execution: settle the existing claim or dispute the difference.`);
      if (a.tradeActivity.cancellation.activityCancelled) issues.push(`${a.name} has a cancellation open.`);
    }
  } else {
    if (c.principalId === null || c.brandId === null || c.activityTypeId === null) issues.push("A retroactive activity needs a principal, a brand and an activity type.");
    const brand = i.world.brands.find((b) => b.id === c.brandId);
    if (c.brandId !== null && (brand === undefined || brand.principalId !== c.principalId)) issues.push("The brand is not one of the principal's brands.");
    if (brand?.delisted === true) issues.push(`${brand.name} is delisted.`);
    if (c.activityTypeId !== null && i.world.activityTypes.find((t) => t.id === c.activityTypeId && t.status === "active") === undefined) issues.push("The activity type is not active.");
    if (c.cofundingPct === null || !(c.cofundingPct >= 0 && c.cofundingPct <= 100)) issues.push("Give the principal's co-funding (0–100%).");
    const capPct = settingValue(i.world.policySettings, "retro.capPct");
    const cap = round((d.statementAmount * capPct) / 100, 2);
    if (c.amount > cap) issues.push(`A retroactive activity is capped at ${capPct}% of the deduction (${aed(cap)}).`);
  }
  return issues;
}

/** What the claim writes on the deduction (DED.UNIT_CLAIM submit, or the force-submit with no claim): amounts, class, next step. */
export function claimOutcome(d: DeductionFields, claim: DeductionClaim | null, opts: { forced: boolean }): Pick<DeductionFields, "claim" | "claimedAmount" | "classification" | "forceSubmitted"> & { next: DeductionStageCode } {
  const claimedAmount = round(d.claimedAmount + (claim?.amount ?? 0), 2);
  const after = { ...d, claimedAmount };
  return { claim: claim ?? d.claim ?? null, claimedAmount, classification: classifyClaimed(after), forceSubmitted: opts.forced, next: stageAfterClaim(after) };
}

export interface ClosePlan {
  /** Close_Outcome values: Dispute whenever duplicates remain (always disputed), plus the remainder's outcome. */
  outcomes: DeductionCloseOutcome[];
  disputedAmount: Aed;
  chargeBackAmount: Aed;
  writeOffAmount: Aed;
  /** A write-off adds Commercial Finance's approval (BR8); otherwise the deduction completes. */
  next: "DED.WRITEOFF" | "DED.DONE";
}

/** DED.CLOSE (one outcome for the unclaimed remainder; duplicates are always disputed, design §2.7 step 4). */
export function closePlan(d: Pick<DeductionFields, "unmatchedAmount" | "claimedAmount" | "duplicateAmount">, outcome: DeductionCloseOutcome): ClosePlan {
  const remainder = claimRemainder(d);
  const dup = round(d.duplicateAmount, 2);
  const outcomes = [...new Set<DeductionCloseOutcome>([...(dup > 0 ? (["dispute"] as const) : []), ...(remainder > 0 ? [outcome] : [])])];
  return {
    outcomes,
    disputedAmount: round(dup + (outcome === "dispute" ? remainder : 0), 2),
    chargeBackAmount: outcome === "charge_back" ? remainder : 0,
    writeOffAmount: outcome === "write_off" ? remainder : 0,
    next: outcome === "write_off" && remainder > 0 ? "DED.WRITEOFF" : "DED.DONE"
  };
}

/** DED.WRITEOFF: Commercial Finance approves (→ Completed) or sends back to Close. */
export const stageAfterWriteOff = (decision: "approve" | "send_back"): DeductionStageCode => (decision === "approve" ? "DED.DONE" : "DED.CLOSE");

// ── The retroactive draft ──────────────────────────────────────────────────────────────────────────────────────

export type RetroWorld = Pick<World, "brands" | "supportEnvelopes" | "activityTypes" | "retailPartners">;

/** A new activity's draft from a retroactive claim, field for field what the services' create takes, plus its deduction link. */
export interface RetroactiveDraft {
  name: string;
  partnerId: Id;
  principalId: Id;
  brandId: Id;
  envelopeId: Id;
  /** The claimer creates it in their own session (M1) and is its initiator. */
  ownerId: Id;
  start: IsoDateTime;
  end: IsoDateTime;
  objective: string;
  successMetric: string;
  /** One lump-sum line for the claimed amount. */
  line: { mechanicId: Id; skuId: null; storeId: null; plannedQty: 1; unitRate: Aed; targetQty: null; note: string; lineType: "lump_sum" };
  activity: { activityTypeId: Id; activityOrigin: "retroactive"; cofundingPct: number; principalReference: null; supportingDocumentRef: string };
  /** The Deduction Link section: Claim_Source Deduction sends it to finance review. */
  deduction: ActivityDeductionLink;
}

/**
 * The retroactive activity a claim proposes: the deduction's account, the claimed principal, brand and type, the
 * unmatched lines' period, one lump-sum line, the principal's approved envelope covering the start. Null with the
 * reason when no envelope covers it.
 */
export function retroactiveDraft(
  c: Pick<Claim, "id" | "partnerId" | "sourceDocumentName"> & { deduction: DeductionFields }, lines: readonly ClaimLine[], claim: DeductionClaim, w: RetroWorld
): { draft: RetroactiveDraft | null; issues: string[] } {
  if (claim.kind !== "retroactive" || claim.principalId === null || claim.brandId === null || claim.activityTypeId === null || claim.cofundingPct === null) {
    return { draft: null, issues: ["The claim is not a complete retroactive claim."] };
  }
  const own = lines.filter((l) => l.claimId === c.id && l.match?.matchStatus === "unmatched").sort((a, b) => a.lineNo - b.lineNo);
  const start = own.map((l) => l.periodStart).sort()[0] ?? c.deduction.statementDate;
  const end = own.map((l) => l.periodEnd).sort().at(-1) ?? c.deduction.statementDate;
  const brand = w.brands.find((b) => b.id === claim.brandId);
  const envelope = w.supportEnvelopes.find(
    (e) => e.principalId === claim.principalId && e.status === "approved" && inWindow(start, e.periodStart, e.periodEnd) && (e.brandIds.includes(claim.brandId as Id) || (brand !== undefined && e.categoryIds.includes(brand.categoryId)))
  );
  if (envelope === undefined) return { draft: null, issues: ["No approved envelope of the principal covers the period and the brand."] };
  const type = w.activityTypes.find((t) => t.id === claim.activityTypeId);
  const statement = c.deduction.statementReference;
  return {
    draft: {
      name: `Retroactive: ${claim.description}`,
      partnerId: c.partnerId, principalId: claim.principalId, brandId: claim.brandId, envelopeId: envelope.id, ownerId: claim.claimerId, start, end,
      objective: `Recognise ${statement}: ${claim.description}`, successMetric: type?.name ?? "Claim recognised",
      line: { mechanicId: own[0]?.mechanicId ?? "mech-display", skuId: null, storeId: null, plannedQty: 1, unitRate: claim.amount, targetQty: null, note: claim.description, lineType: "lump_sum" },
      activity: { activityTypeId: claim.activityTypeId, activityOrigin: "retroactive", cofundingPct: claim.cofundingPct, principalReference: null, supportingDocumentRef: c.sourceDocumentName },
      deduction: {
        claimSource: "deduction", deductionId: c.id, statementReference: statement, statementAmount: c.deduction.statementAmount, deductionClaimAmount: claim.amount,
        deductionProofRef: c.sourceDocumentName, deductionInvoiceNo: own[0]?.retailerRef ?? null, deductionContractNo: null, unrecognisedDescription: claim.description
      }
    },
    issues: []
  };
}

/** The money the deduction accounts for after the claim: matched + claimed (never above the statement less duplicates). */
export const accountedAmount = (d: Pick<DeductionFields, "matchedAmount" | "claimedAmount">): Aed => round(sum([d.matchedAmount, d.claimedAmount]), 2);
