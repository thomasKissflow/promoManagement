import { describe, expect, it } from "vitest";
import { buildSeedWorld } from "@/seed/world";
import { BOARD_COLUMN_KEYS, boardColumnOf, promotionsBoard } from "./promotions.logic";

describe("boardColumnOf", () => {
  it("puts a draft or a sent-back plan in Draft, and a closed, rejected or withdrawn one in Closed / reviewed", () => {
    expect(boardColumnOf({ status: "draft", stage: "proposal" })).toBe("draft");
    expect(boardColumnOf({ status: "sent_back", stage: "build" })).toBe("draft");
    expect(boardColumnOf({ status: "pending_funds", stage: "approve" })).toBe("funds");
    expect(boardColumnOf({ status: "pending_authority", stage: "approve" })).toBe("authority");
    expect(boardColumnOf({ status: "approved", stage: "publish" })).toBe("scheduled");
    expect(boardColumnOf({ status: "approved", stage: "readiness" })).toBe("scheduled");
    expect(boardColumnOf({ status: "approved", stage: "execute" })).toBe("in_market");
    expect(boardColumnOf({ status: "approved", stage: "claim" })).toBe("closed");
    expect(boardColumnOf({ status: "approved", stage: "review" })).toBe("closed");
    expect(boardColumnOf({ status: "closed", stage: "closed" })).toBe("closed");
    expect(boardColumnOf({ status: "rejected", stage: "approve" })).toBe("closed");
    expect(boardColumnOf({ status: "withdrawn", stage: "build" })).toBe("closed");
  });
});

describe("promotionsBoard", () => {
  const w = buildSeedWorld();
  const board = promotionsBoard(w);

  it("has one column per board key, in order, covering every promotion exactly once", () => {
    expect(board.map((c) => c.key)).toEqual(BOARD_COLUMN_KEYS);
    const total = board.reduce((a, c) => a + c.cards.length, 0);
    expect(total).toBe(w.promotions.length);
    const ids = new Set(board.flatMap((c) => c.cards.map((x) => x.promotion.id)));
    expect(ids.size).toBe(w.promotions.length);
  });

  it("sums each column's total to the sum of its cards' planned spend", () => {
    for (const col of board) {
      expect(col.total).toBeCloseTo(col.cards.reduce((a, c) => a + c.promotion.plannedSpend, 0), 6);
    }
  });

  it("names the retailer on the card from retailPartners", () => {
    const card = board.flatMap((c) => c.cards).find((c) => c.promotion.id === "PRM-2026-0133");
    expect(card?.partnerName).toBe("Palmgate Hypermarkets");
  });

  it("flags a sent-back plan and a rejected plan, and leaves an approved plan with no flag", () => {
    const sentBack = board.flatMap((c) => c.cards).find((c) => c.promotion.status === "sent_back");
    expect(sentBack?.flag).toEqual({ label: "Sent back", tone: "attention" });
    const rejected = board.flatMap((c) => c.cards).find((c) => c.promotion.status === "rejected");
    expect(rejected?.flag).toEqual({ label: "Rejected", tone: "critical" });
    const approved = board.flatMap((c) => c.cards).find((c) => c.promotion.status === "approved" && !c.promotion.hold);
    expect(approved?.flag).toBeNull();
  });

  it("sorts cards within a column by start date", () => {
    for (const col of board) {
      const starts = col.cards.map((c) => c.promotion.start);
      expect(starts).toEqual([...starts].sort());
    }
  });
});
