// Demo writes for claims, disputes, settlements and claim packs (BR7, BR8, BR9, BR10).
import { customerDisputeRouting } from "@/domain/engines";
import type { Claim, ClaimLine, ClaimPack, Dispute, Settlement, TradeActivity, World } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { addDays } from "@/lib/time";
import type { ClaimPacksApi, ClaimsApi, DisputesApi, SettlementsApi } from "../contracts";
import { undecidedAmount } from "../summary";
import { copyOf, human, invalid, log, must, mustIso, mustSlaDays, nextNumber, refuse, roundMoney } from "./support";
import type { WriteStore } from "./store";
import { respreadAfterDispute, spreadBeforeDispute } from "./writes-deduction";

const OPEN = new Set<Dispute["status"]>(["raised", "with_retailer", "responded"]);
/** A pack still in play (not yet confirmed, paid or withdrawn): a promotion sits in at most one of these. */
const LIVE_PACK = new Set<ClaimPack["status"]>(["draft", "submitted", "disputed"]);
/** Money compared in whole fils, so float noise from sums and differences (168,000 − 122,181.82) never refuses an exact amount. */
const fils = (x: number) => Math.round(x * 100);

export function refreshClaimStatus(w: World, claimId: string): void {
  const c = must(w.claims.find((x) => x.id === claimId), `Claim ${claimId}`);
  if (c.status === "void") return;
  const lines = w.claimLines.filter((l) => l.claimId === claimId);
  c.status = lines.every((l) => undecidedAmount(l) === 0 && l.disputedAmount === 0) ? "closed" : "open";
}

export function settledAmount(w: World, lineId: string): number {
  return w.settlements.filter((st) => st.status !== "reversed").flatMap((st) => st.allocations).filter((a) => a.lineId === lineId).reduce((sum, a) => sum + a.amount, 0);
}

/**
 * The presenter's legacy ERP path (Post to ERP, reverse a queued settlement) is for a settlement without a PG Posting
 * Set. A posting set posts only at posting approval and is reversed only by a send-back from it; one reversed before
 * posting is never posted (D67), whatever its legacy projection still reads (D74).
 */
export function refuseOnPostingSet(st: Settlement, verb: "posted" | "reversed"): void {
  const set = st.postingSet;
  if (set === undefined) return;
  if (set.parkStatus === "reversed") refuse(`${st.id} was reversed before posting (round ${set.round}); a reversed posting set is never ${verb === "posted" ? "posted" : "reversed again"} (D67).`);
  if (set.parkStatus === "posted") refuse(`${st.id} is already posted (round ${set.round}, Simulated ERP); reverse it in the ERP.`);
  refuse(verb === "posted" ? `${st.id} is a posting set: it posts when Commercial Finance approves posting (D67).` : `${st.id} is a posting set: a send-back from posting approval reverses it (D67).`);
}

