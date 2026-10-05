// Phase 3 on the Kissflow side (rebase T3.3-02 … T3.3-06): what lands in the simulated Kissflow, step by step. Line
// claims on PG Activity Line rows and the header totals at Execution; Proof_Overdue and the move into the overdue step;
// the finance rework's parallel arms (one open step per arm, the re-approval arm moving Finance return → Re-approval n),
// the join back to finance review; Posting_Set written at finance review before posting approval (read-only), the
// posting set and its PG Posting Line rows parked, posted and reversed; the dispute steps' loop back to acceptance; and
// a fresh read giving back the same activity. Writes outside a step's rights are refused (P10).
import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import type { TradeActivity } from "@/domain/types";
import { createFakeKissflow, type FakeKissflow } from "./fakeTransport";
import { hydrate, noSeriesCache } from "./hydrate";
import { createKissflowServices, type KissflowServices } from "./index";

const SC = "PRM-2026-0142";
const mariam = { kind: "human" as const, personId: "ps-mariam" };
const arjun = { kind: "human" as const, personId: "ps-arjun" };

function setup(now = DEMO_DESIGN_NOW): { svc: KissflowServices; fake: FakeKissflow } {
  const fake = createFakeKissflow({ d22Applied: true });
  fake.seedWorld(buildSeedWorld());
  const svc = createKissflowServices({
    transport: fake,
    hydrated: { world: buildSeedWorld(), ids: fake.idMap(), flows: [], warnings: [], integrity: [], offsetMs: 0, ms: 0, loadedAt: now },
    clock: { now: () => Date.parse(now), worldOffsetMs: 0 }
  });
  return { svc, fake };
}
const steps = (fake: FakeKissflow, id: string) => {
  const it = fake.item("promotion", id) as Record<string, unknown> & { _current_context?: Array<{ _context_current_step?: string }> };
  return (it._current_context ?? []).map((c) => c._context_current_step);
};
const lineRow = (fake: FakeKissflow, id: string) => fake.rows("promotionLine").find((r) => String(r.Line_Title).startsWith(`${id} `));

