// PG Deduction writes (rebase design v2 §2.7, D53, D58, D63, D30, D36; checklist T3.3-07 … T3.3-09): intake from a
// statement, a portal claim, email or WhatsApp (simulated) or by hand; matching (line statuses, amounts,
// classification, the proposed link); close of the remainder with a dispute (charge-back and write-off are Phase 4);
// and the link that moves an activity to finance review. Shared by the demo store and the Kissflow store. The deduction
// hangs off the legacy claim (D74); the Kissflow writer walks the PG Deduction graph to its stage code.
import {
  checkDeductionClaim, claimDueAt, claimOutcome, claimRemainder, claimTotals, classifyClaimed, classifyDeduction, closePlan, cofundingInitialOnEntry, concededStoreIds, customerDisputeRouting,
  deductionClaimers, executionClaimedLines, lineClaimFrom, linkedClaimPatch, linkRefusal, retroactiveDraft, routeAfterMatch, stageAfter, stageAssignees, undecidedAmount
} from "@/domain/engines";
import { settingValue } from "@/domain/engines/settings";
import {
  DEDUCTION_LABELS, type ActivityStageCode, type Actor, type Claim, type ClaimLine, type DeductionClaim, type DeductionStageCode, type Dispute, type DisputeReason, type Person, type TradeActivity, type World
} from "@/domain/types";
import { formatAed } from "@/lib/format";
import { addDays } from "@/lib/time";
import type { ClaimsApi } from "../contracts";
import { createDraftIn } from "./writes-plan";
import { copyOf, human, invalid, log, must, mustIso, mustSlaDays, nextNumber, refuse, roundMoney } from "./support";
import { enterStage } from "../legacyStage";
import type { WriteStore } from "./store";

type DeductionWrites = Pick<ClaimsApi, "intakeDeduction" | "matchDeduction" | "closeDeduction" | "linkDeduction" | "applyLink" | "routeToClaim" | "claimDeduction" | "decideWriteOff">;

const nameOf = (w: World, id: string): string => w.people.find((x) => x.id === id)?.name ?? id;
const agentName = (agent: string): string => agent.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const actorName = (w: World, a: Actor): string => (a.kind === "human" ? nameOf(w, a.personId) : agentName(a.agent));
const text = (v: string | null | undefined): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const stageLabel = (w: World, code: string): string => w.stageMap.find((r) => r.stageCode === code)?.label ?? code;
const LEGACY_CHANNEL: Record<string, Claim["channel"]> = { statement: "partner_upload", portal_claim: "partner_upload", email: "email_inbox", whatsapp: "whatsapp_inbox", manual: "partner_upload" };
/** F7: say who read the document, honestly: AI only where the model read it. */
const READ_BY: Record<Claim["intakeSource"], string> = { ai: "read by Claim Intake (AI + rules)", kissflow_native: "read by Kissflow's own document reader (rules)", manual: "typed by hand" };
/** The note a link applied in the one-account demo carries (D30). */
export const M1_SAME_SESSION = "applied now because you are also the current assignee";

/** Where the activity's line claims and Claim_Total_Gross may still be written (P10): execution, finance review, the proof arm and the finance return. */
const LINE_CLAIM_STAGES: ReadonlySet<ActivityStageCode> = new Set<ActivityStageCode>(["ACT.EXEC", "ACT.EXEC_LATE", "ACT.FIN", "ACT.FIN_PROOF", "ACT.FIN_RET"]);

/**
 * Writes the activity's line claims from every deduction linked to it (linkedClaimPatch: cumulative, conceded stores at
 * 0), keeping a verified proof status, and the header totals over every line of the activity, so Claim_Total_Gross is
 * always the sum of its lines. The link calls it; a dispute resolving on a linked deduction line writes only the amounts (respreadAfterDispute).
 */
export function writeLinkedLineClaims(w: World, a: TradeActivity, deduction: Parameters<typeof linkedClaimPatch>[2]): ReturnType<typeof linkedClaimPatch> {
  const patch = linkedClaimPatch(w, a, deduction);
  const activityLines = w.promotionLines.filter((l) => l.promotionId === a.id);
  for (const l of activityLines) {
    const claim = patch.lineClaims[l.id];
    if (claim !== undefined && l.tradeLine !== undefined) l.tradeLine.claim = { ...claim, proofStatus: l.tradeLine.claim.proofStatus === "verified" ? "verified" : claim.proofStatus };
  }
  const totals = claimTotals(activityLines.map((l) => l.tradeLine?.claim ?? { claimAmountGross: null, claimBase: null, claimTax: null }));
  Object.assign(a.tradeActivity.finance, { claimTotalGross: totals.gross, claimBase: totals.base, claimTax: totals.tax });
  return { ...patch, totals };
}

/** The activities a deduction line feeds whose Line Claim section is still writable, with the deduction input for linkedClaimPatch. */
function linkedWritable(w: World, claimLineId: string): Array<{ a: TradeActivity; deduction: Parameters<typeof linkedClaimPatch>[2] }> {
  const line = w.claimLines.find((l) => l.id === claimLineId);
  const c = line === undefined ? undefined : w.claims.find((x) => x.id === line.claimId);
  if (c?.deduction === undefined || c.status === "void") return [];
  const d = c.deduction;
  return d.linkedActivityIds.flatMap((id) => {
    const a = w.promotions.find((p) => p.id === id) as TradeActivity | undefined;
    if (a?.tradeActivity === undefined || !LINE_CLAIM_STAGES.has(a.tradeActivity.stageCode)) return [];
    const td = a.tradeActivity.deduction;
    return [{ a, deduction: { id: td.deductionId ?? c.id, statementReference: td.statementReference ?? d.statementReference, statementAmount: td.statementAmount ?? d.statementAmount, documentName: td.deductionProofRef ?? d.claimDocument.documentName } }];
  });
}

