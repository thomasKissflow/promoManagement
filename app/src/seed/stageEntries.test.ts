// Controller note 1 at the T3.5 gate: every trade activity's stageEnteredAt is its latest moving activity-log row, so the
// live reader (which has no stage-entered field) reads what Rehearsal holds.
import { describe, expect, it } from "vitest";
import { isStageMoveAction } from "@/domain/engines";
import { buildS2World, buildSeedWorld } from "./world";
import { stageEntryDrift, stageEntryRows, withStageEntryRows } from "./stageEntries";

describe("stage-entry rows (controller note 1)", () => {
  it("leaves no drift on the S3 seed: each stageEnteredAt is the latest moving row", () => {
    expect(stageEntryDrift(buildSeedWorld())).toEqual([]);
  });
  it("adds the rows S2 was missing, PRM-2026-0166's overdue move among them, ids after the seed's own", () => {
    const s2 = buildS2World();
    const drift = stageEntryDrift(s2);
    expect(drift).toContain("PRM-2026-0166 at ACT.L2_OD: entered 2026-09-22T06:00:00+04:00, latest moving row 2026-09-18T10:30:00+04:00");
    const w = buildSeedWorld();
    const added = w.activity.filter((a) => a.action === "activity.stage_entered");
    expect(added.length).toBe(15);
    expect(added.map((a) => a.id).sort()).toEqual(Array.from({ length: 15 }, (_, i) => `ACT-${String(119 + i).padStart(4, "0")}`));
    const od = added.find((a) => a.recordRef.id === "PRM-2026-0166");
    expect(od).toMatchObject({ at: "2026-09-22T06:00:00+04:00", actor: { kind: "agent", agent: "deadline_shepherd" } });
    expect(od?.summary).toMatch(/entered .*: the approval passed its SLA$/);
    expect(added.find((a) => a.recordRef.id === "PRM-2026-0145")).toMatchObject({ at: "2026-09-22T12:05:00+04:00", actor: { kind: "human", personId: "ps-mariam" } });
    // In time order; nothing renumbered; a second pass adds nothing.
    expect(w.activity.map((a) => a.at)).toEqual([...w.activity.map((a) => a.at)].sort());
    // The seeded decision rows (decisionRows.ts) come after the stage-entry rows: ids from ACT-0134.
    const decision = (a: { action: string }) => /^activity\.(l[1-4]_approved|principal_approved|principal_disputed)$/.test(a.action);
    expect(w.activity.filter((a) => a.action !== "activity.stage_entered" && !decision(a)).map((a) => a.id)).toEqual(Array.from({ length: 118 }, (_, i) => `ACT-${String(i + 1).padStart(4, "0")}`));
    const again = buildSeedWorld();
    withStageEntryRows(again);
    expect(again.activity.length).toBe(w.activity.length);
    expect(stageEntryRows(w)).toEqual([]);
  });
  it("counts a move, never a draft edit or saved line claims", () => {
    expect(["activity.stage_entered", "activity.submitted", "activity.escalated", "promotion.funds_approved", "promotion.authority_approved"].every(isStageMoveAction)).toBe(true);
    expect(["activity.updated", "activity.claim_saved", "promotion.updated", "deduction.linked"].some(isStageMoveAction)).toBe(false);
  });
});
