import { describe, expect, it } from "vitest";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { disputeBoard, moveTargets } from "./disputes.logic";

describe("disputeBoard", () => {
  const w = buildSeedWorld();
  const board = disputeBoard(w, DEMO_DESIGN_NOW);
  it("puts every dispute in its column, with the value per column", () => {
    expect(board.map((c) => [c.label, c.cards.map((x) => x.dispute.id)])).toEqual([
      ["Raised", ["DSP-2026-030"]],
      ["With retailer", ["DSP-2026-027"]],
      ["Responded", ["DSP-2026-029"]],
      ["Resolved", ["DSP-2026-024"]],
      ["Written off", ["DSP-2026-028"]]
    ]);
    expect(board.reduce((a, c) => a + c.total, 0)).toBe(w.disputes.reduce((a, d) => a + d.amount, 0));
  });
  it("runs an SLA clock on open cards only, and names the other party", () => {
    const withRetailer = board[1].cards[0];
    expect([withRetailer.party, withRetailer.clock?.tone, withRetailer.subject]).toEqual(["Palmgate Hypermarkets", "critical", "DN-PG-2263-L1"]);
    expect(board[2].cards[0]).toMatchObject({ party: "Verdalia Personal Care", subject: "CP-2026-013" });
    expect(board[3].cards[0].clock).toBeNull();
  });
  it("shows each card's route from PG Dispute Route: where it goes, who owns it and its SLA (D59)", () => {
    expect(board.flatMap((c) => c.cards).map((x) => [x.dispute.id, x.route])).toEqual([
      ["DSP-2026-030", "Finance + extra approval · The Commercial Finance queue · 10-day SLA"],
      ["DSP-2026-027", "Finance + extra approval · The Commercial Finance queue · 10-day SLA"],
      ["DSP-2026-029", "Level 3 · No level 3 of record: the directory's level 3 for the scope · 10-day SLA"],
      ["DSP-2026-024", "Level 3 · No level 3 of record: the directory's level 3 for the scope · 10-day SLA"],
      ["DSP-2026-028", "Initiator · The activity's initiator · 10-day SLA"]
    ]);
  });
  it("moves open cards between open columns only", () => {
    const d = (id: string) => w.disputes.find((x) => x.id === id) ?? w.disputes[0];
    expect(moveTargets(d("DSP-2026-030"))).toEqual(["with_retailer", "responded"]);
    expect(moveTargets(d("DSP-2026-024"))).toEqual([]);
  });
});