/** What the deductions spread on each activity line (activity id → line id → gross), before a dispute resolves. */
export interface DisputeSpreadSnapshot {
  claimLineId: string;
  conceded: readonly string[];
  spread: ReadonlyMap<string, ReadonlyMap<string, number>>;
}

const spreadOf = (w: World, a: TradeActivity, deduction: Parameters<typeof linkedClaimPatch>[2]): Map<string, number> =>
  new Map(Object.entries(linkedClaimPatch(w, a, deduction).lineClaims).map(([id, c]) => [id, c.claimAmountGross ?? 0]));
const fils = (x: number | null | undefined) => Math.round((x ?? 0) * 100);

/** Taken before a dispute on a deduction line resolves, so respreadAfterDispute can tell what the resolution changed. */
export function spreadBeforeDispute(w: World, claimLineId: string): DisputeSpreadSnapshot {
  return { claimLineId, conceded: concededStoreIds(w, claimLineId), spread: new Map(linkedWritable(w, claimLineId).map(({ a, deduction }) => [a.id, spreadOf(w, a, deduction)])) };
}

/**
 * After a dispute on a deduction line resolves (D88, close-fixA / D112): only when the resolution changed the stores
 * that line concedes, the activity lines whose spread changed take the new amount (Act 3: Summer Chill's display line,
 * Silicon Oasis and Al Qusais at 0, the 12 others still 12,000; lines and header 444,200). Only the claim amount is
 * written: invoice no., Proof_Ref and proof status stay as they are, and a line whose claim no longer reads what the
 * deductions spread (a finance claim change re-approved, a proof rework that changed it) is left as finance wrote it.
 * A resolution that concedes no store spreads nothing again. Only where the Line Claim section is still writable; past
 * finance review the posted rounds hold the money. Returns the activities written.
 */
export function respreadAfterDispute(w: World, before: DisputeSpreadSnapshot): TradeActivity[] {
  const conceded = concededStoreIds(w, before.claimLineId);
  if (conceded.length === before.conceded.length && conceded.every((x, i) => x === before.conceded[i])) return [];
  const out: TradeActivity[] = [];
  for (const { a, deduction } of linkedWritable(w, before.claimLineId)) {
    const was = before.spread.get(a.id);
    if (was === undefined) continue;
    const next = spreadOf(w, a, deduction);
    const activityLines = w.promotionLines.filter((l) => l.promotionId === a.id);
    let wrote = false;
    for (const l of activityLines) {
      const from = was.get(l.id);
      const to = next.get(l.id);
      if (l.tradeLine === undefined || from === undefined || to === undefined || fils(from) === fils(to)) continue;
      const claim = l.tradeLine.claim;
      if (fils(claim.claimAmountGross) !== fils(from)) continue;
      // lineClaimFrom keeps every other field of the claim (invoice no., contract no., Proof_Ref, proof status and time).
      l.tradeLine.claim = lineClaimFrom(to, l.tradeLine.taxRatePct, claim);
      wrote = true;
    }
    if (!wrote) continue;
    const totals = claimTotals(activityLines.map((l) => l.tradeLine?.claim ?? { claimAmountGross: null, claimBase: null, claimTax: null }));
    Object.assign(a.tradeActivity.finance, { claimTotalGross: totals.gross, claimBase: totals.base, claimTax: totals.tax });
    out.push(a);
  }
  return out;
}

/** A proposal or an M2 request names its activity on the deduction (PG Claim's Promotion field), as the seed does, so a fresh read restores it (D80). */
function pointAt(w: World, c: Claim, activityId: string): void {
  c.promotionId = activityId;
  for (const l of w.claimLines) if (l.claimId === c.id) l.promotionId = activityId;
}

