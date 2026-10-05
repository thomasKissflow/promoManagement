import { describe, expect, it } from "vitest";
import type { Actor } from "@/domain/types";
import { ServiceError, type Services } from "@/services/contracts";
import { demoFactory, kissflowFactory } from "@/services/factories";
import { simulatedErpStock, tradeTerms } from "@/seed/execution";
import { stores } from "@/seed/partners";
import { erpDocumentNo, postingOf, SIMULATED_ERP, simulatedErp, simulatedOrderRef } from "./simulated";
import { ERP_STOCK_BY_TIER, stockFor } from "./stock";

const mariam: Actor = { kind: "human", personId: "ps-mariam" };

/** A legacy settlement (no posting set) the presenter's Post to ERP can still take: a fresh document, accepted and approved. */
async function legacySettlement(svc: Services): Promise<string> {
  await svc.claims.ingestDocument({ documentNumber: "DF-CLM-0630", partnerId: "rp-dunefresh", principalId: "pr-halden", promotionId: "PRM-2026-0147", format: "excel_claim", language: "en", channel: "partner_upload", sourceDocumentName: "DF-CLM-0630.xlsx", documentTotal: 4_000, intakeConfidence: 0.97, intakeSource: "ai", lines: [{ promotionLineIds: [], mechanicId: "mech-sampling", skuId: null, storeIds: [], description: "Sampling", retailerRef: "DF-0630-1", periodStart: "2026-08-17T00:00:00+04:00", periodEnd: "2026-09-13T00:00:00+04:00", claimedQty: 3, claimedAmount: 4_000 }] }, { kind: "agent", agent: "claim_intake" });
  await svc.claims.decideLine({ lineId: "DF-CLM-0630-L1", action: "accept", amount: 4_000, by: mariam });
  return (await svc.settlements.approve({ claimId: "DF-CLM-0630", allocations: [{ lineId: "DF-CLM-0630-L1", amount: 4_000 }], by: mariam })).settlement.id;
}

describe("simulated ERP numbering", () => {
  it("numbers a posted credit memo from its settlement, the same on every read", () => {
    expect(erpDocumentNo("STL-2026-0318")).toBe("SIM-CM-2026-0318");
    expect(erpDocumentNo("STL-2027-0001")).toBe("SIM-CM-2027-0001");
    expect(erpDocumentNo("odd")).toBe("SIM-CM-odd");
  });
  it("records the seed's accepted terms under the same order references", () => {
    expect(simulatedOrderRef("PRM-2027-0007")).toBe("SO-2027-0007");
    const accepted = tradeTerms.filter((t) => t.status === "accepted");
    expect(accepted.length).toBeGreaterThan(0);
    expect(accepted.every((t) => t.erpOrderRef === simulatedOrderRef(t.promotionId))).toBe(true);
  });
});

describe("simulated ERP stock", () => {
  it("holds Act 8's two short stores and falls back by tier", () => {
    const alAin = stores.find((s) => s.id === "st-pg-al-ain");
    const rak = stores.find((s) => s.id === "st-pg-rak");
    expect([alAin && stockFor(alAin, "br-halden-chill"), rak && stockFor(rak, "br-halden-chill")]).toEqual([444, 468]);
    expect(stockFor({ id: "st-df-karama", tier: "B" }, "br-halden-chill")).toBe(ERP_STOCK_BY_TIER.B);
  });
  it("is the table the seed and the demo services read", () => {
    for (const s of stores) expect(simulatedErpStock(s.id, "br-halden-chill")).toBe(stockFor(s, "br-halden-chill"));
  });
});

