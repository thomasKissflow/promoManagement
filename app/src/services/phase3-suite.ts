// The Phase 3 services contract (rebase T3.3; checklist T3.3-02 … T3.3-13): proof and line claims, finance review and
// its parallel arms, posting approval with park / post / reverse (D67), ERP, principal acceptance and the routed
// disputes (D59), review, and the deduction intake, matching, close with dispute and link (M1 / M2, D30). It runs on the
// demo services (demo/services.test.ts) and on the Kissflow services over the simulated Kissflow
// (kissflow/services.contract.test.ts), where every write is walked through the native steps and read back. Real seed
// values throughout: the Act 2–4 story numbers are asserted as computed.
import { describe, expect, it } from "vitest";
import { postedRoundFigures } from "@/domain/engines";
import type { Actor, TradeActivity } from "@/domain/types";
import { ServiceError } from "./contracts";
import type { ServicesFactory, TestServices } from "./factories";

const SC = "PRM-2026-0142";
const DN = "DN-PG-2291";
const human = (personId: string): Actor => ({ kind: "human", personId });
const mariam = human("ps-mariam");
const arjun = human("ps-arjun");
const settler: Actor = { kind: "agent", agent: "straight_through_settler" };

async function refused(p: Promise<unknown>, text?: RegExp): Promise<void> {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e, "expected a refusal").toBeInstanceOf(ServiceError);
  if (text !== undefined) expect((e as Error).message).toMatch(text);
}
const ta = (p: TradeActivity | null) => (p as TradeActivity).tradeActivity;

/** Act 2: line decisions on the Palmgate statement deduction, the link (M1 in the one-account demo), close with a dispute. */
async function act2(svc: TestServices): Promise<TradeActivity> {
  await svc.claims.decideLine({ lineId: `${DN}-L4`, action: "accept", amount: 132_000, by: mariam });
  await svc.claims.decideLine({ lineId: `${DN}-L4`, action: "dispute", amount: 36_000, by: mariam, dispute: { reason: "missing_evidence", storeIds: ["st-pg-silicon-oasis", "st-pg-motor-city", "st-pg-al-qusais"], slaDays: 10 } });
  await svc.claims.decideLine({ lineId: `${DN}-L5`, action: "dispute", amount: 22_800, by: mariam, dispute: { reason: "duplicate", slaDays: 10 } });
  const link = await svc.claims.linkDeduction(DN, { by: mariam, activityId: SC });
  expect(link.mode).toBe("M1");
  expect(link.note).toMatch(/applied now because you are also the current assignee/);
  const closed = await svc.claims.closeDeduction(DN, { byPersonId: "ps-mariam", outcome: "dispute", note: "Duplicate of DN-PG-2244-L1 already disputed" });
  expect(closed.claim.deduction?.stageCode).toBe("DED.DONE");
  return link.activity;
}

/** Act 2 decision and Act 3 up to posting approval: Insufficient proof + Send to posting, the disputes resolve, the proof arm closes. */
async function toPostingApproval(svc: TestServices): Promise<TradeActivity> {
  await act2(svc);
  const decided = await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["insufficient_proof", "send_to_posting"], comments: "Motor City has no photo yet; the rest is cleared." });
  expect(ta(decided).stageCode).toBe("ACT.FIN_PROOF");
  const disputes = (await svc.disputes.list()).filter((d) => d.claimId === DN && d.status === "raised");
  const missing = disputes.find((d) => d.reason === "missing_evidence");
  const dup = disputes.find((d) => d.reason === "duplicate");
  await svc.disputes.resolve(missing?.id ?? "", { byPersonId: "ps-mariam", recovered: 24_000, accepted: 12_000, writtenOff: 0, note: "Motor City proven by the retailer's photo; two stores conceded" });
  await svc.disputes.resolve(dup?.id ?? "", { byPersonId: "ps-mariam", recovered: 22_800, accepted: 0, writtenOff: 0 });
  return svc.tradeActivities.reworkProof(SC, { byPersonId: "ps-rania", note: "Motor City photo attached" });
}

