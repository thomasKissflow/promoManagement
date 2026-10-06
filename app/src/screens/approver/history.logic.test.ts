import { describe, expect, it } from "vitest";
import { ROLE_PERSON } from "@/app/identity";
import { memoryStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import { approveThrough } from "@/services/approvals.testkit";
import { createDemoServices } from "@/services/demo";
import { historyView } from "./history.logic";

const ME = ROLE_PERSON.approver;

describe("historyView · Approver's History on the seed", () => {
  const w = buildSeedWorld();
  const v = historyView(w, ME);

  it("lists only this approver's level decisions of record, newest first (D113)", () => {
    expect(v.rows.length).toBeGreaterThan(0);
    // Every row is a level this approver approved as the approver of record (Level_n_Approved_By / _On).
    expect(v.rows.every((r) => w.promotions.find((p) => p.id === r.promotionId)?.tradeActivity?.levels.some((l) => l.level === r.level && l.approvedById === ME && l.approvedAt === r.at))).toBe(true);
    expect(v.rows.map((r) => r.at)).toEqual([...v.rows.map((r) => r.at)].sort().reverse());
    expect(v.rows.map((r) => [r.promotionId, r.outcome, r.at])).toEqual([
      ["PRM-2026-0172", "Approved at level 4", "2026-09-22T16:00:00+04:00"],
      ["PRM-2026-0161", "Approved at level 4", "2026-09-07T16:00:00+04:00"],
      ["PRM-2026-0152", "Approved at level 4", "2026-08-22T16:00:00+04:00"],
      ["PRM-2026-0153", "Approved at level 4", "2026-08-15T16:00:00+04:00"],
      ["PRM-2026-0149", "Approved at level 4", "2026-06-29T16:00:00+04:00"],
      ["PRM-2026-0142", "Approved at level 4", "2026-05-17T16:00:00+04:00"],
      ["PRM-2026-0133", "Approved at level 4", "2026-05-11T16:00:00+04:00"]
    ]);
  });

  it("computes the decision stats", () => {
    // D113: seven, not six. 0172's level-4 approval (since returned by the principal, routed on the spine only, so it has
    // no legacy authority entry) is a decision of record; the other six are the legacy six at the same instants.
    expect([v.stats.decided, v.stats.approved, v.stats.sentBack, v.stats.rejected]).toEqual([7, 7, 0, 0]);
    expect(v.stats.decided).toBe(v.stats.approved + v.stats.sentBack + v.stats.rejected);
  });
});

describe("historyView after Act 7 (D113): Tariq's level-4 approval of Ramadan joins his history", () => {
  it("lists Ramadan first, approved at level 4 at the instant he decided, AED 610,000", async () => {
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const RH = "PRM-2027-0007";
    const lines = await svc.promotions.lines(RH);
    const fixed = lines.map(({ mechanicId, skuId, storeId, plannedQty, unitRate, targetQty, note }) => ({ mechanicId, skuId, storeId, plannedQty, unitRate, note, targetQty: mechanicId === "mech-display" && targetQty === null ? 600 : targetQty }));
    await svc.promotions.updateDraft(RH, { lines: fixed, agreeProposal: true, agreedAt: "2026-09-24T00:00:00+04:00" }, { kind: "human", personId: "ps-rania" });
    await svc.tradeActivities.submit(RH, { byPersonId: "ps-rania" });
    await approveThrough(svc, RH, { funds: "Approved with the AED 40,000 reallocation from PRM-2026-0158-L12." });
    const after = historyView(svc.debugWorld(), ME);
    expect(after.rows[0]).toMatchObject({ promotionId: RH, level: 4, outcome: "Approved at level 4", at: DEMO_DESIGN_NOW, value: 610_000 });
    expect([after.stats.decided, after.stats.approved]).toEqual([8, 8]);
    // Farah, Khalid and Nadia each have Ramadan in theirs too, at their own level.
    expect(["ps-farah", "ps-khalid", "ps-nadia"].map((id) => historyView(svc.debugWorld(), id).rows.find((r) => r.promotionId === RH)?.level)).toEqual([1, 2, 3]);
  });
});

describe("historyView through a resubmit (regress-02, D114): a decision of record is never lost", () => {
  it("keeps 0172's level-4 approval in Tariq's history and average after the principal-return resubmit (7 decisions, 1.2 days)", async () => {
    const { averageAuthorityDecisionDays } = await import("./decisions.logic");
    const svc = createDemoServices({ clock: { now: () => Date.parse(DEMO_DESIGN_NOW), worldOffsetMs: 0 }, storage: memoryStore() });
    const before = historyView(svc.debugWorld(), ME);
    expect(averageAuthorityDecisionDays(svc.debugWorld(), ME)).toEqual({ days: 1.2, count: 7 });
    await svc.tradeActivities.submit("PRM-2026-0172", { byPersonId: "ps-rania" });
    const w = svc.debugWorld();
    // The resubmit re-routed 0172 and cleared its level stamps; the activity row keeps the first pass on record.
    expect(w.promotions.find((p) => p.id === "PRM-2026-0172")?.tradeActivity?.levels.every((l) => l.approvedAt === null)).toBe(true);
    const after = historyView(w, ME);
    expect(after.rows.map((r) => [r.promotionId, r.at])).toEqual(before.rows.map((r) => [r.promotionId, r.at]));
    expect(after.stats.decided).toBe(7);
    expect(averageAuthorityDecisionDays(w, ME)).toEqual({ days: 1.2, count: 7 });
  });
});
