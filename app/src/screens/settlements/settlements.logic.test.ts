import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { creditNoteDoc, creditNoteVoid, postingSummary, SELLER_NAME, settlementRows, TRN_PLACEHOLDER } from "./settlements.logic";

const w = buildSeedWorld();

describe("settlement rows and the ERP posting queue", () => {
  it("lists every settlement newest first; the six overnight sets read reversed before posting (D54, D67): AED 486,000 over 9 lines, nothing queued", () => {
    const rows = settlementRows(w);
    expect(rows).toHaveLength(w.settlements.length);
    expect(rows[0].posting.settlement.id).toBe("STL-2026-0323");
    expect(postingSummary(rows)).toEqual({ queued: 0, queuedAmount: 0, queuedLines: 0, posted: 8, postedAmount: w.settlements.filter((s) => s.erpPosting === "posted").reduce((a, s) => a + s.amount, 0), reversed: 6 });
    const reversed = rows.filter((r) => r.posting.state === "reversed");
    expect([reversed.reduce((a, r) => a + r.posting.settlement.amount, 0), reversed.reduce((a, r) => a + r.posting.settlement.allocations.length, 0)]).toEqual([486_000, 9]);
    expect(reversed.every((r) => creditNoteVoid(r.posting))).toBe(true);
    expect(rows.find((r) => r.posting.settlement.id === "STL-2026-0318")).toMatchObject({ partnerName: "Palmgate Hypermarkets", claimId: "DN-PG-2291", approvedByName: "Straight-Through Settler", byAgent: true, posting: { state: "reversed", documentNo: null } });
    expect(rows.find((r) => r.posting.settlement.id === "STL-2026-0305")).toMatchObject({ approvedByName: "Mariam Saleh", byAgent: false, posting: { state: "posted", documentNo: "SIM-CM-2026-0305" } });
  });
  it("scopes a retail partner to its own credit notes", () => {
    const rows = settlementRows(w, { partnerId: "rp-palmgate" });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.partnerName === "Palmgate Hypermarkets")).toBe(true);
  });
});

describe("the credit note document", () => {
  it("builds CN-2026-0418 for the overnight Palmgate settlement: seller, buyer, lines and totals; void, its set reversed before posting", () => {
    const d = creditNoteDoc(w, "CN-2026-0418");
    expect(d).not.toBeNull();
    if (d === null) return;
    expect(d.seller).toEqual({ name: SELLER_NAME, trn: TRN_PLACEHOLDER });
    expect(SELLER_NAME).toBe("Crescent Bay Distribution");
    expect(d.buyer).toMatchObject({ name: "Palmgate Hypermarkets", group: "Palmgate Retail Group" });
    expect(d.claim?.id).toBe("DN-PG-2291");
    expect(d.lines.map((l) => [l.no, l.lineId, l.amount])).toEqual([[1, "DN-PG-2291-L1", 99_400], [2, "DN-PG-2291-L2", 78_000], [3, "DN-PG-2291-L3", 100_000]]);
    expect([d.subtotal, d.vat, d.total, d.totalsAgree]).toEqual([277_400, null, 277_400, true]);
    expect(d.posting).toMatchObject({ state: "reversed", documentNo: null });
    expect(d.status).toBe("void");
    expect(d.lines[0].description.length).toBeGreaterThan(0);
    expect(d.lines[0].detail).toContain("retailer ref");
  });
  it("is null outside the viewer's scope or for an unknown id", () => {
    expect(creditNoteDoc(w, "CN-2026-0418", { partnerId: "rp-dunefresh" })).toBeNull();
    expect(creditNoteDoc(w, "CN-2026-0418", { partnerId: "rp-palmgate" })?.id).toBe("CN-2026-0418");
    expect(creditNoteDoc(w, "CN-NOPE")).toBeNull();
  });
});
