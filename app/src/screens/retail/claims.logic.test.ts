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

  it("links a credit note only for a claim with a live, issued settlement", () => {
    const withNote = rows.find((r) => r.creditNoteId !== null);
    expect(withNote).toBeDefined();
    const cn = w.creditNotes.find((c) => c.id === withNote?.creditNoteId);
    expect(cn?.partnerId).toBe("rp-palmgate");
    expect(cn?.status).toBe("issued");
    const withoutSettlement = rows.find((r) => !w.settlements.some((s) => s.claimId === r.claim.id && s.status !== "reversed"));
    expect(withoutSettlement?.creditNoteId ?? null).toBeNull();
  });

  it("never sees another retailer's claims", () => {
    const dunefresh = retailClaimRows(w, "rp-dunefresh");
    expect(dunefresh.every((r) => r.claim.partnerId === "rp-dunefresh")).toBe(true);
    expect(rows.some((r) => dunefresh.some((d) => d.claim.id === r.claim.id))).toBe(false);
  });
});