describe("Phase 3 writes on the simulated Kissflow", () => {
  it("writes line claims on the PG Activity Line rows and the header totals at Execution; the Deadline Shepherd's overdue move writes Proof_Due_Date and Proof_Overdue", async () => {
    const { svc, fake } = setup("2026-10-06T09:00:00+04:00");
    const id = "PRM-2026-0149";
    await svc.tradeActivities.submitProof(id, { byPersonId: "ps-rania", lines: [{ lineId: `${id}-L3`, claimAmountGross: 10_500, customerInvoiceNo: "PG-INV-9001", proofRef: "PG-BARSHA.jpg" }] });
    expect(lineRow(fake, `${id}-L3`)).toMatchObject({ Claim_Amount_Gross: 10_500, Claim_Base: 10_000, Claim_Tax: 500, Customer_Invoice_No: "PG-INV-9001", Proof_Ref: "PG-BARSHA.jpg", Proof_Status: "Attached" });
    expect(fake.item("promotion", id)).toMatchObject({ _current_step: "Execution", Claim_Total_Gross: 10_500 });
    await svc.tradeActivities.markProofOverdue(id, { by: { kind: "agent", agent: "deadline_shepherd" } });
    expect(fake.item("promotion", id)).toMatchObject({ _current_step: "Execution – proof overdue", Proof_Overdue: "Yes", Proof_Due_Date: "2026-10-04" });
  });

  it("runs the finance rework's arms in parallel on Kissflow: one step per arm, the re-approval arm moving on, the join back to finance review", async () => {
    const { svc, fake } = setup();
    await svc.claims.linkDeduction("DN-PG-2291", { by: mariam, activityId: SC });
    expect(fake.item("promotion", SC)).toMatchObject({ _current_step: "Finance review", Claim_Source: "Deduction", Statement_Amount: 468_200, Cofunding_Initial: 60 });
    expect(fake.item("claim", "DN-PG-2291")).toMatchObject({ _current_step: "Matching", Link_Status: "Applied" });
    await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["master_data_correction", "cofunding_change"], comments: "Co-funding should be 50%" });
    expect(steps(fake, SC)).toEqual(["Master data rework", "Finance return"]);
    expect(fake.item("promotion", SC)).toMatchObject({ Finance_Decision: ["Master data correction", "Co-funding change"], Finance_Comments: "Co-funding should be 50%" });
    await svc.tradeActivities.financeReturn(SC, { byPersonId: "ps-rania", cofundingPct: 50 });
    expect(steps(fake, SC)).toEqual(["Master data rework", "Re-approval 2"]);
    expect(fake.item("promotion", SC)).toMatchObject({ Principal_Cofunding_Pct: 50, Reapproval_R3_Required: "Yes", Reapproval_R4_Required: "Yes" });
    await svc.tradeActivities.reapprove(SC, { byPersonId: "ps-khalid" });
    expect(steps(fake, SC)).toEqual(["Master data rework", "Re-approval 4"]);
    await svc.tradeActivities.reapprove(SC, { byPersonId: "ps-tariq" });
    expect(steps(fake, SC)).toEqual(["Master data rework"]);
    await svc.tradeActivities.reworkMasterData(SC, { byPersonId: "ps-rania" });
    expect(steps(fake, SC)).toEqual(["Finance review"]);
    const reread = await hydrate(fake, { offsetMs: 0, cache: noSeriesCache });
    expect((reread.world.promotions.find((p) => p.id === SC) as TradeActivity).tradeActivity).toMatchObject({ stageCode: "ACT.FIN", cofundingPct: 50, cofundingInitial: 60, finance: { reapprovalR3Required: true } });
  });

  it("parks at finance review → posting approval (Posting_Set written before the read-only step), posts on approval, and a send-back reverses the parked set", async () => {
    const { svc, fake } = setup();
    await svc.claims.linkDeduction("DN-PG-2291", { by: mariam, activityId: SC });
    const parked = await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["send_to_posting"] });
    const setId = parked.tradeActivity.finance.postingSetId as string;
    const set = fake.rows("settlement").find((r) => String(r.Settlement_Title).startsWith(`${setId} `));
    expect(set).toMatchObject({ Park_Status: "Parked", Round: 2, Attempt: 2, Settlement_Route: "Posting approval", Idempotency_Key: `${SC}:R2:A2:park`, Total_Gross: 277_400 });
    expect(fake.rows("postingLine").filter((r) => (r.Posting_Set as { _id?: string } | undefined)?._id === set?._id).map((r) => r.Document)).toEqual(expect.arrayContaining(["Customer credit note"]));
    expect(fake.item("promotion", SC)).toMatchObject({ _current_step: "Posting approval", Posting_Set: { _id: set?._id }, Recovery_Method: expect.any(String), Fund_Check: expect.any(String) });
    await svc.tradeActivities.sendBack(SC, { byPersonId: "ps-arjun", note: "Wrong margin rule", to: "ACT.FIN" });
    expect(fake.item("promotion", SC)?._current_step).toBe("Finance review");
    expect(fake.rows("settlement").find((r) => r._id === set?._id)).toMatchObject({ Park_Status: "Reversed", Reversed: true, Reversal_Reason: "Wrong margin rule" });
    const again = await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["send_to_posting"] });
    await svc.tradeActivities.approvePosting(SC, { by: arjun });
    const posted = fake.rows("settlement").find((r) => String(r.Settlement_Title).startsWith(`${again.tradeActivity.finance.postingSetId as string} `));
    expect(posted).toMatchObject({ Park_Status: "Posted", Attempt: 3, Posted_By_Person: "ps-arjun", ERP_Posting_Status: "Posted" });
    expect(fake.item("promotion", SC)).toMatchObject({ _current_step: "ERP posting", ERP_Status: expect.stringMatching(/Simulated ERP/) });
    await svc.tradeActivities.completeErp(SC, { by: arjun });
    expect(fake.item("promotion", SC)).toMatchObject({ _current_step: "Principal acceptance", Principal_Acceptance_Required: "Yes", Dispute_Extra_Approver: expect.any(Array) });
  });

  it("routes a principal dispute to its step and back to acceptance through the GotoTask after the skipped extra approval", async () => {
    const { svc, fake } = setup();
    await svc.claims.linkDeduction("DN-PG-2291", { by: mariam, activityId: SC });
    await svc.tradeActivities.financeDecide(SC, { by: mariam, decision: ["send_to_posting"] });
    await svc.tradeActivities.approvePosting(SC, { by: arjun });
    await svc.tradeActivities.completeErp(SC, { by: arjun });
    await svc.tradeActivities.principalDispute(SC, { byPersonId: "ps-daniel", reason: "price_mismatch", note: "The rate differs from the agreement" });
    expect(fake.item("promotion", SC)).toMatchObject({ _current_step: "Dispute review – initiator", Principal_Acceptance: "Dispute", Dispute_Reason: "Pricing Issue", Dispute_Route_To: "Initiator" });
    await svc.tradeActivities.disputeRespond(SC, { byPersonId: "ps-rania", response: "The agreement rate applies" });
    expect(fake.item("promotion", SC)?._current_step).toBe("Principal acceptance");
    await svc.tradeActivities.principalAccept(SC, { byPersonId: "ps-daniel" });
    await svc.tradeActivities.closeReview(SC, { byPersonId: "ps-rania" });
    expect(fake.item("promotion", SC)).toMatchObject({ _status: "Completed" });
  });
});
