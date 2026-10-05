import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { retailClaimRows } from "./claims.logic";

describe("retailClaimRows", () => {
  const w = buildSeedWorld();
  const rows = retailClaimRows(w, "rp-palmgate");

  it("lists only Palmgate's own claims, newest first, never void", () => {
    expect(rows.every((r) => r.claim.partnerId === "rp-palmgate")).toBe(true);
    expect(rows.some((r) => r.claim.status === "void")).toBe(false);
    const received = rows.map((r) => r.claim.receivedAt);
    expect(received).toEqual([...received].sort().reverse());
    expect(rows.length).toBeGreaterThan(0);
  });

  it("names the promotion for a claim that is linked to one", () => {
    const linked = rows.find((r) => r.claim.promotionId !== null);
    expect(linked?.promotionName).not.toBeNull();
    expect(linked?.promotionName).not.toBe(linked?.claim.promotionId);
  });

  it("sums validated, disputed and undecided from the claim's own lines", () => {
    for (const r of rows) {
      const lines = w.claimLines.filter((l) => l.claimId === r.claim.id);
      expect(r.validated).toBeCloseTo(lines.reduce((a, l) => a + l.acceptedAmount, 0), 6);
      expect(r.disputed).toBeCloseTo(lines.reduce((a, l) => a + l.disputedAmount, 0), 6);
      expect(r.claimed).toBe(r.claim.documentTotal);
    }
  });

  it("links the customer credit note only once a round carrying the lines has posted (rebase T3.4b, posting sets)", () => {
    const aug = rows.find((r) => r.claim.id === "DN-PG-2244");
    const stl = w.settlements.find((s) => s.id === "STL-2026-0306");
    expect(aug).toMatchObject({ statusLabel: "Closed", closed: true, posted: 22_800, creditNoteOpens: true, promotionName: "Summer Chill" });
    expect(aug?.creditNoteId).toBe(stl?.postingSet?.lines.find((x) => x.document === "customer_credit_note")?.erpDocNo ?? stl?.creditNoteId);
    expect(w.creditNotes.find((c) => c.id === aug?.creditNoteId)).toMatchObject({ partnerId: "rp-palmgate", status: "issued" });
    // DN-PG-2291's only round (STL-2026-0318) was reversed before posting: nothing is credited yet.
    expect(rows.find((r) => r.claim.id === "DN-PG-2291")).toMatchObject({ statusLabel: "Being checked", closed: false, posted: 0, creditNoteId: null, channelLabel: "Statement deduction", portal: false });
  });

  it("never sees another retailer's claims", () => {
    const dunefresh = retailClaimRows(w, "rp-dunefresh");
    expect(dunefresh.every((r) => r.claim.partnerId === "rp-dunefresh")).toBe(true);
    expect(rows.some((r) => dunefresh.some((d) => d.claim.id === r.claim.id))).toBe(false);
  });
});
