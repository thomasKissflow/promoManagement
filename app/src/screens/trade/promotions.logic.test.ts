import { describe, expect, it } from "vitest";
import type { ActivityStageCode, Promotion } from "@/domain/types";
import { buildSeedWorld } from "@/seed/world";
import { BOARD_COLUMN_KEYS, boardColumnOf, promotionsBoard } from "./promotions.logic";

describe("boardColumnOf", () => {
  it("places an activity by its stage code (D62): with the initiator in Draft; funds; authority; scheduled; in market; the rest off the pipeline", () => {
    const w = buildSeedWorld();
    const at = (code: ActivityStageCode, sendBackCount = 0): Promotion => {
      const p = structuredClone(w.promotions.find((x) => x.id === "PRM-2026-0161")) as Promotion;
      if (p.tradeActivity === undefined) throw new Error("not an activity");
      p.tradeActivity.stageCode = code;
      p.tradeActivity.sendBackCount = sendBackCount;
      return p;
    };
    const cases: Array<[ActivityStageCode, number, string]> = [
      ["ACT.REQ", 0, "draft"], ["ACT.REQ", 1, "draft"], ["ACT.PRINCIPAL_RET", 0, "draft"], ["ACT.FUNDS", 0, "funds"], ["ACT.L2_OD", 0, "authority"], ["ACT.PRINCIPAL", 0, "authority"],
      ["ACT.APPROVED", 0, "scheduled"], ["ACT.READY", 0, "scheduled"], ["ACT.HOLD", 0, "scheduled"], ["ACT.EXEC", 0, "in_market"], ["ACT.EXEC_LATE", 0, "in_market"],
      ["ACT.FIN", 0, "closed"], ["ACT.REVIEW", 0, "closed"], ["ACT.DONE", 0, "closed"], ["ACT.CANCELLED", 0, "closed"]
    ];
    expect(cases.map(([code, n]) => boardColumnOf(at(code, n)))).toEqual(cases.map(([, , col]) => col));
    // The legacy pair is not read: a stale "claim" stage does not move an activity in execution off the pipeline.
    const stale = at("ACT.EXEC");
    stale.stage = "claim";
    expect(boardColumnOf(stale)).toBe("in_market");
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

  it("flags a sent-back plan and a cancelled one by stage code (D62), and leaves an approved activity with no flag", () => {
    const card = (id: string) => board.flatMap((c) => c.cards).find((c) => c.promotion.id === id);
    expect(card("PRM-2026-0156")?.flag).toEqual({ label: "Sent back", tone: "attention" });
    expect(card("PRM-2026-0168")?.flag).toEqual({ label: "Cancelled", tone: "neutral" });
    expect(card("PRM-2026-0161")?.flag).toBeNull();
  });

  it("sorts cards within a column by start date", () => {
    for (const col of board) {
      const starts = col.cards.map((c) => c.promotion.start);
      expect(starts).toEqual([...starts].sort());
    }
  });
});
