import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { statementsView } from "./statements.logic";

describe("statementsView", () => {
  const w = buildSeedWorld();
  const v = statementsView(w, { principalId: "pr-halden" });

  it("lists only Halden's own claim packs, never a draft", () => {
    expect(v.rows.every((r) => r.row.pack.principalId === "pr-halden")).toBe(true);
    expect(v.rows.some((r) => r.row.pack.status === "draft")).toBe(false);
    expect(v.rows.length).toBeGreaterThan(0);
  });

  it("sums claimed to the amount of every row, and confirmed/disputed to their own statuses", () => {
    expect(v.claimed).toBeCloseTo(v.rows.reduce((a, r) => a + r.row.amount, 0), 6);
    expect(v.confirmed).toBeCloseTo(
      v.rows.filter((r) => r.row.pack.status === "confirmed").reduce((a, r) => a + r.row.amount, 0),
      6
    );
    expect(v.disputed).toBeCloseTo(
      v.rows.filter((r) => r.row.pack.status === "disputed").reduce((a, r) => a + r.row.amount, 0),
      6
    );
  });

  it("gives a paid pack its payment reference and date, and zero outstanding", () => {
    const paidRow = v.rows.find((r) => r.row.pack.status === "paid");
    expect(paidRow).toBeDefined();
    expect(paidRow?.paid).toBeGreaterThan(0);
    expect(paidRow?.outstanding).toBe(0);
    expect(paidRow?.reference).not.toBeNull();
    expect(paidRow?.paidAt).not.toBeNull();
  });

  it("leaves an unpaid confirmed pack fully outstanding", () => {
    const confirmedRow = v.rows.find((r) => r.row.pack.status === "confirmed");
    if (confirmedRow !== undefined) {
      expect(confirmedRow.paid).toBe(0);
      expect(confirmedRow.outstanding).toBeCloseTo(confirmedRow.row.amount, 6);
    }
  });

  it("sums total paid and outstanding to the rows' own figures", () => {
    expect(v.paid).toBeCloseTo(v.rows.reduce((a, r) => a + r.paid, 0), 6);
    expect(v.outstanding).toBeCloseTo(v.rows.reduce((a, r) => a + r.outstanding, 0), 6);
  });

  it("never sees another principal's claim packs", () => {
    expect(v.rows.some((r) => r.row.pack.principalId === "pr-orchardline")).toBe(false);
  });
});
