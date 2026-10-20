// The Phase 3 services contract (rebase T3.3; checklist T3.3-02 … T3.3-13): proof and line claims, finance review and
// its parallel arms, posting approval with park / post / reverse (D67), ERP, principal acceptance and the routed
// disputes (D59), review, and the deduction intake, matching, close with dispute and link (M1 / M2, D30). It runs on the
// demo services (demo/services.test.ts) and on the Kissflow services over the simulated Kissflow
// (kissflow/services.contract.test.ts), where every write is walked through the native steps and read back. Real seed
// values throughout: the Act 2–4 story numbers are asserted as computed.
import { S4_DEDUCTION_IDS } from "@/seed/sliceS4";
import { describe, expect, it } from "vitest";
import { APPROVAL_PHASE_STEPS, decisionsOfRecord, postedRoundFigures, type DecisionOfRecord } from "@/domain/engines";
import type { Actor, Claim, TradeActivity } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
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
const dedOf = (svc: TestServices, id: string): Claim["deduction"] => svc.debugWorld().claims.find((c) => c.id === id)?.deduction;
/** A paper claim typed by hand: one price-off line on Botanics Argan Conditioner (Back to School Hair Care's L2). */
const manualClaim = (id: string, ref: string) => ({
  documentNumber: id, channel: "manual" as const, partnerId: "rp-palmgate", principalId: "pr-verdalia", statementAmount: 33_600, format: "pdf_deduction_note" as const, language: "en" as const,
  documentName: `${id} (paper claim)`, uploadedBy: human("ps-mariam"), intakeConfidence: null, intakeSource: "manual" as const,
  lines: [{ promotionLineIds: [], mechanicId: "mech-price-off", skuId: "sku-vb-aco", storeIds: [], description: "Price-off Botanics Argan Conditioner", retailerRef: ref, periodStart: "2026-08-24T00:00:00+04:00", periodEnd: "2026-09-20T00:00:00+04:00", claimedQty: 1_200, claimedAmount: 33_600 }]
});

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

const must = <T>(x: T | null | undefined): T => {
  expect(x).toBeDefined();
  expect(x).not.toBeNull();
  return x as T;
};

/** Act 3's retail reply: Faisal answers Motor City with a photo, and DSP-…'s 24,000 concedes Silicon Oasis and Al Qusais. */
async function concedeTwoStores(svc: TestServices): Promise<void> {
  const missing = (await svc.disputes.list()).find((d) => d.claimId === DN && d.reason === "missing_evidence" && d.status === "raised");
  const faisal = human("ps-faisal");
  const ev = await svc.execution.addEvidence({
    visitId: null, promotionId: SC, storeId: "st-pg-motor-city", capturedBy: { kind: "retailer", personId: "ps-faisal" }, capturedAt: "2026-08-12T12:00:00+04:00", lat: 0, lng: 0, geofence: "unknown",
    photo: { kind: "illustration", seed: "motor-city-gondola.jpg", display: true, priceTag: "promo", brandHue: 40 }, verdicts: [{ check: "display", state: "warn", label: "Display not yet checked" }], source: "rules", aiConfidence: null
  }, faisal);
  await svc.disputes.respond(missing?.id ?? "", { by: faisal, body: "Photo from our staff for Palmgate Motor City.", evidenceId: ev.id });
  await svc.disputes.resolve(missing?.id ?? "", { byPersonId: "ps-mariam", recovered: 24_000, accepted: 12_000, writtenOff: 0 });
}

