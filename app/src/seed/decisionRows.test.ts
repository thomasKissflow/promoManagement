// Close fix (regress-02, live-01; D114): every seeded level stamp and principal decision has its activity row, so a
// resubmit keeps it on record and the live reader reads its instant.
import { describe, expect, it } from "vitest";
import { approvalDecisionsOfRecord, isTradeActivity } from "@/domain/engines";
import { decisionRows, withDecisionRows } from "./decisionRows";
import { stageEntryDrift } from "./stageEntries";
import { buildS2World, buildSeedWorld } from "./world";

describe("seeded decision rows (regress-02, live-01)", () => {
  const w = buildSeedWorld();
  const rows = w.activity.filter((a) => /^activity\.(l[1-4]_approved|principal_approved|principal_disputed)$/.test(a.action));

  it("logs one row per level stamp and per principal decision: 19 levels, 16 principal decisions, ids from ACT-0134, in time order", () => {
    const trade = w.promotions.filter(isTradeActivity);
    const stamps = trade.flatMap((p) => p.tradeActivity.levels.filter((l) => l.approvedAt !== null));
    const principal = trade.filter((p) => p.tradeActivity.principalDecision !== null);
    expect([stamps.length, principal.length, rows.length]).toEqual([19, 16, 35]);
    expect(rows.map((a) => a.id).sort()).toEqual(Array.from({ length: 35 }, (_, i) => `ACT-${String(134 + i).padStart(4, "0")}`));
    expect(w.activity.map((a) => a.at)).toEqual([...w.activity.map((a) => a.at)].sort());
    expect(rows.find((a) => a.recordRef.id === "PRM-2026-0172" && a.action === "activity.l4_approved")).toMatchObject({ at: "2026-09-22T16:00:00+04:00", actor: { kind: "human", personId: "ps-tariq" } });
    expect(rows.find((a) => a.recordRef.id === "PRM-2026-0172" && a.action === "activity.principal_disputed")?.note).toBe(w.promotions.find((p) => p.id === "PRM-2026-0172")?.tradeActivity?.principalDecision?.reason);
  });

  it("changes no stage age (each stageEnteredAt is still the latest moving row) and no decision of record", () => {
    expect(stageEntryDrift(w)).toEqual([]);
    const s2 = buildS2World();
    for (const p of w.promotions.filter(isTradeActivity)) {
      const without = { ...w, activity: w.activity.filter((a) => !rows.includes(a)) };
      expect(approvalDecisionsOfRecord(p, w), p.id).toEqual(approvalDecisionsOfRecord(p, without));
    }
    expect(s2.activity.some((a) => a.action === "activity.l4_approved")).toBe(false);
  });

  it("is idempotent", () => {
    const again = buildSeedWorld();
    withDecisionRows(again);
    expect(again.activity.length).toBe(w.activity.length);
    expect(decisionRows(w)).toEqual([]);
  });
});