export function phase3Contract(f: ServicesFactory): void {
  describe(`Phase 3 services (T3.3), ${f.name}`, () => {
    it("Act 2–3: link (M1), close with dispute, Insufficient proof + Send to posting, the proof arm closes, round 2 parked at 421,400", async () => {
      const svc = f.make();
      const at = await toPostingApproval(svc);
      expect(ta(at).stageCode).toBe("ACT.POST_APPR");
      expect(ta(at).cofundingInitial).toBe(60);
      expect(ta(at).deduction).toMatchObject({ claimSource: "deduction", deductionId: DN, statementAmount: 468_200 });
      const set = (await svc.settlements.list()).find((s) => s.id === ta(at).finance.postingSetId);
      // D76: the overnight set reversed before posting was Round 2 attempt 1, so Act 3 parks Round 2 attempt 2.
      expect(set?.postingSet).toMatchObject({ activityId: SC, round: 2, attempt: 2, parkStatus: "parked", totalGross: 421_400, idempotencyKey: `${SC}:R2:A2:park` });
      expect(set?.amount).toBe(421_400);
      const docs = Object.fromEntries((set?.postingSet?.lines ?? []).map((l) => [l.document, l.amountGross]));
      expect(docs.customer_credit_note).toBe(421_400);
      expect(docs.principal_fund_draw ?? (docs.principal_debit_note ?? 0) - 10_836).toBeCloseTo(216_720, 2);
      expect(docs.distributor_share).toBeCloseTo(160_533.34, 2);
      expect(docs.margin_adjustment).toBeCloseTo(24_080, 2);
      expect(set?.postingSet?.erpDocNumbers).toMatch(/^CN-2026-\d{4} · SIM-/);
    });

    it("Act 3–4: posting approval posts (human only), ERP completes on the next catch-up, the principal accepts, review closes; claim pack 444,200", async () => {
      const svc = f.make();
      await toPostingApproval(svc);
      await refused(svc.tradeActivities.approvePosting(SC, { by: settler }), /D29/);
      const posted = await svc.tradeActivities.approvePosting(SC, { by: arjun });
      expect(ta(posted).stageCode).toBe("ACT.ERP");
      expect(ta(posted).finance.erpStatus).toMatch(/Simulated ERP/);
      const erp = await svc.tradeActivities.completeErp(SC, { by: settler });
      expect(ta(erp).stageCode).toBe("ACT.P_ACCEPT");
      expect(ta(erp).acceptance?.required).toBe(true);
      expect(ta(erp).acceptance?.disputeExtraApproverIds).toEqual(["ps-tariq"]);
      await refused(svc.tradeActivities.principalAccept(SC, { byPersonId: "ps-claire" }));
      const accepted = await svc.tradeActivities.principalAccept(SC, { byPersonId: "ps-daniel" });
      expect(ta(accepted).stageCode).toBe("ACT.REVIEW");
      const closed = await svc.tradeActivities.closeReview(SC, { byPersonId: "ps-rania" });
      expect(ta(closed).stageCode).toBe("ACT.DONE");
      const w = svc.debugWorld();
      expect(postedRoundFigures(w, "CP-2026-014").amount).toBe(444_200);
      const notices = w.notificationLog.filter((n) => n.record.id === SC).map((n) => n.event);
      expect(notices).toEqual(expect.arrayContaining(["finance_returned"]));
    });

    it("park twice and post twice: the same key and numbers, nothing parked or posted again (D67)", async () => {
      const svc = f.make();
      await toPostingApproval(svc);
      const before = svc.debugWorld();
      const again = await svc.tradeActivities.parkPosting(SC, { by: arjun });
      const after = svc.debugWorld();
      expect(after.settlements).toEqual(before.settlements);
      expect(after.creditNotes).toEqual(before.creditNotes);
      expect(ta(again).finance.postingSetId).toBe(ta(before.promotions.find((p) => p.id === SC) as TradeActivity).finance.postingSetId);
      await svc.tradeActivities.approvePosting(SC, { by: arjun });
      const posted = svc.debugWorld().settlements;
      await svc.tradeActivities.approvePosting(SC, { by: arjun });
      expect(svc.debugWorld().settlements).toEqual(posted);
      expect(posted.find((s) => s.id === ta(again).finance.postingSetId)?.postingSet?.idempotencyKey).toBe(`${SC}:R2:A2:post`);
    });

    it("send back from posting approval reverses the parked set first; the next entry parks attempt 2; posting a reversed set is refused", async () => {
      const svc = f.make();
      const at = await toPostingApproval(svc);
      const first = ta(at).finance.postingSetId;
      const back = await svc.tradeActivities.sendBack(SC, { byPersonId: "ps-arjun", note: "Recheck the margin rule", to: "ACT.FIN" });
      expect(ta(back).stageCode).toBe("ACT.FIN");
      const w = svc.debugWorld();
      const reversed = w.settlements.find((s) => s.id === first);
      expect(reversed?.postingSet).toMatchObject({ parkStatus: "reversed", reversed: true, reversalReason: "Recheck the margin rule" });
      expect(w.creditNotes.find((c) => c.id === reversed?.creditNoteId)?.status).toBe("void");
      await refused(svc.tradeActivities.sendBack(SC, { byPersonId: "ps-arjun", note: "x", to: "ACT.EXEC" }));
      const again = await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["send_to_posting"] });
      const next = svc.debugWorld().settlements.find((s) => s.id === ta(again).finance.postingSetId);
      expect(next?.postingSet).toMatchObject({ round: 2, attempt: 3, parkStatus: "parked", totalGross: 421_400 });
    });

    it("the Settler completes finance review only within its limits, and never at posting approval", async () => {
      const svc = f.make();
      await act2(svc);
      // L4 still has 36,000 disputed and L5 is a duplicate: not every line is cleared.
      await refused(svc.tradeActivities.financeDecide(SC, { by: settler, decision: ["send_to_posting"] }), /Settler cannot complete/);
      await refused(svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["insufficient_proof"] }), /Comments are required/);
      await refused(svc.tradeActivities.financeDecide(SC, { by: mariam, decision: [] }));
    });

    it("a claim or co-funding change runs the re-approval arm with the levels of record, in parallel with master data; the join returns to finance review", async () => {
      const svc = f.make();
      await act2(svc);
      const d = await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["master_data_correction", "cofunding_change"], comments: "Co-funding should be 50%; the legal entity is wrong" });
      expect(ta(d).finance.openArms).toEqual(["ACT.FIN_MD", "ACT.FIN_RET"]);
      const ret = await svc.tradeActivities.financeReturn(SC, { byPersonId: "ps-rania", cofundingPct: 50 });
      expect(ta(ret).finance).toMatchObject({ reapprovalR3Required: true, reapprovalR4Required: true, openArms: ["ACT.FIN_MD", "ACT.R2"] });
      await refused(svc.tradeActivities.reapprove(SC, { byPersonId: "ps-tariq" }));
      const r2 = await svc.tradeActivities.reapprove(SC, { byPersonId: "ps-khalid" });
      expect(ta(r2).finance.openArms).toEqual(["ACT.FIN_MD", "ACT.R4"]);
      const r4 = await svc.tradeActivities.reapprove(SC, { byPersonId: "ps-tariq" });
      expect(ta(r4).finance.openArms).toEqual(["ACT.FIN_MD"]);
      expect(ta(r4).stageCode).toBe("ACT.FIN_MD");
      const md = await svc.tradeActivities.reworkMasterData(SC, { byPersonId: "ps-rania", note: "Entity checked" });
      expect(ta(md).stageCode).toBe("ACT.FIN");
      expect(ta(md).cofundingPct).toBe(50);
      expect(ta(md).cofundingInitial).toBe(60);
    });

    it("principal disputes follow their route: missing evidence → level 3, pricing → initiator, over-claim → finance + extra approval, duplicate → finance", async () => {
      const routes: Array<[Parameters<TestServices["tradeActivities"]["principalDispute"]>[1]["reason"], string, string[]]> = [
        ["missing_evidence", "ACT.P_DISPUTE_L3", []], ["price_mismatch", "ACT.P_DISPUTE_INIT", []], ["over_claim", "ACT.P_DISPUTE", ["ACT.P_DISPUTE_EXTRA"]], ["duplicate", "ACT.P_DISPUTE", []]
      ];
      for (const [reason, step, extra] of routes) {
        const svc = f.make();
        await toPostingApproval(svc);
        await svc.tradeActivities.approvePosting(SC, { by: arjun });
        const erp = await svc.tradeActivities.completeErp(SC, { by: arjun });
        await refused(svc.tradeActivities.principalDispute(SC, { byPersonId: "ps-daniel", reason, note: " " }));
        const d = await svc.tradeActivities.principalDispute(SC, { byPersonId: "ps-daniel", reason, note: `Disputed: ${reason}` });
        expect(ta(d).stageCode, reason).toBe(step);
        expect(ta(d).acceptance).toMatchObject({ outcome: "disputed", disputeReason: reason, requiresExtraApproval: extra.length > 0 });
        const responder = step === "ACT.P_DISPUTE_INIT" ? "ps-rania" : step === "ACT.P_DISPUTE_L3" ? (ta(erp).acceptance?.disputeApproverIds[0] ?? "") : "ps-arjun";
        const r = await svc.tradeActivities.disputeRespond(SC, { byPersonId: responder, response: "Dispute settled: the photo pack covers it" });
        expect(ta(r).stageCode, reason).toBe(extra[0] ?? "ACT.P_ACCEPT");
        if (extra.length > 0) expect(ta(await svc.tradeActivities.disputeRespond(SC, { byPersonId: "ps-tariq", response: "Settlement approved" })).stageCode).toBe("ACT.P_ACCEPT");
        const notices = svc.debugWorld().notificationLog.filter((n) => n.event === "principal_dispute" && n.record.id === SC);
        expect(notices.length, reason).toBeGreaterThan(0);
      }
    });

    it("execution claims: line claims and totals at Execution, the proof gate, the Deadline Shepherd's overdue move (cap still applies)", async () => {
      const svc = f.make();
      const id = "PRM-2026-0149";
      await refused(svc.tradeActivities.submitProof(id, { byPersonId: "ps-mariam", lines: [{ lineId: `${id}-L3`, claimAmountGross: 10_000 }] }), /does not hold/);
      const saved = await svc.tradeActivities.submitProof(id, { byPersonId: "ps-rania", lines: [{ lineId: `${id}-L3`, claimAmountGross: 10_500, customerInvoiceNo: "PG-INV-9001", proofRef: "PG-BARSHA-PHOTO.jpg" }] });
      expect(ta(saved).finance).toMatchObject({ claimTotalGross: 10_500, claimBase: 10_000, claimTax: 500 });
      expect(ta(saved).stageCode).toBe("ACT.EXEC");
      await refused(svc.tradeActivities.submitProof(id, { byPersonId: "ps-rania", lines: [{ lineId: `${id}-L3`, claimAmountGross: 11_000 }], submit: true }), /proof gate/);
      await refused(svc.tradeActivities.markProofOverdue(id, { by: { kind: "agent", agent: "deadline_shepherd" } }), /not overdue/);
      const late = f.make("2026-10-06T09:00:00+04:00");
      const moved = await late.tradeActivities.markProofOverdue(id, { by: { kind: "agent", agent: "deadline_shepherd" } });
      expect(ta(moved)).toMatchObject({ stageCode: "ACT.EXEC_LATE", proofOverdue: true });
      expect(late.debugWorld().notificationLog.some((n) => n.event === "proof_due" && n.record.id === id)).toBe(true);
    });

    it("a round claimed through execution only: the proof gate passes on a verified store, finance review sends it to posting, the set settles the activity line (no deduction, D79)", async () => {
      const svc = f.make();
      const id = "PRM-2026-0149";
      const w = svc.debugWorld();
      const verified = w.evidence.filter((e) => e.promotionId === id && e.verdicts.every((v) => v.state === "pass") && e.geofence === "inside").map((e) => e.storeId);
      const line = w.promotionLines.find((l) => l.promotionId === id && l.storeId !== null && verified.includes(l.storeId));
      expect(line, "a display line on a verified store").toBeDefined();
      const sent = await svc.tradeActivities.submitProof(id, { byPersonId: "ps-rania", submit: true, lines: [{ lineId: line?.id ?? "", claimAmountGross: 10_500, customerInvoiceNo: "PG-INV-9002", proofRef: "PG-PHOTO.jpg" }] });
      expect(ta(sent)).toMatchObject({ stageCode: "ACT.FIN", cofundingInitial: 50, deduction: { claimSource: "execution" } });
      const parked = await svc.tradeActivities.financeDecide(id, { by: mariam, decision: ["send_to_posting"] });
      const set = svc.debugWorld().settlements.find((s) => s.id === ta(parked).finance.postingSetId);
      expect(set).toMatchObject({ claimId: null, amount: 10_500, allocations: [{ lineId: line?.id, amount: 10_500 }], postingSet: { activityId: id, round: 1, attempt: 1, parkStatus: "parked", totalGross: 10_500 } });
    });

    it("deduction intake: a portal claim needs the Retail Partner's own upload; a deduction needs a customer or settlement account; matching classifies (D58)", async () => {
      const svc = f.make();
      const base = {
        documentNumber: "PC-PG-3101", channel: "portal_claim" as const, partnerId: "rp-palmgate", principalId: "pr-verdalia", statementAmount: 21_000, format: "pdf_deduction_note" as const, language: "en" as const,
        documentName: "PC-PG-3101.pdf", uploadedBy: human("ps-faisal"), intakeConfidence: 0.95, intakeSource: "ai" as const,
        lines: [{ promotionLineIds: [], mechanicId: "mech-display", skuId: null, storeIds: ["st-pg-al-barsha"], description: "Display Al Barsha", retailerRef: "PC-3101-1", periodStart: "2026-08-24T00:00:00+04:00", periodEnd: "2026-09-29T00:00:00+04:00", claimedQty: 1, claimedAmount: 10_500 },
          { promotionLineIds: [], mechanicId: "mech-display", skuId: null, storeIds: ["st-pg-mirdif"], description: "Display Mirdif", retailerRef: "PC-3101-2", periodStart: "2026-08-24T00:00:00+04:00", periodEnd: "2026-09-29T00:00:00+04:00", claimedQty: 1, claimedAmount: 10_500 }]
      };
      await refused(svc.claims.intakeDeduction({ ...base, uploadedBy: mariam }, { kind: "agent", agent: "claim_intake" }), /portal claim/);
      await refused(svc.claims.intakeDeduction({ ...base, partnerId: null, settlementAccount: null }, { kind: "agent", agent: "claim_intake" }), /customer account or a settlement account/);
      const c = await svc.claims.intakeDeduction(base, { kind: "agent", agent: "claim_intake" });
      expect(c.deduction).toMatchObject({ stageCode: "DED.INTAKE", channel: "portal_claim", statementAmount: 21_000 });
      expect(svc.debugWorld().activity.at(-1)?.summary).toMatch(/AI \+ rules/);
      const m = await svc.claims.matchDeduction("PC-PG-3101", {
        by: { kind: "agent", agent: "exception_worker" }, proposedActivityId: "PRM-2026-0149",
        lines: [{ lineId: "PC-PG-3101-L1", status: "matched", reason: "Display line Al Barsha", promotionLineIds: ["PRM-2026-0149-L3"] }, { lineId: "PC-PG-3101-L2", status: "unmatched", reason: "Mirdif not in the claim window" }]
      });
      expect(m.deduction).toMatchObject({ stageCode: "DED.MATCH", matchedAmount: 10_500, unmatchedAmount: 10_500, classification: "partially_matched", proposedActivityId: "PRM-2026-0149", linkStatus: "proposed" });
      await refused(svc.claims.closeDeduction("PC-PG-3101", { byPersonId: "ps-mariam", outcome: "write_off" }), /Phase 4/);
      await refused(svc.claims.closeDeduction("PC-PG-3101", { byPersonId: "ps-mariam" }), /dispute/);
      const closed = await svc.claims.closeDeduction("PC-PG-3101", { byPersonId: "ps-mariam", outcome: "dispute", note: "Mirdif is outside the claim" });
      expect(closed.claim.deduction).toMatchObject({ stageCode: "DED.DONE", closeOutcome: "dispute" });
      expect(closed.disputes.map((d) => [d.claimLineId, d.amount, d.route?.routeTo])).toEqual([["PC-PG-3101-L2", 10_500, "finance"]]);
    });

    it("the link: refused past finance review and when already claimed through execution; the Exception Queue Worker only proposes", async () => {
      const svc = f.make();
      const proposed = await svc.claims.linkDeduction("DF-CLM-0612", { by: { kind: "agent", agent: "exception_worker" }, activityId: "PRM-2026-0147" });
      expect(proposed.mode).toBe("proposed");
      expect(ta(proposed.activity).stageCode).toBe("ACT.EXEC");
      await refused(svc.claims.linkDeduction("DF-CLM-0612", { by: mariam, activityId: "PRM-2026-0131" }), /another activity|past finance review/);
      const line = svc.debugWorld().claimLines.find((l) => l.id === "DF-CLM-0612-L1");
      await svc.tradeActivities.submitProof("PRM-2026-0147", { byPersonId: "ps-omar", lines: [{ lineId: line?.promotionLineIds[0] ?? "", claimAmountGross: 1_000, customerInvoiceNo: line?.retailerRef ?? "" }] });
      await refused(svc.claims.linkDeduction("DF-CLM-0612", { by: mariam, activityId: "PRM-2026-0147" }), /already claimed through execution/i);
    });

    it("0144: two deductions link to one activity (D63), the round posts in 2 documents, and the posted notice reaches the principal's finance contact", async () => {
      const svc = f.make();
      await svc.claims.linkDeduction("DF-CLM-0613", { by: mariam, activityId: "PRM-2026-0144" });
      const second = await svc.claims.linkDeduction("DF-CLM-0614", { by: mariam, activityId: "PRM-2026-0144" });
      expect(ta(second.activity)).toMatchObject({ stageCode: "ACT.FIN", deduction: { deductionId: "DF-CLM-0613", deductionClaimAmount: 65_100 } });
      const d = await svc.tradeActivities.financeDecide("PRM-2026-0144", { by: mariam, decision: ["send_to_posting"] });
      const set = svc.debugWorld().settlements.find((s) => s.id === ta(d).finance.postingSetId);
      expect(set?.postingSet?.lines.map((l) => [l.document, l.amountBase, l.taxAmount])).toEqual([["customer_credit_note", 62_000, 3_100], ["principal_debit_note", 62_000, 3_100]]);
      await svc.tradeActivities.approvePosting("PRM-2026-0144", { by: arjun });
      const posted = svc.debugWorld().notificationLog.filter((n) => n.event === "posted" && n.record.id === "PRM-2026-0144");
      expect(posted.map((n) => n.recipientPersonId)).toEqual(["ps-claire"]);
    });

    it("notices (rules 10–15): a comment for the principal at finance review reaches the principal's contacts; a finance return reaches the initiator", async () => {
      const svc = f.make();
      await svc.tradeActivities.financeDecide("PRM-2026-0145", { by: mariam, decision: ["master_data_correction"], comments: "The sales unit is wrong", commentsForPrincipal: "Your claim pack follows once the sales unit is fixed" });
      const log = svc.debugWorld().notificationLog.filter((n) => n.record.id === "PRM-2026-0145");
      expect(log.filter((n) => n.event === "principal_comment").map((n) => n.recipientPersonId)).toEqual(["ps-daniel"]);
      expect(log.filter((n) => n.event === "finance_returned").map((n) => n.recipientPersonId)).toEqual(["ps-omar"]);
    });

    it("M2: an analyst who does not hold the activity's step records the link; the assignee's next action applies it (D30)", async () => {
      const svc = f.makeWith((w) => {
        for (const p of w.people) if (p.id === "ps-mariam") p.kissflowUserId = "UsMariamOwn";
      });
      const r = await svc.claims.linkDeduction("DF-CLM-0613", { by: mariam, activityId: "PRM-2026-0144" });
      expect(r.mode).toBe("M2");
      expect(ta(r.activity).stageCode).toBe("ACT.EXEC");
      expect(r.claim.deduction?.pendingLink).toMatchObject({ activityId: "PRM-2026-0144", requestedById: "ps-mariam" });
      await refused(svc.claims.applyLink("DF-CLM-0613", { byPersonId: "ps-mariam" }), /does not hold/);
      const applied = await svc.claims.applyLink("DF-CLM-0613", { byPersonId: "ps-omar" });
      expect(ta(applied.activity).stageCode).toBe("ACT.FIN");
      expect(applied.claim.deduction).toMatchObject({ linkStatus: "applied", linkedActivityIds: ["PRM-2026-0144"], pendingLink: null });
    });

    it("no Phase 3 service writes the Phase 4 claim-loop fields (Claim_Route, Claimers, Force_Submitted)", async () => {
      const svc = f.make();
      await toPostingApproval(svc);
      for (const c of svc.debugWorld().claims) if (c.deduction !== undefined) expect([c.deduction.claimRoute, c.deduction.claimerIds, c.deduction.forceSubmitted], c.id).toEqual([null, [], false]);
    });
  });
}