export function claimWrites(s: WriteStore): Pick<ClaimsApi, "ingestDocument" | "recordMatch" | "decideLine"> {
  return {
    ingestDocument: async (input, by) =>
      s.write(["claims", "claimLines"], (w) => {
        if (w.claims.some((c) => c.id === input.documentNumber)) invalid(`${input.documentNumber} has already been read.`);
        must(w.retailPartners.find((r) => r.id === input.partnerId), `Retail partner ${input.partnerId}`);
        must(w.principals.find((p) => p.id === input.principalId), `Principal ${input.principalId}`);
        if (input.promotionId !== null) must(w.promotions.find((p) => p.id === input.promotionId), `Promotion ${input.promotionId}`);
        if (input.lines.length === 0) invalid("The document has no lines.");
        input.lines.forEach((l, i) => (mustIso(l.periodStart, `line ${i + 1} period start`), mustIso(l.periodEnd, `line ${i + 1} period end`)));
        const claim: Claim = {
          id: input.documentNumber, partnerId: input.partnerId, principalId: input.principalId, promotionId: input.promotionId, format: input.format, language: input.language,
          channel: input.channel, sourceDocumentName: input.sourceDocumentName, receivedAt: s.nowIso(), documentTotal: input.documentTotal, intakeConfidence: input.intakeConfidence,
          intakeSource: input.intakeSource, status: "open"
        };
        const lines: ClaimLine[] = input.lines.map((l, i) => ({ ...l, id: `${claim.id}-L${i + 1}`, claimId: claim.id, lineNo: i + 1, promotionId: input.promotionId, acceptedAmount: 0, disputedAmount: 0, recoveredAmount: 0, writtenOffAmount: 0 }));
        w.claims.push(claim);
        w.claimLines.push(...lines);
        log(w, s.nowIso(), by, "claim.received", { kind: "claim", id: claim.id }, `Read ${claim.id} into ${lines.length} lines for ${formatAed(claim.documentTotal)}`);
        return copyOf(claim);
      }),
    recordMatch: async (input, by) =>
      s.write(["matchResults"], (w) => {
        must(w.claimLines.find((l) => l.id === input.claimLineId), `Claim line ${input.claimLineId}`);
        const base = `MR-${input.claimLineId}`;
        const taken = new Set(w.matchResults.map((m) => m.id));
        let id = base;
        for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
        const m = { ...input, id, matchedAt: s.nowIso() };
        w.matchResults.push(m);
        log(w, s.nowIso(), by, "claim.matched", { kind: "claimLine", id: input.claimLineId }, "Line matched against plan, evidence and ERP invoices");
        return copyOf(m);
      }),
    decideLine: async (input) =>
      s.write(["claimLines", "claims", "disputes"], (w) => {
        const line = must(w.claimLines.find((l) => l.id === input.lineId), `Claim line ${input.lineId}`);
        const claim = must(w.claims.find((c) => c.id === line.claimId), `Claim ${line.claimId}`);
        if (claim.status === "void") refuse(`${claim.id} is void.`);
        const open = undecidedAmount(line);
        if (!(input.amount > 0) || fils(input.amount) > fils(open)) invalid(`The amount must be more than zero and at most the undecided ${formatAed(open)}.`);
        const now = s.nowIso();
        let dispute: Dispute | null = null;
        if (input.action === "accept") line.acceptedAmount = roundMoney(line.acceptedAmount + input.amount);
        else if (input.action === "write_off") line.writtenOffAmount = roundMoney(line.writtenOffAmount + input.amount);
        else {
          const d = input.dispute ?? invalid("A dispute needs a reason and an SLA.");
          mustSlaDays(d.slaDays);
          line.disputedAmount = roundMoney(line.disputedAmount + input.amount);
          dispute = {
            id: nextNumber(w.disputes.map((x) => x.id), `DSP-${now.slice(0, 4)}-`, 3), claimId: claim.id, claimLineId: line.id, claimPackId: null, partnerId: claim.partnerId, principalId: null,
            amount: input.amount, storeIds: d.storeIds ?? [], reason: d.reason, status: "raised", raisedBy: input.by, raisedAt: now, slaDueAt: addDays(now, d.slaDays),
            letterId: d.letterId ?? null, thread: [{ at: now, actor: input.by, body: input.note ?? "Dispute raised.", evidenceId: null }], outcome: null, resolvedAt: null
          };
          // D59: a dispute on a deduction line takes its PG Dispute Route (owner and SLA shown on the board), as the close's
          // disputes do; the SLA stays the one the analyst set on the composer.
          if (claim.deduction !== undefined) {
            const target = claim.deduction.linkedActivityIds[0] ?? claim.deduction.pendingLink?.activityId ?? claim.deduction.proposedActivityId ?? null;
            const a = target === null ? undefined : w.promotions.find((p) => p.id === target);
            const route = customerDisputeRouting(dispute, w.disputeRoutes, a?.tradeActivity !== undefined ? (a as TradeActivity) : null, w, now);
            if (route !== null) dispute.route = route;
          }
          w.disputes.push(dispute);
        }
        // The decision of record on the PG Claim Line (Decided_By / Decided_At, D55): the Settler's clearing or a person's decision.
        if (line.match !== undefined) line.match = { ...line.match, decidedBy: input.by, decidedAt: now };
        refreshClaimStatus(w, claim.id);
        const verb = input.action === "accept" ? "Accepted" : input.action === "write_off" ? "Wrote off" : "Disputed";
        log(w, now, input.by, `claimLine.${input.action}`, { kind: "claimLine", id: line.id }, `${verb} ${formatAed(input.amount)} on ${line.id}`, input.note ?? null);
        return { line: copyOf(line), dispute: dispute === null ? null : copyOf(dispute) };
      })
  };
}