export function deductionWrites(s: WriteStore): DeductionWrites {
  const findDeduction = (w: World, id: string): Claim & { deduction: NonNullable<Claim["deduction"]> } => {
    const c = must(w.claims.find((x) => x.id === id), `Deduction ${id}`);
    if (c.deduction === undefined) refuse(`${id} is a claim from before the rebase: it has no deduction fields.`);
    if (c.status === "void") refuse(`${id} is void.`);
    return c as Claim & { deduction: NonNullable<Claim["deduction"]> };
  };
  const mustAnalyst = (w: World, personId: string, what: string): Person => {
    const p = must(w.people.find((x) => x.id === personId), `Person ${personId}`);
    if (p.role !== "claims") refuse(`${p.name} is not a Claims Analyst: ${what} is the Claims Analyst's step.`);
    return p;
  };
  const moveDeduction = (c: Claim & { deduction: NonNullable<Claim["deduction"]> }, code: DeductionStageCode) => {
    c.deduction.stageCode = code;
    c.deduction.stageEnteredAt = s.nowIso();
  };
  /** The amounts and classification the line statuses give (D58): Unmatched_Amount = statement − matched − duplicate, never negative. */
  const recount = (w: World, c: Claim & { deduction: NonNullable<Claim["deduction"]> }) => {
    const lines = w.claimLines.filter((l) => l.claimId === c.id);
    const of = (st: string) => roundMoney(lines.filter((l) => (l.match?.matchStatus ?? "unmatched") === st).reduce((a, l) => a + l.claimedAmount, 0));
    const matched = of("matched");
    const duplicate = of("duplicate");
    const unmatched = Math.max(0, roundMoney(c.deduction.statementAmount - matched - duplicate));
    Object.assign(c.deduction, { matchedAmount: matched, duplicateAmount: duplicate, unmatchedAmount: unmatched, classification: classifyDeduction({ matched, unmatched }) });
  };

  /** Applies the link (D63): the activity's Deduction Link section and cumulative line claims; it lands at finance review. */
  const apply = (w: World, c: Claim & { deduction: NonNullable<Claim["deduction"]> }, a: TradeActivity, byPersonId: string): string => {
    const now = s.nowIso();
    const d = c.deduction;
    d.linkedActivityIds = [...new Set([...d.linkedActivityIds, a.id])];
    Object.assign(d, { linkedAt: now, linkStatus: "applied", linkedById: byPersonId, pendingLink: null });
    c.promotionId = a.id;
    for (const l of w.claimLines.filter((x) => x.claimId === c.id && x.match?.matchStatus === "matched")) l.promotionId = a.id;
    const ta = a.tradeActivity;
    const wasAt = ta.stageCode;
    const patch = writeLinkedLineClaims(w, a, { id: c.id, statementReference: d.statementReference, statementAmount: d.statementAmount, documentName: d.claimDocument.documentName });
    // At finance review a further deduction only adds its lines (D63): the deduction that moved the activity stays.
    ta.deduction = wasAt === "ACT.FIN" && ta.deduction.deductionId !== null ? { ...ta.deduction, deductionClaimAmount: patch.deduction.deductionClaimAmount } : patch.deduction;
    if (wasAt !== "ACT.FIN") {
      ta.cofundingInitial = cofundingInitialOnEntry(ta);
      enterStage(a, "ACT.FIN", now, settingValue(w.policySettings, "proof.graceDays"));
      ta.finance.openArms = [];
    }
    return wasAt === "ACT.FIN" ? `${a.name} is at finance review already: its lines now carry ${formatAed(patch.totals.gross)}` : `${a.name} moved from ${stageLabel(w, wasAt)} to ${stageLabel(w, "ACT.FIN")} with ${formatAed(patch.totals.gross)} claimed`;
  };
  /** The checks every link runs (D63, decision 28), before M1, M2 or a proposal. */
  const checkLink = (w: World, c: Claim & { deduction: NonNullable<Claim["deduction"]> }, activityId: string): TradeActivity => {
    if (c.deduction.stageCode !== "DED.MATCH") refuse(`${c.id} is at ${stageLabel(w, c.deduction.stageCode)}: a link is recorded at matching.`);
    const a = must(w.promotions.find((p) => p.id === activityId), `Activity ${activityId}`);
    if (a.tradeActivity === undefined) refuse(`${a.name} is a record from before the rebase: a deduction links to a trade activity.`);
    const act = a as TradeActivity;
    const refusal = linkRefusal(act);
    if (refusal !== null) refuse(`${c.id} cannot link to ${act.name}: ${refusal}${refusal === "activity past finance review" ? "; its lines read Unmatched and the remainder is disputed (D63)" : ""}.`);
    if (c.deduction.linkedActivityIds.includes(act.id)) refuse(`${c.id} is already linked to ${act.name}.`);
    const own = new Set(w.promotionLines.filter((l) => l.promotionId === act.id).map((l) => l.id));
    const matched = w.claimLines.filter((l) => l.claimId === c.id && l.match?.matchStatus === "matched");
    if (matched.length === 0) refuse(`${c.id} has no matched line: match it before linking.`);
    const foreign = matched.filter((l) => l.promotionLineIds.length === 0 || l.promotionLineIds.some((x) => !own.has(x)));
    if (foreign.length > 0) refuse(`${foreign.map((l) => l.id).join(", ")} ${foreign.length === 1 ? "is" : "are"} matched to lines of another activity, not ${act.name}.`);
    const executed = executionBlock(w, act, matched);
    if (executed !== null) refuse(executed);
    return act;
  };
  /**
   * Decision 28: an activity already claimed through execution takes no deduction link, whatever the invoice numbers
   * (the analyst settles the existing claim or disputes the difference). The sentence names a shared invoice no. when there is one.
   */
  const executionBlock = (w: World, act: TradeActivity, matched: readonly ClaimLine[]): string | null => {
    const lines = executionClaimedLines(act, w.promotionLines);
    if (lines.length === 0) return null;
    for (const m of matched) {
      const hit = lines.find((l) => (l.tradeLine?.claim.customerInvoiceNo ?? "").split(",").map((x) => x.trim()).includes(m.retailerRef));
      if (hit !== undefined) return `Already claimed through execution: invoice no. ${m.retailerRef} is on ${hit.id} of ${act.name}. Settle the existing claim or dispute the difference (decision 28).`;
    }
    const total = roundMoney(lines.reduce((x, l) => x + (l.tradeLine?.claim.claimAmountGross ?? 0), 0));
    return `Already claimed through execution: ${act.name} carries an execution claim of ${formatAed(total)} on ${lines.map((l) => l.id).join(", ")}. Settle the existing claim or dispute the difference (decision 28).`;
  };
  /**
   * D91 in the services: matched lines that could still link must be linked before the close, since a closed deduction
   * cannot link any more and its matched money would never reach a round. Returns the activity to link first, or null.
   */
  const linkableTarget = (w: World, c: Claim & { deduction: NonNullable<Claim["deduction"]> }): TradeActivity | null => {
    if (c.deduction.linkedActivityIds.length > 0) return null;
    const matched = w.claimLines.filter((l) => l.claimId === c.id && l.match?.matchStatus === "matched");
    const ids = [...new Set(matched.flatMap((l) => l.promotionLineIds.map((x) => w.promotionLines.find((pl) => pl.id === x)?.promotionId ?? "")))].filter((x) => x !== "");
    for (const id of ids) {
      const a = w.promotions.find((p) => p.id === id);
      if (a?.tradeActivity === undefined) continue;
      const act = a as TradeActivity;
      if (linkRefusal(act) === null && executionBlock(w, act, matched.filter((l) => l.promotionLineIds.some((x) => w.promotionLines.find((pl) => pl.id === x)?.promotionId === id))) === null) return act;
    }
    return null;
  };

  return {
    intakeDeduction: async (input, by) =>
      s.write(["claims", "claimLines"], (w) => {
        const id = text(input.documentNumber) ?? invalid("Give the document number: it becomes the deduction id.");
        if (w.claims.some((c) => c.id === id)) invalid(`${id} has already been read.`);
        if (!(input.channel in DEDUCTION_LABELS.channel)) invalid(`${String(input.channel)} is not an intake channel.`);
        const account = text(input.settlementAccount);
        let partnerId = text(input.partnerId);
        if (partnerId === null && account !== null) partnerId = w.retailPartners.find((r) => r.settlementAccount === account)?.id ?? invalid(`No customer account has the settlement account ${account}.`);
        if (partnerId === null) invalid("A deduction needs a customer account or a settlement account.");
        const partner = must(w.retailPartners.find((r) => r.id === partnerId), `Customer account ${partnerId}`);
        must(w.principals.find((p) => p.id === input.principalId), `Principal ${input.principalId}`);
        if (!(input.statementAmount > 0)) invalid("The deduction amount must be more than zero.");
        if (input.lines.length === 0) invalid("The document has no lines.");
        if (input.statementDate !== undefined && input.statementDate !== null) mustIso(input.statementDate, "statement date");
        input.lines.forEach((l, i) => (mustIso(l.periodStart, `line ${i + 1} period start`), mustIso(l.periodEnd, `line ${i + 1} period end`)));
        // D36: a portal claim is the Retail Partner's own upload; Claim Intake reads it in the analyst's session.
        const up = input.uploadedBy;
        if (input.channel === "portal_claim") {
          const uploader = up.kind === "human" ? w.people.find((x) => x.id === up.personId) : undefined;
          if (uploader === undefined || uploader.role !== "retail" || uploader.orgId !== partner.id) invalid(`A portal claim is uploaded by ${partner.name}'s own Retail Partner login.`);
        }
        if (by.kind === "human") mustAnalyst(w, by.personId, "intake");
        else if (by.agent !== "claim_intake") refuse(`The ${agentName(by.agent)} does not read deductions; Claim Intake does.`);
        const now = s.nowIso();
        const claim: Claim = {
          id, partnerId: partner.id, principalId: input.principalId, promotionId: null, format: input.format, language: input.language, channel: LEGACY_CHANNEL[input.channel] ?? "partner_upload",
          sourceDocumentName: input.documentName, receivedAt: now, documentTotal: roundMoney(input.statementAmount), intakeConfidence: input.intakeConfidence, intakeSource: input.intakeSource, status: "open",
          deduction: {
            stageCode: "DED.INTAKE", stageEnteredAt: now, channel: input.channel, channelNote: text(input.channelNote), settlementAccount: account ?? partner.settlementAccount ?? null,
            statementReference: text(input.statementReference) ?? id, statementAmount: roundMoney(input.statementAmount), statementDate: input.statementDate ?? now, description: text(input.description),
            suspectedSalesUnitIds: [], claimDocument: { id: `CD-${id}`, channel: input.channel, documentName: input.documentName, receivedAt: now, uploadedBy: up },
            supportingDocumentRef: text(input.supportingDocumentRef), matchedAmount: 0, duplicateAmount: 0, unmatchedAmount: roundMoney(input.statementAmount), claimedAmount: 0, claimerIds: [],
            forceSubmitted: false, claimRoute: null, classification: null, closeOutcome: null, linkedActivityIds: [], linkedAt: null, proposedActivityId: null, preRebase: false
          }
        };
        const lines: ClaimLine[] = input.lines.map((l, i) => {
          const { brandId, ...rest } = l;
          return {
            ...rest, id: `${id}-L${i + 1}`, claimId: id, lineNo: i + 1, promotionId: null, acceptedAmount: 0, disputedAmount: 0, recoveredAmount: 0, writtenOffAmount: 0,
            match: { matchStatus: "unmatched", matchReason: "Not matched yet.", duplicateOfLineId: null, invoiceNo: l.retailerRef, brandId: brandId ?? null, decidedBy: null, decidedAt: null }
          };
        });
        w.claims.push(claim);
        w.claimLines.push(...lines);
        const via = input.channel === "portal_claim" ? `, uploaded by ${actorName(w, up)} on the portal` : "";
        const readBy = input.intakeSource === "manual" && input.channel !== "manual" ? "a simulated read of the sample document (no model call)" : READ_BY[input.intakeSource];
        log(w, now, by, "deduction.received", { kind: "claim", id }, `Read ${id} (${DEDUCTION_LABELS.channel[input.channel]}${via}) into ${lines.length} lines for ${formatAed(claim.documentTotal)}: ${readBy}${input.intakeConfidence === null ? "" : `, confidence ${input.intakeConfidence.toFixed(2)}`}`);
        return copyOf(claim);
      }),

    matchDeduction: async (id, input) =>
      s.write(["claims", "claimLines"], (w) => {
        const c = findDeduction(w, id);
        const code = c.deduction.stageCode;
        if (code !== "DED.INTAKE" && code !== "DED.MATCH") refuse(`${id} is at ${stageLabel(w, code)}: lines are matched at intake or matching.`);
        const by = input.by;
        if (by.kind === "human") mustAnalyst(w, by.personId, "matching");
        else if (by.agent !== "claim_intake" && by.agent !== "exception_worker" && by.agent !== "straight_through_settler") refuse(`The ${agentName(by.agent)} does not match deductions.`);
        if (input.lines.length === 0) invalid("Give at least one line's match.");
        const seen = new Set<string>();
        for (const m of input.lines) {
          if (seen.has(m.lineId)) invalid(`${m.lineId} appears twice.`);
          seen.add(m.lineId);
          const line = must(w.claimLines.find((l) => l.id === m.lineId && l.claimId === id), `Line ${m.lineId} of ${id}`);
          if (!["matched", "duplicate", "unmatched"].includes(m.status)) invalid(`${String(m.status)} is not a match status (Matched, Duplicate or Unmatched).`);
          const reason = text(m.reason) ?? invalid(`Say why ${m.lineId} is ${m.status}.`);
          const dupOf = text(m.duplicateOfLineId);
          if (m.status === "duplicate") {
            if (dupOf === null) invalid(`A duplicate names the earlier line it repeats (${m.lineId}).`);
            const earlier = must(w.claimLines.find((l) => l.id === dupOf), `Line ${dupOf}`);
            if (earlier.claimId === id) invalid(`${m.lineId} cannot repeat a line of its own deduction.`);
          }
          const lineIds = m.promotionLineIds ?? line.promotionLineIds;
          if (m.status === "matched") {
            if (lineIds.length === 0) invalid(`A matched line names the activity lines it claims against (${m.lineId}).`);
            const targets = lineIds.map((x) => must(w.promotionLines.find((l) => l.id === x), `Activity line ${x}`));
            if (new Set(targets.map((t) => t.promotionId)).size > 1) invalid(`${m.lineId} is matched to lines of more than one activity.`);
          }
          line.promotionLineIds = m.status === "matched" ? [...lineIds] : line.promotionLineIds;
          line.match = { ...(line.match ?? { invoiceNo: line.retailerRef, brandId: null, decidedBy: null, decidedAt: null }), matchStatus: m.status, matchReason: reason, duplicateOfLineId: m.status === "duplicate" ? dupOf : null };
        }
        recount(w, c);
        const proposed = text(input.proposedActivityId);
        if (proposed !== null) {
          const a = must(w.promotions.find((p) => p.id === proposed), `Activity ${proposed}`);
          if (a.tradeActivity === undefined) invalid(`${a.name} is not a trade activity.`);
          if (c.deduction.linkStatus !== "applied") pointAt(w, c, proposed);
          Object.assign(c.deduction, { proposedActivityId: proposed, linkStatus: c.deduction.linkStatus === "applied" ? "applied" : "proposed", linkedById: by.kind === "human" ? by.personId : (c.deduction.linkedById ?? null) });
        }
        c.deduction.matchNote = text(input.note) ?? c.deduction.matchNote ?? null;
        if (code === "DED.INTAKE") moveDeduction(c, "DED.MATCH");
        const d = c.deduction;
        log(w, s.nowIso(), by, "deduction.matched", { kind: "claim", id },
          `Matched ${id}: ${formatAed(d.matchedAmount)} matched, ${formatAed(d.duplicateAmount)} duplicate, ${formatAed(d.unmatchedAmount)} unmatched (${DEDUCTION_LABELS.classification[d.classification ?? "unmatched"]})${proposed === null ? "" : `; proposed link to ${proposed}`}`, text(input.note));
        return copyOf(c);
      }),

    closeDeduction: async (id, input) =>
      s.write(["claims", "claimLines", "disputes"], (w) => {
        const c = findDeduction(w, id);
        const code = c.deduction.stageCode;
        if (code !== "DED.MATCH" && code !== "DED.CLOSE") refuse(`${id} is at ${stageLabel(w, code)}: it is closed from matching or close.`);
        mustAnalyst(w, input.byPersonId, "close");
        const outcome = input.outcome ?? "dispute";
        if (!(outcome in DEDUCTION_LABELS.closeOutcome)) invalid(`${String(outcome)} is not a close outcome (Dispute, Charge-back or Write-off).`);
        const first = linkableTarget(w, c);
        if (first !== null) refuse(`Link the matched lines of ${id} to ${first.name} first: a closed deduction cannot link any more (D91).`);
        recount(w, c);
        const d = c.deduction;
        // After the sales unit claim (Phase 4) the class is the claim's (Matched / Partially claimed / Unclaimed, D122).
        if (d.claimRoute !== null) d.classification = classifyClaimed(d);
        const left = claimRemainder(d);
        const remainder = left > 0 || d.duplicateAmount > 0;
        const now = s.nowIso();
        const opened: Dispute[] = [];
        const plan = closePlan(d, outcome);
        if (remainder && input.outcome === undefined) invalid(`${id} has ${formatAed(roundMoney(left + d.duplicateAmount))} left (unclaimed or duplicate): close it with a dispute, a charge-back or a write-off.`);
        if (remainder) {
          if (input.slaDays !== undefined) mustSlaDays(input.slaDays);
          const activity = (w.promotions.find((p) => p.id === (d.linkedActivityIds[0] ?? d.proposedActivityId)) as TradeActivity | undefined) ?? null;
          // Duplicates are always disputed; the unclaimed remainder only when the outcome is Dispute, capped at what is left
          // (a line that is exactly the remainder first: the claim covered the others).
          const rest = w.claimLines.filter((x) => x.claimId === id && x.match?.matchStatus === "unmatched" && undecidedAmount(x) > 0);
          const exact = rest.find((l) => Math.abs(undecidedAmount(l) - left) < 0.005);
          let cap = left;
          const amounts = new Map<string, number>();
          for (const l of exact !== undefined ? [exact] : rest) {
            const a = roundMoney(Math.min(undecidedAmount(l), cap));
            if (a > 0) amounts.set(l.id, a);
            cap = roundMoney(cap - a);
          }
          for (const l of w.claimLines.filter((x) => x.claimId === id && (x.match?.matchStatus === "duplicate" || x.match?.matchStatus === "unmatched"))) {
            const dup = l.match?.matchStatus === "duplicate";
            if (!dup && outcome !== "dispute") continue;
            const amount = dup ? undecidedAmount(l) : (amounts.get(l.id) ?? 0);
            if (!(amount > 0)) continue;
            const reason: DisputeReason = dup ? "duplicate" : "not_in_plan";
            const dispute: Dispute = {
              id: nextNumber(w.disputes.map((x) => x.id), `DSP-${now.slice(0, 4)}-`, 3), claimId: id, claimLineId: l.id, claimPackId: null, partnerId: c.partnerId, principalId: null, amount, storeIds: l.storeIds,
              reason, status: "raised", raisedBy: human(input.byPersonId), raisedAt: now, slaDueAt: now, letterId: text(input.letterId),
              thread: [{ at: now, actor: human(input.byPersonId), body: text(input.note) ?? `Closing ${id}: ${l.match?.matchReason ?? "remainder disputed"}`, evidenceId: null }], outcome: null, resolvedAt: null
            };
            const route = customerDisputeRouting(dispute, w.disputeRoutes, activity !== null && activity.tradeActivity !== undefined ? activity : null, w, now);
            if (route !== null) dispute.route = route;
            // The SLA is the route's (D59) unless the analyst set one.
            dispute.slaDueAt = addDays(now, input.slaDays ?? route?.slaDays ?? 10);
            l.disputedAmount = roundMoney(l.disputedAmount + amount);
            w.disputes.push(dispute);
            opened.push(dispute);
          }
          if (text(input.letterId) !== null) must(w.aiOutputs.find((o) => o.id === input.letterId), `AI output ${input.letterId}`);
          d.closeOutcome = left > 0 ? outcome : "dispute";
          if (plan.chargeBackAmount > 0) d.chargeBackAmount = plan.chargeBackAmount;
          if (plan.writeOffAmount > 0) d.writeOffAmount = plan.writeOffAmount;
        }
        Object.assign(d, { closeNote: text(input.note), closedAt: now });
        const next: DeductionStageCode = remainder ? plan.next : "DED.DONE";
        moveDeduction(c, next);
        const what = !remainder
          ? `Closed ${id}: every line matched, nothing left to dispute`
          : outcome === "dispute"
            ? `Closed ${id} with a dispute: ${opened.length === 0 ? "the remainder was already disputed" : opened.map((x) => `${x.id} ${formatAed(x.amount)} (${x.route?.ownerNote ?? "Claims Analyst"})`).join("; ")}`
            : outcome === "charge_back"
              ? `Closed ${id} with a charge-back of ${formatAed(plan.chargeBackAmount)} to ${w.retailPartners.find((r) => r.id === c.partnerId)?.name ?? c.partnerId}${opened.length > 0 ? `; duplicates disputed (${opened.map((x) => x.id).join(", ")})` : ""}`
              : `Closed ${id} with a write-off of ${formatAed(plan.writeOffAmount)}: waits for Commercial Finance's approval${opened.length > 0 ? `; duplicates disputed (${opened.map((x) => x.id).join(", ")})` : ""}`;
        log(w, now, human(input.byPersonId), "deduction.closed", { kind: "claim", id }, what, text(input.note));
        return { claim: copyOf(c), disputes: opened.map(copyOf) };
      }),

    routeToClaim: async (id, input) =>
      s.write(["claims", "claimLines"], (w) => {
        const c = findDeduction(w, id);
        if (c.deduction.stageCode !== "DED.MATCH") refuse(`${id} is at ${stageLabel(w, c.deduction.stageCode)}: a remainder goes to the sales unit claim from matching.`);
        mustAnalyst(w, input.byPersonId, "routing to the sales unit claim");
        const first = linkableTarget(w, c);
        if (first !== null) refuse(`Link the matched lines of ${id} to ${first.name} first (D91).`);
        recount(w, c);
        const d = c.deduction;
        const unit = w.retailPartners.find((r) => r.id === c.partnerId)?.salesUnitId ?? null;
        const suspected = unit === null ? [] : [unit];
        const now = s.nowIso();
        const claimers = deductionClaimers({ suspectedSalesUnitIds: suspected }, c.principalId, w, now);
        const route = routeAfterMatch(d, claimers.personIds);
        if (route.next !== "DED.UNIT_CLAIM") refuse(d.unmatchedAmount > 0 ? claimers.note : `${id} has nothing unmatched to claim.`);
        Object.assign(d, { suspectedSalesUnitIds: suspected, claimerIds: claimers.personIds, claimRoute: route.claimRoute, claimDueAt: claimDueAt(now, w.policySettings) });
        d.classification = claimOutcome(d, null, { forced: false }).classification;
        moveDeduction(c, "DED.UNIT_CLAIM");
        log(w, now, human(input.byPersonId), "deduction.to_claim", { kind: "claim", id }, `Sent ${formatAed(d.unmatchedAmount)} of ${id} to the sales unit claim: ${claimers.note}`, text(input.note));
        return copyOf(c);
      }),

    claimDeduction: async (id, input) =>
      s.write(["claims", "claimLines", "promotions", "promotionLines", "notificationLog"], (w) => {
        const c = findDeduction(w, id);
        const d = c.deduction;
        const now = s.nowIso();
        const i = input.claim;
        if (i.kind !== "link" && i.kind !== "retroactive") invalid("A claim links an activity or proposes a retroactive one.");
        must(w.people.find((x) => x.id === input.byPersonId), `Person ${input.byPersonId}`);
        const claim: DeductionClaim = {
          kind: i.kind, claimerId: input.byPersonId, amount: roundMoney(Number(i.amount)), activityId: i.kind === "link" ? text(i.activityId) : null, description: text(i.description) ?? "",
          principalId: i.kind === "retroactive" ? text(i.principalId) : null, brandId: i.kind === "retroactive" ? text(i.brandId) : null, activityTypeId: i.kind === "retroactive" ? text(i.activityTypeId) : null,
          cofundingPct: i.kind === "retroactive" ? (i.cofundingPct ?? null) : null, at: now
        };
        const target = claim.activityId === null ? null : ((w.promotions.find((p) => p.id === claim.activityId && p.tradeActivity !== undefined) as TradeActivity | undefined) ?? null);
        const issues = checkDeductionClaim({ deduction: c, claim, target, targetLines: target === null ? [] : w.promotionLines.filter((l) => l.promotionId === target.id), world: w });
        if (issues.length > 0) invalid(issues.join(" "));
        let created: TradeActivity | null = null;
        if (claim.kind === "retroactive") {
          // The fast lane (D123): created in the claimer's session (M1), Origin Retroactive, Claim_Source Deduction, no routing
          // (no levels, no funds review, no principal step), so the graph takes it from the request straight to finance review.
          const { draft, issues: why } = retroactiveDraft(c, w.claimLines, claim, w);
          if (draft === null) invalid(why.join(" "));
          const { line, deduction, ...rest } = draft;
          const p = createDraftIn(w, { ...rest, seasonalWindowId: null, lines: [line] }, now);
          const ta = p.tradeActivity;
          ta.deduction = deduction;
          ta.principalCheckpoint = "none";
          ta.routing = null;
          p.submittedAt = now;
          p.requestedSpend = p.plannedSpend;
          const next = stageAfter(p, "ACT.REQ");
          if (next !== "ACT.FIN") refuse(`${p.name} would go to ${next === null ? "no step" : stageLabel(w, next)}, not finance review; nothing was created.`);
          ta.cofundingInitial = cofundingInitialOnEntry(ta);
          enterStage(p, "ACT.FIN", now, settingValue(w.policySettings, "proof.graceDays"));
          ta.finance.openArms = [];
          claim.activityId = p.id;
          c.promotionId = p.id;
          Object.assign(d, { linkedActivityIds: [p.id], linkedAt: now, linkStatus: "applied", linkedById: input.byPersonId, proposedActivityId: null, pendingLink: null });
          created = p;
        } else {
          // A claimer's link is recorded for the analyst (Link_Status Proposed); it is not applied as a finance round here.
          c.promotionId = claim.activityId;
          Object.assign(d, { proposedActivityId: claim.activityId, linkStatus: "proposed", linkedById: input.byPersonId });
        }
        const { next, ...outcome } = claimOutcome(d, claim, { forced: false });
        Object.assign(d, outcome);
        moveDeduction(c, next);
        const left = claimRemainder(d);
        log(w, now, human(input.byPersonId), "deduction.claimed", { kind: "claim", id },
          `${nameOf(w, input.byPersonId)} claimed ${formatAed(claim.amount)} of ${id} ${claim.kind === "link" ? `to ${target?.name ?? claim.activityId} (recorded for the analyst)` : `as a retroactive activity: created ${created?.id} ${created?.name ?? ""}, straight to ${stageLabel(w, "ACT.FIN")}`}: ${DEDUCTION_LABELS.classification[d.classification ?? "unclaimed"]}${left > 0 ? `, ${formatAed(left)} left for Close` : ""}`, claim.description);
        return { claim: copyOf(c), activity: created === null ? null : copyOf(created) };
      }),

    decideWriteOff: async (id, input) =>
      s.write(["claims", "claimLines"], (w) => {
        const c = findDeduction(w, id);
        if (c.deduction.stageCode !== "DED.WRITEOFF") refuse(`${id} is at ${stageLabel(w, c.deduction.stageCode)}: a write-off is approved at Write-off approval.`);
        const p = must(w.people.find((x) => x.id === input.byPersonId), `Person ${input.byPersonId}`);
        if (p.role !== "finance") refuse(`${p.name} is not in Commercial Finance: the write-off approval is theirs.`);
        const note = text(input.note) ?? invalid("Give the approval note: it stays on the deduction.");
        const now = s.nowIso();
        Object.assign(c.deduction, { writeOffDecisionNote: note, writeOffApprovedAt: now });
        moveDeduction(c, "DED.DONE");
        log(w, now, human(input.byPersonId), "deduction.write_off_approved", { kind: "claim", id }, `${p.name} approved the write-off of ${formatAed(c.deduction.writeOffAmount ?? 0)} on ${id}`, note);
        return copyOf(c);
      }),

    linkDeduction: async (id, input) =>
      s.write(["claims", "claimLines", "promotions", "promotionLines", "notificationLog"], (w) => {
        const c = findDeduction(w, id);
        const a = checkLink(w, c, input.activityId);
        const by = input.by;
        const now = s.nowIso();
        // The Exception Queue Worker proposes links; it never applies them (D55).
        if (by.kind === "agent") {
          if (by.agent !== "exception_worker" && by.agent !== "claim_intake") refuse(`The ${agentName(by.agent)} does not link deductions.`);
          Object.assign(c.deduction, { proposedActivityId: a.id, linkStatus: "proposed" });
          pointAt(w, c, a.id);
          const note = `Proposed: ${a.name} (the Claims Analyst applies it)`;
          log(w, now, by, "deduction.link_proposed", { kind: "claim", id }, `${agentName(by.agent)} proposed linking ${id} to ${a.name}`);
          return { claim: copyOf(c), activity: copyOf(a), mode: "proposed" as const, note };
        }
        mustAnalyst(w, by.personId, "the link");
        const holders = stageAssignees(a, w).personIds;
        const kfUser = (pid: string) => w.people.find((x) => x.id === pid)?.kissflowUserId ?? null;
        const holds = holders.includes(by.personId);
        // D30: persons without a Kissflow user of their own act as the one session user; then the analyst's session holds the step too.
        const sameSession = !holds && holders.some((h) => kfUser(h) === kfUser(by.personId));
        if (holds || sameSession) {
          const moved = apply(w, c, a, by.personId);
          const note = holds ? "Applied now: you hold the activity's step." : `Link ${M1_SAME_SESSION} (one-account demo, D30).`;
          c.deduction.matchNote = sameSession ? `Link applied (M1, ${M1_SAME_SESSION}).` : c.deduction.matchNote ?? null;
          log(w, now, human(by.personId), "deduction.linked", { kind: "claim", id }, `Linked ${id} to ${a.id}: ${moved}`, note);
          return { claim: copyOf(c), activity: copyOf(w.promotions.find((p) => p.id === a.id) as TradeActivity), mode: "M1" as const, note };
        }
        // M2: the analyst does not hold the activity's step; the intent waits on the deduction for the assignee's next action.
        const label = holders.map((h) => nameOf(w, h)).join(", ") || "nobody yet";
        pointAt(w, c, a.id);
        Object.assign(c.deduction, { pendingLink: { activityId: a.id, requestedById: by.personId, requestedAt: now }, proposedActivityId: a.id, linkStatus: "proposed", linkedById: by.personId, matchNote: `Link to ${a.id} requested by ${nameOf(w, by.personId)}; waits for ${label} (M2, D30).` });
        const note = `M2: recorded for ${label}, who holds ${a.name}'s step; their next action applies it.`;
        log(w, now, human(by.personId), "deduction.link_requested", { kind: "claim", id }, `Requested the link of ${id} to ${a.id} (M2): waits for ${label}`, note);
        return { claim: copyOf(c), activity: copyOf(a), mode: "M2" as const, note };
      }),

    applyLink: async (id, input) =>
      s.write(["claims", "claimLines", "promotions", "promotionLines", "notificationLog"], (w) => {
        const c = findDeduction(w, id);
        const pending = c.deduction.pendingLink ?? refuse(`${id} has no link waiting for an assignee.`);
        const a = checkLink(w, c, pending.activityId);
        must(w.people.find((x) => x.id === input.byPersonId), `Person ${input.byPersonId}`);
        if (!stageAssignees(a, w).personIds.includes(input.byPersonId)) refuse(`${nameOf(w, input.byPersonId)} does not hold ${a.name}'s step, so cannot apply the link ${nameOf(w, pending.requestedById)} recorded.`);
        const moved = apply(w, c, a, input.byPersonId);
        c.deduction.linkedById = pending.requestedById;
        log(w, s.nowIso(), human(input.byPersonId), "deduction.linked", { kind: "claim", id }, `Applied the link of ${id} to ${a.id} that ${nameOf(w, pending.requestedById)} recorded (M2): ${moved}`);
        return { claim: copyOf(c), activity: copyOf(w.promotions.find((p) => p.id === a.id) as TradeActivity) };
      })
  };
}