for (const f of [demoFactory(), kissflowFactory()]) {
  describe(`simulated ERP adapter over the ${f.name} services`, () => {
    it("labels itself simulated", () => {
      expect(simulatedErp(f.make()).system).toEqual(SIMULATED_ERP);
      expect(SIMULATED_ERP).toEqual({ kind: "simulated", label: "Simulated ERP" });
    });
    it("never queues the overnight sets the rebase reversed before posting (D54, D67): AED 486,000 over 9 lines, credit notes void", async () => {
      const postings = await simulatedErp(f.make()).postings();
      expect(postings.filter((p) => p.state === "queued" || p.state === "parked")).toEqual([]);
      const reversed = postings.filter((p) => p.state === "reversed");
      expect(reversed.map((p) => p.settlement.id).sort()).toEqual(["STL-2026-0318", "STL-2026-0319", "STL-2026-0320", "STL-2026-0321", "STL-2026-0322", "STL-2026-0323"]);
      expect(reversed.reduce((a, p) => a + p.settlement.amount, 0)).toBe(486_000);
      expect(reversed.reduce((a, p) => a + p.settlement.allocations.length, 0)).toBe(9);
      expect(reversed.every((p) => p.documentNo === null && p.creditNote !== null)).toBe(true);
    });
    it("refuses to post or reverse a posting set on the legacy path: reversed before posting is never posted (D67)", async () => {
      const svc = f.make();
      const erp = simulatedErp(svc);
      const before = (await svc.activity.list()).length;
      await expect(erp.postSettlement("STL-2026-0319", mariam)).rejects.toMatchObject({ code: "invalid_state", message: expect.stringContaining("reversed before posting") });
      await expect(svc.settlements.reverse("STL-2026-0320", mariam)).rejects.toMatchObject({ code: "invalid_state" });
      expect((await svc.activity.list()).length).toBe(before);
      expect((await erp.postings()).find((p) => p.settlement.id === "STL-2026-0319")?.state).toBe("reversed");
    });
    it("posts a queued legacy settlement through the services: posted, numbered, one activity entry", async () => {
      const svc = f.make();
      const erp = simulatedErp(svc);
      const settlementId = await legacySettlement(svc);
      expect((await erp.postings()).find((p) => p.settlement.id === settlementId)?.state).toBe("queued");
      const before = (await svc.activity.list()).length;
      const r = await erp.postSettlement(settlementId, mariam);
      expect(r).toMatchObject({ settlementId, documentNo: erpDocumentNo(settlementId), settlement: { status: "posted", erpPosting: "posted" } });
      const after = await svc.activity.list();
      expect(after.length).toBe(before + 1);
      expect(after[0]).toMatchObject({ action: "settlement.posted", recordRef: { kind: "settlement", id: settlementId } });
      expect((await erp.postings()).find((p) => p.settlement.id === settlementId)).toMatchObject({ state: "posted", documentNo: erpDocumentNo(settlementId) });
      expect((await erp.postings()).filter((p) => p.state === "queued")).toHaveLength(0);
    });
    it("refuses a settlement the ERP already holds", async () => {
      const p = simulatedErp(f.make()).postSettlement("STL-2026-0301", mariam);
      await expect(p).rejects.toBeInstanceOf(ServiceError);
    });
    it("reads sell-in invoices and the order recorded on accepted terms", async () => {
      const svc = f.make();
      const erp = simulatedErp(svc);
      expect((await erp.invoices({ partnerId: "rp-palmgate" })).every((i) => i.partnerId === "rp-palmgate")).toBe(true);
      const terms = (await svc.execution.terms({ status: ["accepted"] }))[0];
      expect(terms).toBeDefined();
      if (terms === undefined) return;
      expect(await erp.orderFor(terms.id)).toEqual({ orderRef: simulatedOrderRef(terms.promotionId), termsId: terms.id, promotionId: terms.promotionId, partnerId: terms.partnerId, recordedAt: terms.acceptedAt });
      expect(await erp.orderFor("TT-NONE")).toBeNull();
    });
  });
}

describe("posting state", () => {
  it("reads a reversed settlement as never sent", () => {
    const s = { id: "STL-2026-0400", claimId: "c", allocations: [], amount: 0, approvedBy: mariam, approvedAt: "2026-09-24T02:00:00+04:00", status: "reversed" as const, erpPosting: "queued" as const, creditNoteId: "CN-X" };
    expect(postingOf(s, [])).toMatchObject({ state: "reversed", documentNo: null, creditNote: null });
  });
});