export function disputeWrites(s: WriteStore): Omit<DisputesApi, "list" | "get"> {
  const open = (w: World, id: string) => {
    const d = must(w.disputes.find((x) => x.id === id), `Dispute ${id}`);
    if (!OPEN.has(d.status)) refuse(`${d.id} is already closed.`);
    return d;
  };
  return {
    move: async (id, to, by) =>
      s.write(["disputes"], (w) => {
        const d = open(w, id);
        if (!OPEN.has(to) || to === d.status) refuse("Use resolve to close a dispute, or pick a different open column.");
        d.status = to;
        log(w, s.nowIso(), by, "dispute.moved", { kind: "dispute", id }, `Moved to ${to.replace("_", " ")}`);
        return copyOf(d);
      }),
    respond: async (id, input) =>
      s.write(["disputes"], (w) => {
        const d = open(w, id);
        if (input.body.trim() === "") invalid("Write a response.");
        d.thread.push({ at: s.nowIso(), actor: input.by, body: input.body, evidenceId: input.evidenceId ?? null });
        const by = input.by;
        const external = by.kind === "human" && must(w.people.find((p) => p.id === by.personId), `Person ${by.personId}`).orgKind !== "distributor";
        if (external) d.status = "responded";
        log(w, s.nowIso(), input.by, "dispute.responded", { kind: "dispute", id }, external ? "The other party responded" : "Added a note");
        return copyOf(d);
      }),
    attachLetter: async (id, aiOutputId, by) =>
      s.write(["disputes"], (w) => {
        const d = open(w, id);
        must(w.aiOutputs.find((o) => o.id === aiOutputId), `AI output ${aiOutputId}`);
        d.letterId = aiOutputId;
        log(w, s.nowIso(), by, "dispute.letter_attached", { kind: "dispute", id }, "Dispute letter attached");
        return copyOf(d);
      }),
    resolve: async (id, input) =>
      s.write(["disputes", "claimLines", "claims", "claimPacks", "promotions", "promotionLines"], (w) => {
        const d = open(w, id);
        const parts = [input.recovered, input.accepted, input.writtenOff];
        if (parts.some((x) => !(x >= 0)) || fils(parts.reduce((a, b) => a + b, 0)) !== fils(d.amount)) invalid(`Recovered, accepted and written off must add up to ${formatAed(d.amount)}.`);
        // D88 / D112: what the deductions spread on the linked activities before the resolution, to tell what it changes.
        const spread = d.claimLineId === null ? null : spreadBeforeDispute(w, d.claimLineId);
        if (d.claimLineId !== null) {
          const line = must(w.claimLines.find((l) => l.id === d.claimLineId), `Claim line ${d.claimLineId}`);
          line.disputedAmount = roundMoney(line.disputedAmount - d.amount);
          line.recoveredAmount = roundMoney(line.recoveredAmount + input.recovered);
          line.acceptedAmount = roundMoney(line.acceptedAmount + input.accepted);
          line.writtenOffAmount = roundMoney(line.writtenOffAmount + input.writtenOff);
          refreshClaimStatus(w, line.claimId);
        }
        if (d.claimPackId !== null) must(w.claimPacks.find((p) => p.id === d.claimPackId), `Claim pack ${d.claimPackId}`).status = "submitted";
        const now = s.nowIso();
        d.status = input.writtenOff === d.amount ? "written_off" : "resolved";
        d.outcome = { recovered: input.recovered, accepted: input.accepted, writtenOff: input.writtenOff };
        d.resolvedAt = now;
        if (input.note) d.thread.push({ at: now, actor: human(input.byPersonId), body: input.note, evidenceId: null });
        // D88 / D112: when the resolution concedes stores, the line claims still as the deductions spread them follow the
        // concession (conceded stores at 0); the amount only, where the line claims are still writable.
        const respread = spread === null ? [] : respreadAfterDispute(w, spread);
        const tail = respread.length === 0 ? "" : `; line claims spread again on ${respread.map((a) => `${a.name} (${formatAed(a.tradeActivity.finance.claimTotalGross ?? 0)})`).join(", ")}`;
        log(w, now, human(input.byPersonId), `dispute.${d.status}`, { kind: "dispute", id }, `Closed: ${formatAed(input.recovered)} recovered, ${formatAed(input.accepted)} accepted, ${formatAed(input.writtenOff)} written off${tail}`, input.note ?? null);
        return copyOf(d);
      })
  };
}