/** Walks the re-approval arm with the levels of record (Khalid at level 2, Tariq at levels 3 and 4) until it joins. */
async function reapproveAll(svc: TestServices): Promise<void> {
  const by = new Map([["ACT.R2", "ps-khalid"], ["ACT.R3", "ps-tariq"], ["ACT.R4", "ps-tariq"]]);
  for (let i = 0; i < 4; i++) {
    const arms: readonly string[] = ta(await svc.tradeActivities.get(SC)).finance.openArms ?? [];
    const person = arms.map((a) => by.get(a)).find((x) => x !== undefined);
    if (person === undefined) return;
    await svc.tradeActivities.reapprove(SC, { byPersonId: person });
  }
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

    it("the decisions of record after Act 3–4: round 2's finance review by Mariam, its posting approval by Arjun, the principal's acceptance, after a fresh read (close fix-B, D113)", async () => {
      const svc = f.make();
      await toPostingApproval(svc);
      await svc.tradeActivities.approvePosting(SC, { by: arjun });
      await svc.tradeActivities.completeErp(SC, { by: settler });
      await svc.tradeActivities.principalAccept(SC, { byPersonId: "ps-daniel" });
      const w = (await f.reopen(svc, DEMO_DESIGN_NOW)).debugWorld();
      const p = must(w.promotions.find((x) => x.id === SC));
      const who = (d: DecisionOfRecord) => (d.by === null ? null : d.by.kind === "human" ? d.by.personId : d.by.agent);
      const all = decisionsOfRecord(p, w);
      // The approval phase from the seed (the levels of record, not the legacy authority entry), then the finance era.
      expect(all.filter((d) => APPROVAL_PHASE_STEPS.has(d.step)).map((d) => [d.step, d.level, who(d)])).toEqual([["funds", null, "ps-arjun"], ["level", 2, "ps-khalid"], ["level", 4, "ps-tariq"], ["principal", null, "ps-daniel"]]);
      // Finance review is Mariam's decision row (the set itself was parked when Rania closed the proof arm).
      const act3 = all.filter((d) => d.at === DEMO_DESIGN_NOW && !APPROVAL_PHASE_STEPS.has(d.step)).map((d) => [d.step, d.round, d.detail, who(d), d.note]);
      expect(act3).toEqual([
        ["finance_review", null, "Insufficient proof + Send to posting", "ps-mariam", "Motor City has no photo yet; the rest is cleared."],
        ["posting", 2, null, "ps-arjun", null],
        ["acceptance", null, null, "ps-daniel", null]
      ]);
      const set = must(w.settlements.find((s) => s.id === all.find((d) => d.step === "posting" && d.round === 2)?.ref));
      expect([set.amount, set.postingSet?.attempt, set.postingSet?.postedById]).toEqual([421_400, 2, "ps-arjun"]);
      // The overnight round 2 attempt 1, reversed before Act 3, keeps its finance review with the reversal said on it.
      expect(all.filter((d) => d.step === "finance_review" && d.round === 2 && d.ref !== set.id).map((d) => [who(d), d.note?.startsWith("Round reversed")])).toEqual([["straight_through_settler", true]]);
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
      // The re-approvals are decisions of record from their activity rows, after a fresh read too (D113).
      const w = (await f.reopen(svc, DEMO_DESIGN_NOW)).debugWorld();
      const re = decisionsOfRecord(must(w.promotions.find((x) => x.id === SC)), w).filter((x) => x.step === "reapproval");
      expect(re.map((x) => [x.level, x.by?.kind === "human" ? x.by.personId : null, x.at])).toEqual([[2, "ps-khalid", DEMO_DESIGN_NOW], [4, "ps-tariq", DEMO_DESIGN_NOW]]);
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

    it("Act 9: a shelf photo captured in market lands on the store's activity line as its proof, Attached then Verified once the check passes (spec-05)", async () => {
      const svc = f.make();
      const id = "PRM-2026-0149";
      const lineOf = async () => (await svc.promotions.lines(id)).find((l) => l.storeId === "st-pg-mirdif");
      const before = (await lineOf())?.tradeLine?.claim;
      expect(before?.proofStatus === "verified").toBe(false);
      const ev = await svc.execution.addEvidence({
        visitId: null, promotionId: id, storeId: "st-pg-mirdif", capturedBy: { kind: "field", personId: "ps-joel" }, capturedAt: "2026-09-10T10:00:00+04:00", lat: 25.2167, lng: 55.4167, geofence: "inside",
        photo: { kind: "illustration", seed: "mirdif", display: true, priceTag: "promo", brandHue: 150 }, verdicts: [{ check: "display", state: "warn", label: "Display not yet checked" }], source: "rules", aiConfidence: null
      }, human("ps-joel"));
      expect((await lineOf())?.tradeLine?.claim).toMatchObject({ proofRef: ev.id, proofStatus: "submitted" });
      await svc.execution.overrideVerdict(ev.id, { byPersonId: "ps-rania", check: "display", state: "pass", note: "Gondola end built, banner visible" });
      expect((await lineOf())?.tradeLine?.claim).toMatchObject({ proofRef: ev.id, proofStatus: "verified" });
      const again = await f.reopen(svc, DEMO_DESIGN_NOW);
      expect((await again.promotions.lines(id)).find((l) => l.storeId === "st-pg-mirdif")?.tradeLine?.claim).toMatchObject({ proofRef: ev.id, proofStatus: "verified" });
    });

    it("a pack over a round claimed through execution counts it: the mechanic from the activity line, proven by its attached proof (logic-07)", async () => {
      const svc = f.make();
      const id = "PRM-2026-0149";
      const w = svc.debugWorld();
      const verified = w.evidence.filter((e) => e.promotionId === id && e.verdicts.every((v) => v.state === "pass") && e.geofence === "inside").map((e) => e.storeId);
      const line = w.promotionLines.find((l) => l.promotionId === id && l.storeId !== null && verified.includes(l.storeId));
      await svc.tradeActivities.submitProof(id, { byPersonId: "ps-rania", submit: true, lines: [{ lineId: line?.id ?? "", claimAmountGross: 10_500, customerInvoiceNo: "PG-INV-9002", proofRef: "PG-PHOTO.jpg" }] });
      await svc.tradeActivities.financeDecide(id, { by: mariam, decision: ["send_to_posting"] });
      await svc.tradeActivities.approvePosting(id, { by: arjun });
      const p = (await svc.promotions.get(id)) as TradeActivity;
      const pack = await svc.claimPacks.draft({ principalId: p.principalId, promotionIds: [id], cadence: "per_promotion", periodStart: p.start, periodEnd: p.end, narrativeId: null }, { kind: "agent", agent: "principal_reporter" });
      const fig = postedRoundFigures(svc.debugWorld(), pack.id);
      expect([fig.amount, fig.byMechanic, fig.evidenceCoverage, fig.meetsCoveragePolicy]).toEqual([10_500, [{ mechanicId: "mech-display", amount: 10_500 }], 1, true]);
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
      // Phase 4 adds Charge-back and Write-off (D122); D91 still asks for the link first, whatever the outcome.
      await refused(svc.claims.closeDeduction("PC-PG-3101", { byPersonId: "ps-mariam", outcome: "write_off" }), /Link the matched lines of PC-PG-3101 to .* first/);
      // D91: the matched line links to 0149 first; a closed deduction cannot link any more.
      await refused(svc.claims.closeDeduction("PC-PG-3101", { byPersonId: "ps-mariam", outcome: "dispute" }), /Link the matched lines of PC-PG-3101 to .* first/);
      await svc.claims.linkDeduction("PC-PG-3101", { by: mariam, activityId: "PRM-2026-0149" });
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

    // ── fix-1 (review findings) ──────────────────────────────────────────────────────────────────────────────
    it("decision 28: an activity with any execution claim takes no deduction link, whatever the invoice no.; its claims are not overwritten (spec-02, logic-04)", async () => {
      const svc = f.make();
      await svc.tradeActivities.submitProof("PRM-2026-0147", { byPersonId: "ps-omar", lines: [{ lineId: "PRM-2026-0147-L1", claimAmountGross: 5_000, customerInvoiceNo: "INV-OTHER-1" }, { lineId: "PRM-2026-0147-L2", claimAmountGross: 7_000, customerInvoiceNo: "INV-OTHER-2" }] });
      await refused(svc.claims.linkDeduction("DF-CLM-0612", { by: mariam, activityId: "PRM-2026-0147" }), /Already claimed through execution: Chill Back to School carries an execution claim of AED 12,000/);
      const a = await svc.tradeActivities.get("PRM-2026-0147");
      expect(ta(a)).toMatchObject({ stageCode: "ACT.EXEC", deduction: { claimSource: "execution", deductionId: null }, finance: { claimTotalGross: 12_000 } });
      const lines = (await svc.promotions.lines("PRM-2026-0147")).slice(0, 2).map((l) => l.tradeLine?.claim.claimAmountGross);
      expect(lines).toEqual([5_000, 7_000]);
      // D91: the close is not held for a link decision 28 refuses; the remainder is disputed as before.
      expect((await svc.claims.closeDeduction("DF-CLM-0612", { byPersonId: "ps-mariam", outcome: "dispute" })).claim.deduction?.stageCode).toBe("DED.DONE");
    });

    it("decision 28 at finance review: 0149 claimed through execution refuses a deduction on another invoice no. (spec-02)", async () => {
      const svc = f.make();
      const id = "PRM-2026-0149";
      const w = svc.debugWorld();
      const verified = w.evidence.filter((e) => e.promotionId === id && e.verdicts.every((v) => v.state === "pass") && e.geofence === "inside").map((e) => e.storeId);
      const line = w.promotionLines.find((l) => l.promotionId === id && l.storeId !== null && verified.includes(l.storeId));
      await svc.tradeActivities.submitProof(id, { byPersonId: "ps-rania", submit: true, lines: [{ lineId: line?.id ?? "", claimAmountGross: 10_500, customerInvoiceNo: "PG-INV-9002", proofRef: "PG-PHOTO.jpg" }] });
      await svc.claims.intakeDeduction(manualClaim("PG-MAN-0108", "PG-PO-7972"), mariam);
      await svc.claims.matchDeduction("PG-MAN-0108", { by: mariam, lines: [{ lineId: "PG-MAN-0108-L1", status: "matched", reason: "Price-off line", promotionLineIds: [`${id}-L2`] }] });
      await refused(svc.claims.linkDeduction("PG-MAN-0108", { by: mariam, activityId: id }), /Already claimed through execution: Back to School Hair Care carries an execution claim of AED 10,500/);
      expect(ta(await svc.tradeActivities.get(id))).toMatchObject({ stageCode: "ACT.FIN", deduction: { claimSource: "execution" }, finance: { claimTotalGross: 10_500 } });
    });

    it("a proposal and an M2 request survive a fresh read (D80): a deduction read live, matched with a proposal, requested (M2), applied by the holder (logic-01)", async () => {
      const svc = f.makeWith((w) => {
        for (const p of w.people) if (p.id === "ps-mariam") p.kissflowUserId = "UsMariamOwn";
      });
      await svc.claims.intakeDeduction(manualClaim("PG-MAN-0107", "PG-PO-7971"), mariam);
      await svc.claims.matchDeduction("PG-MAN-0107", { by: mariam, proposedActivityId: "PRM-2026-0149", lines: [{ lineId: "PG-MAN-0107-L1", status: "matched", reason: "Price-off line", promotionLineIds: ["PRM-2026-0149-L2"] }] });
      const r1 = await f.reopen(svc, DEMO_DESIGN_NOW);
      expect(dedOf(r1, "PG-MAN-0107")).toMatchObject({ linkStatus: "proposed", proposedActivityId: "PRM-2026-0149" });
      expect(dedOf(r1, "PG-MAN-0107")?.pendingLink ?? null).toBeNull();
      const r = await r1.claims.linkDeduction("PG-MAN-0107", { by: mariam, activityId: "PRM-2026-0149" });
      expect(r.mode).toBe("M2");
      const r2 = await f.reopen(r1, DEMO_DESIGN_NOW);
      expect(dedOf(r2, "PG-MAN-0107")).toMatchObject({ linkStatus: "proposed", proposedActivityId: "PRM-2026-0149", pendingLink: { activityId: "PRM-2026-0149", requestedById: "ps-mariam" } });
      const applied = await r2.claims.applyLink("PG-MAN-0107", { byPersonId: "ps-rania" });
      expect(ta(applied.activity).stageCode).toBe("ACT.FIN");
      expect(applied.claim.deduction).toMatchObject({ linkStatus: "applied", linkedActivityIds: ["PRM-2026-0149"], pendingLink: null });
    });

    it("D91 in the services: a deduction with matched lines that could still link is not closed before the link (logic-05)", async () => {
      const svc = f.make();
      await refused(svc.claims.closeDeduction("DF-CLM-0612", { byPersonId: "ps-mariam", outcome: "dispute" }), /Link the matched lines of DF-CLM-0612 to Chill Back to School first/);
      expect(dedOf(svc, "DF-CLM-0612")?.stageCode).toBe("DED.MATCH");
    });

    it("a deduction that is all duplicate reads Unmatched with AED 0 matched (logic-06)", async () => {
      const svc = f.make();
      const dup = svc.debugWorld().claimLines.find((l) => l.id === "DF-CLM-0612-L1");
      const c = await svc.claims.intakeDeduction({
        documentNumber: "DF-CLM-0740", channel: "email", partnerId: "rp-dunefresh", principalId: "pr-halden", statementAmount: dup?.claimedAmount ?? 0, format: "pdf_deduction_note", language: "en",
        documentName: "DF-CLM-0740.pdf", uploadedBy: { kind: "agent", agent: "claim_intake" }, intakeConfidence: 0.9, intakeSource: "manual",
        lines: [{ promotionLineIds: [], mechanicId: dup?.mechanicId ?? "", skuId: dup?.skuId ?? null, storeIds: dup?.storeIds ?? [], description: "Repeat", retailerRef: dup?.retailerRef ?? "", periodStart: dup?.periodStart ?? "", periodEnd: dup?.periodEnd ?? "", claimedQty: dup?.claimedQty ?? 0, claimedAmount: dup?.claimedAmount ?? 0 }]
      }, mariam);
      const m = await svc.claims.matchDeduction(c.id, { by: mariam, lines: [{ lineId: `${c.id}-L1`, status: "duplicate", reason: "Repeats DF-CLM-0612-L1", duplicateOfLineId: "DF-CLM-0612-L1" }] });
      expect(m.deduction).toMatchObject({ matchedAmount: 0, duplicateAmount: 48_300, unmatchedAmount: 0, classification: "unmatched" });
    });

    it("Act 3: the line claims follow the concession when DSP-2026-031 resolves: 12 stores × 12,000, the 2 conceded stores 0, lines and header 444,200 (spec-03)", async () => {
      const svc = f.make();
      await act2(svc);
      await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["insufficient_proof", "send_to_posting"], comments: "Motor City has no photo yet; the rest is cleared." });
      const disputes = (await svc.disputes.list()).filter((d) => d.claimId === DN && d.status === "raised");
      const missing = disputes.find((d) => d.reason === "missing_evidence");
      const dup = disputes.find((d) => d.reason === "duplicate");
      // Faisal answers Motor City with a photo and concedes Silicon Oasis and Al Qusais (the retail reply, Act 3).
      const faisal = human("ps-faisal");
      const ev = await svc.execution.addEvidence({
        visitId: null, promotionId: SC, storeId: "st-pg-motor-city", capturedBy: { kind: "retailer", personId: "ps-faisal" }, capturedAt: "2026-08-12T12:00:00+04:00", lat: 0, lng: 0, geofence: "unknown",
        photo: { kind: "illustration", seed: "motor-city-gondola.jpg", display: true, priceTag: "promo", brandHue: 40 }, verdicts: [{ check: "display", state: "warn", label: "Display not yet checked" }], source: "rules", aiConfidence: null
      }, faisal);
      await svc.disputes.respond(missing?.id ?? "", { by: faisal, body: "Photo from our staff for Palmgate Motor City.", evidenceId: ev.id });
      await svc.disputes.resolve(missing?.id ?? "", { byPersonId: "ps-mariam", recovered: 24_000, accepted: 12_000, writtenOff: 0 });
      await svc.disputes.resolve(dup?.id ?? "", { byPersonId: "ps-mariam", recovered: 22_800, accepted: 0, writtenOff: 0 });
      const lines = await svc.promotions.lines(SC);
      const display = lines.filter((l) => l.storeId !== null);
      expect(display.filter((l) => l.tradeLine?.claim.claimAmountGross === 12_000)).toHaveLength(12);
      expect(display.filter((l) => l.storeId === "st-pg-silicon-oasis" || l.storeId === "st-pg-al-qusais").map((l) => l.tradeLine?.claim.claimAmountGross ?? 0)).toEqual([0, 0]);
      const sum = Math.round(lines.reduce((x, l) => x + (l.tradeLine?.claim.claimAmountGross ?? 0), 0) * 100) / 100;
      expect(sum).toBe(444_200);
      expect(ta(await svc.tradeActivities.get(SC)).finance.claimTotalGross).toBe(444_200);
      const again = await f.reopen(svc, DEMO_DESIGN_NOW);
      expect(ta(await again.tradeActivities.get(SC)).finance.claimTotalGross).toBe(444_200);
      expect((await again.promotions.lines(SC)).filter((l) => l.storeId === "st-pg-al-qusais").map((l) => l.tradeLine?.claim.claimAmountGross ?? 0)).toEqual([0]);
    });

    it("a claim change re-approved back at finance review survives a dispute that then concedes stores: only the untouched conceded store goes to 0 (close-fixA a)", async () => {
      const svc = f.make();
      await act2(svc);
      await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["claim_change"], comments: "Orange and Silicon Oasis are over-claimed" });
      const linked = await svc.promotions.lines(SC);
      const orange = must(linked.find((l) => l.id === `${SC}-L1`));
      const silicon = must(linked.find((l) => l.storeId === "st-pg-silicon-oasis"));
      const orangeGross = must(orange.tradeLine?.claim.claimAmountGross);
      await svc.tradeActivities.financeReturn(SC, { byPersonId: "ps-rania", lines: [{ lineId: orange.id, claimAmountGross: orangeGross - 5_000 }, { lineId: silicon.id, claimAmountGross: 6_000 }], note: "Claim corrected" });
      expect(ta(await svc.tradeActivities.get(SC)).finance.openArms?.some((a) => /^ACT\.R\d$/.test(a))).toBe(true);
      await reapproveAll(svc);
      expect(ta(await svc.tradeActivities.get(SC)).stageCode).toBe("ACT.FIN");
      const changed = await svc.promotions.lines(SC);
      await concedeTwoStores(svc);
      const after = await svc.promotions.lines(SC);
      const claimOf = (lines: typeof after, pick: (l: (typeof after)[number]) => boolean) => lines.find(pick)?.tradeLine?.claim;
      // The finance change is kept, amount and every other field: the dispute does not undo the re-approved claim.
      expect(claimOf(after, (l) => l.id === orange.id)).toEqual(claimOf(changed, (l) => l.id === orange.id));
      expect(claimOf(after, (l) => l.id === silicon.id)).toEqual(claimOf(changed, (l) => l.id === silicon.id));
      expect(claimOf(after, (l) => l.id === orange.id)?.claimAmountGross).toBe(orangeGross - 5_000);
      expect(claimOf(after, (l) => l.id === silicon.id)?.claimAmountGross).toBe(6_000);
      // Al Qusais, conceded and untouched since the link, follows the concession; its proof fields stay as they were.
      const qusaisBefore = claimOf(changed, (l) => l.storeId === "st-pg-al-qusais");
      expect(claimOf(after, (l) => l.storeId === "st-pg-al-qusais")).toMatchObject({ claimAmountGross: 0, proofRef: qusaisBefore?.proofRef, proofStatus: qusaisBefore?.proofStatus, customerInvoiceNo: qusaisBefore?.customerInvoiceNo });
      // Every other line is as finance left it, and the header is the sum of the lines.
      for (const l of after.filter((x) => x.storeId !== "st-pg-al-qusais")) expect(l.tradeLine?.claim, l.id).toEqual(claimOf(changed, (x) => x.id === l.id));
      const sum = Math.round(after.reduce((x, l) => x + (l.tradeLine?.claim.claimAmountGross ?? 0), 0) * 100) / 100;
      expect(ta(await svc.tradeActivities.get(SC)).finance.claimTotalGross).toBe(sum);
      const again = await f.reopen(svc, DEMO_DESIGN_NOW);
      expect((await again.promotions.lines(SC)).find((l) => l.id === silicon.id)?.tradeLine?.claim.claimAmountGross).toBe(6_000);
    });

    it("proof re-attached in the proof rework survives a dispute that then concedes stores: Proof_Ref and its status kept, only the amount follows (close-fixA b)", async () => {
      const svc = f.make();
      // Act 2 with the two stores disputed as an over-claim (not missing evidence, so the proof arm can return first).
      await svc.claims.decideLine({ lineId: `${DN}-L4`, action: "accept", amount: 144_000, by: mariam });
      await svc.claims.decideLine({ lineId: `${DN}-L4`, action: "dispute", amount: 24_000, by: mariam, dispute: { reason: "over_claim", storeIds: ["st-pg-silicon-oasis", "st-pg-al-qusais"], slaDays: 10 } });
      await svc.claims.decideLine({ lineId: `${DN}-L5`, action: "dispute", amount: 22_800, by: mariam, dispute: { reason: "duplicate", slaDays: 10 } });
      await svc.claims.linkDeduction(DN, { by: mariam, activityId: SC });
      await svc.claims.closeDeduction(DN, { byPersonId: "ps-mariam", outcome: "dispute", note: "Duplicate of DN-PG-2244-L1 already disputed" });
      await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["insufficient_proof"], comments: "Re-attach the store photos" });
      expect(ta(await svc.tradeActivities.get(SC)).stageCode).toBe("ACT.FIN_PROOF");
      const linked = await svc.promotions.lines(SC);
      const silicon = must(linked.find((l) => l.storeId === "st-pg-silicon-oasis"));
      const motor = must(linked.find((l) => l.storeId === "st-pg-motor-city"));
      const gross = (l: typeof silicon) => must(l.tradeLine?.claim.claimAmountGross);
      const back = await svc.tradeActivities.reworkProof(SC, {
        byPersonId: "ps-rania", note: "Store photos re-attached",
        lines: [{ lineId: silicon.id, claimAmountGross: gross(silicon), proofRef: "PG-SILICON-OASIS-PHOTO.jpg" }, { lineId: motor.id, claimAmountGross: gross(motor), proofRef: "PG-MOTOR-CITY-PHOTO.jpg" }]
      });
      expect(ta(back).stageCode).toBe("ACT.FIN");
      const reattached = await svc.promotions.lines(SC);
      const over = (await svc.disputes.list()).find((d) => d.claimId === DN && d.reason === "over_claim" && d.status === "raised");
      await svc.disputes.resolve(over?.id ?? "", { byPersonId: "ps-mariam", recovered: 24_000, accepted: 0, writtenOff: 0, note: "Both stores conceded" });
      const after = await svc.promotions.lines(SC);
      const claimOf = (lines: typeof after, id: string) => lines.find((l) => l.id === id)?.tradeLine?.claim;
      expect(claimOf(after, silicon.id)).toMatchObject({ claimAmountGross: 0, proofRef: "PG-SILICON-OASIS-PHOTO.jpg", proofStatus: claimOf(reattached, silicon.id)?.proofStatus });
      expect(claimOf(after, motor.id)).toEqual(claimOf(reattached, motor.id));
      expect(claimOf(after, motor.id)?.proofRef).toBe("PG-MOTOR-CITY-PHOTO.jpg");
      expect(after.find((l) => l.storeId === "st-pg-al-qusais")?.tradeLine?.claim.claimAmountGross).toBe(0);
      const sum = Math.round(after.reduce((x, l) => x + (l.tradeLine?.claim.claimAmountGross ?? 0), 0) * 100) / 100;
      expect(sum).toBe(444_200);
      expect(ta(await svc.tradeActivities.get(SC)).finance.claimTotalGross).toBe(444_200);
      const again = await f.reopen(svc, DEMO_DESIGN_NOW);
      expect((await again.promotions.lines(SC)).find((l) => l.id === silicon.id)?.tradeLine?.claim).toMatchObject({ claimAmountGross: 0, proofRef: "PG-SILICON-OASIS-PHOTO.jpg" });
    });

    it("a resolution that concedes no store spreads nothing again: every line claim and the header stay as they were (close-fixA c)", async () => {
      const svc = f.make();
      await act2(svc);
      const linked = await svc.promotions.lines(SC);
      const header = ta(await svc.tradeActivities.get(SC)).finance;
      const disputes = (await svc.disputes.list()).filter((d) => d.claimId === DN && d.status === "raised");
      // No photo in the thread: the 24,000 recovered names no store, so none is conceded; the duplicate names none either.
      await svc.disputes.resolve(disputes.find((d) => d.reason === "missing_evidence")?.id ?? "", { byPersonId: "ps-mariam", recovered: 24_000, accepted: 12_000, writtenOff: 0 });
      await svc.disputes.resolve(disputes.find((d) => d.reason === "duplicate")?.id ?? "", { byPersonId: "ps-mariam", recovered: 22_800, accepted: 0, writtenOff: 0 });
      expect((await svc.promotions.lines(SC)).map((l) => [l.id, l.tradeLine?.claim])).toEqual(linked.map((l) => [l.id, l.tradeLine?.claim]));
      const now = ta(await svc.tradeActivities.get(SC)).finance;
      expect([now.claimTotalGross, now.claimBase, now.claimTax]).toEqual([header.claimTotalGross, header.claimBase, header.claimTax]);
      expect(svc.debugWorld().activity.filter((e) => e.action.startsWith("dispute.") && /spread again/.test(e.summary))).toEqual([]);
    });

    it("Act 2's disputes on the deduction lines take their PG Dispute Route, owner and SLA shown, the analyst's SLA kept (D59)", async () => {
      const svc = f.make();
      await act2(svc);
      const raised = (await svc.disputes.list()).filter((d) => d.claimId === DN && d.status === "raised");
      expect(raised.map((d) => [d.reason, d.route?.routeTo ?? null, d.route?.slaDays ?? null])).toEqual([["missing_evidence", expect.any(String), expect.any(Number)], ["duplicate", expect.any(String), expect.any(Number)]]);
      const again = await f.reopen(svc, DEMO_DESIGN_NOW);
      expect((await again.disputes.list()).filter((d) => d.claimId === DN && d.status === "raised").every((d) => d.route !== undefined)).toBe(true);
    });

    it("the proof arm returns only when the Exception Queue Worker's re-check passes, in the services too (spec-08)", async () => {
      const svc = f.make();
      await act2(svc);
      await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["insufficient_proof", "send_to_posting"], comments: "Motor City has no photo yet; the rest is cleared." });
      await refused(svc.tradeActivities.reworkProof(SC, { byPersonId: "ps-rania", note: "Returned too early" }), /re-check holds the Proof rework on Summer Chill: .*DSP-2026-\d+: the missing-evidence dispute/);
      expect(ta(await svc.tradeActivities.get(SC)).stageCode).toBe("ACT.FIN_PROOF");
    });

    it("the Settler's finance review limit in the services reads the open dispute and the anomalies on 0145, whatever its confidence policy (logic-02)", async () => {
      const svc = f.makeWith((w) => {
        for (const p of w.agentPolicies) if (p.agent === "straight_through_settler") p.values = { ...p.values, minConfidence: 0.8 };
      });
      await refused(svc.tradeActivities.financeDecide("PRM-2026-0145", { by: settler, decision: ["send_to_posting"] }), /Settler cannot complete finance review of .*open dispute.*anomaly/);
      expect(ta(await svc.tradeActivities.get("PRM-2026-0145")).stageCode).toBe("ACT.FIN");
    });

    it("a send-back from posting approval keeps the decision of record until finance decides again, on both stores and after a fresh read (logic-08)", async () => {
      const svc = f.make();
      await toPostingApproval(svc);
      await svc.tradeActivities.sendBack(SC, { byPersonId: "ps-arjun", note: "Check the fund draw", to: "ACT.FIN" });
      expect(ta(await svc.tradeActivities.get(SC)).finance.financeDecision).toEqual(["insufficient_proof", "send_to_posting"]);
      const again = await f.reopen(svc, DEMO_DESIGN_NOW);
      const a = ta(await again.tradeActivities.get(SC));
      expect([a.stageCode, a.finance.financeDecision]).toEqual(["ACT.FIN", ["insufficient_proof", "send_to_posting"]]);
    });

    it("no Phase 3 service writes the Phase 4 claim-loop fields (Claim_Route, Claimers, Force_Submitted)", async () => {
      const svc = f.make();
      await toPostingApproval(svc);
      // S4's two deductions are seeded in the Phase 4 claim loop (D124); every Phase 3 deduction stays out of it.
      for (const c of svc.debugWorld().claims) if (c.deduction !== undefined && !(S4_DEDUCTION_IDS as readonly string[]).includes(c.id)) expect([c.deduction.claimRoute, c.deduction.claimerIds, c.deduction.forceSubmitted], c.id).toEqual([null, [], false]);
    });
  });
}