export function settlementWrites(s: WriteStore): Omit<SettlementsApi, "list" | "creditNotes"> {
  return {
    approve: async (input) =>
      s.write(["settlements", "creditNotes"], (w) => {
        const claim = must(w.claims.find((c) => c.id === input.claimId), `Claim ${input.claimId}`);
        if (claim.status === "void") refuse(`${claim.id} is void.`);
        if (input.allocations.length === 0) invalid("Pick at least one line to settle.");
        if (new Set(input.allocations.map((a) => a.lineId)).size !== input.allocations.length) invalid("Each line can appear once in a settlement.");
        for (const a of input.allocations) {
          const line = must(w.claimLines.find((l) => l.id === a.lineId && l.claimId === claim.id), `Line ${a.lineId} on ${claim.id}`);
          const room = line.acceptedAmount - settledAmount(w, line.id);
          if (!(a.amount > 0) || fils(a.amount) > fils(room)) invalid(`${line.id} has ${formatAed(room)} accepted and not yet settled.`);
        }
        const now = s.nowIso();
        const year = now.slice(0, 4);
        const id = nextNumber(w.settlements.map((x) => x.id), `STL-${year}-`);
        const creditNoteId = nextNumber(w.creditNotes.map((x) => x.id), `CN-${year}-`);
        const amount = input.allocations.reduce((sum, a) => sum + a.amount, 0);
        const settlement = { id, claimId: claim.id, allocations: input.allocations.map((a) => ({ ...a })), amount, approvedBy: input.by, approvedAt: now, status: "approved" as const, erpPosting: "queued" as const, creditNoteId };
        const creditNote = { id: creditNoteId, settlementId: id, partnerId: claim.partnerId, amount, issuedAt: now, language: "en+ar" as const, format: "e_invoice_style" as const, status: "issued" as const };
        w.settlements.push(settlement);
        w.creditNotes.push(creditNote);
        log(w, now, input.by, "settlement.approved", { kind: "settlement", id }, `Settled ${formatAed(amount)} on ${claim.id}; credit note ${creditNoteId} issued`);
        return { settlement: copyOf(settlement), creditNote: copyOf(creditNote) };
      }),
    markPosted: async (id, by) =>
      s.write(["settlements"], (w) => {
        const st = must(w.settlements.find((x) => x.id === id), `Settlement ${id}`);
        refuseOnPostingSet(st, "posted");
        if (st.status !== "approved") refuse(`${id} cannot be posted.`);
        st.status = "posted";
        st.erpPosting = "posted";
        log(w, s.nowIso(), by, "settlement.posted", { kind: "settlement", id }, "Posted to the simulated ERP");
        return copyOf(st);
      }),
    reverse: async (id, by) =>
      s.write(["settlements", "creditNotes"], (w) => {
        const st = must(w.settlements.find((x) => x.id === id), `Settlement ${id}`);
        refuseOnPostingSet(st, "reversed");
        if (st.status !== "approved" || st.erpPosting !== "queued") refuse(`${id} is already posted to the ERP; reverse it there.`);
        st.status = "reversed";
        must(w.creditNotes.find((c) => c.id === st.creditNoteId), `Credit note ${st.creditNoteId}`).status = "void";
        log(w, s.nowIso(), by, "settlement.reversed", { kind: "settlement", id }, `Reversed ${formatAed(st.amount)}; credit note voided`);
        return copyOf(st);
      })
  };
}

export function claimPackWrites(s: WriteStore): Omit<ClaimPacksApi, "list" | "get" | "payments"> {
  const find = (w: World, id: string) => must(w.claimPacks.find((p) => p.id === id), `Claim pack ${id}`);
  return {
    draft: async (input, by) =>
      s.write(["claimPacks"], (w) => {
        must(w.principals.find((p) => p.id === input.principalId), `Principal ${input.principalId}`);
        mustIso(input.periodStart, "period start");
        mustIso(input.periodEnd, "period end");
        for (const pid of input.promotionIds) {
          if (must(w.promotions.find((p) => p.id === pid), `Promotion ${pid}`).principalId !== input.principalId) invalid(`${pid} belongs to another principal.`);
          const live = w.claimPacks.find((p) => LIVE_PACK.has(p.status) && p.promotionIds.includes(pid));
          if (live !== undefined) refuse(`${pid} is already in claim pack ${live.id}.`);
        }
        const now = s.nowIso();
        const pack = { ...input, id: nextNumber(w.claimPacks.map((p) => p.id), `CP-${now.slice(0, 4)}-`, 3), amount: null, status: "draft" as const, draftedBy: by, draftedAt: now, submittedAt: null, confirmedAt: null, confirmedById: null, statementNo: null };
        w.claimPacks.push(pack);
        log(w, now, by, "claimPack.drafted", { kind: "claimPack", id: pack.id }, `Drafted claim pack ${pack.id}`);
        return copyOf(pack);
      }),
    submit: async (id, input) =>
      s.write(["claimPacks"], (w) => {
        const p = find(w, id);
        if (p.status !== "draft") refuse(`${id} has already been submitted.`);
        if (!(input.amount > 0)) invalid("The pack amount must be more than zero.");
        Object.assign(p, { status: "submitted", amount: input.amount, submittedAt: s.nowIso() });
        log(w, s.nowIso(), human(input.byPersonId), "claimPack.submitted", { kind: "claimPack", id }, `Submitted ${id} for ${formatAed(input.amount)}`);
        return copyOf(p);
      }),
    confirm: async (id, input) =>
      s.write(["claimPacks"], (w) => {
        const p = find(w, id);
        if (p.status !== "submitted") refuse(`${id} is not awaiting confirmation.`);
        Object.assign(p, { status: "confirmed", confirmedAt: s.nowIso(), confirmedById: input.byPersonId, statementNo: `SOA-${id.slice(3)}` });
        log(w, s.nowIso(), human(input.byPersonId), "claimPack.confirmed", { kind: "claimPack", id }, `Confirmed ${id}; statement of account issued`);
        return copyOf(p);
      }),
    dispute: async (id, input) =>
      s.write(["claimPacks", "disputes"], (w) => {
        const p = find(w, id);
        if (p.status !== "submitted") refuse(`${id} is not awaiting confirmation.`);
        if (!(input.amount > 0) || input.amount > (p.amount ?? 0)) invalid(`The disputed amount must be between zero and ${formatAed(p.amount ?? 0)}.`);
        mustSlaDays(input.slaDays);
        const now = s.nowIso();
        const by = human(input.byPersonId);
        const d: Dispute = {
          id: nextNumber(w.disputes.map((x) => x.id), `DSP-${now.slice(0, 4)}-`, 3), claimId: null, claimLineId: null, claimPackId: id, partnerId: null, principalId: p.principalId,
          amount: input.amount, storeIds: [], reason: input.reason, status: "raised", raisedBy: by, raisedAt: now, slaDueAt: addDays(now, input.slaDays), letterId: null,
          thread: [{ at: now, actor: by, body: input.body, evidenceId: null }], outcome: null, resolvedAt: null
        };
        p.status = "disputed";
        w.disputes.push(d);
        log(w, now, by, "claimPack.disputed", { kind: "claimPack", id }, `Disputed ${formatAed(input.amount)} of ${id}`, input.body);
        return copyOf(d);
      }),
    recordPayment: async (id, input) =>
      s.write(["claimPacks", "paymentConfirmations"], (w) => {
        const p = find(w, id);
        if (p.status !== "confirmed") refuse(`${id} must be confirmed before payment.`);
        if (!(input.amount > 0)) invalid("The payment amount must be more than zero.");
        const pay = { id: nextNumber(w.paymentConfirmations.map((x) => x.id), `PAY-${s.nowIso().slice(0, 4)}-`, 3), claimPackId: id, amount: input.amount, reference: input.reference, paidAt: s.nowIso(), proofDocumentName: input.proofDocumentName, recordedById: input.byPersonId };
        w.paymentConfirmations.push(pay);
        p.status = "paid";
        log(w, s.nowIso(), human(input.byPersonId), "claimPack.paid", { kind: "claimPack", id }, `Payment of ${formatAed(input.amount)} recorded`);
        return copyOf(pay);
      })
  };
}
