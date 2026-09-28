import { describe, expect, it } from "vitest";
import { ROLE_PERSON } from "@/app/identity";
import { buildSeedWorld } from "@/seed/world";
import { historyView } from "./history.logic";

const ME = ROLE_PERSON.approver;

describe("historyView · Approver's History on the seed", () => {
  const w = buildSeedWorld();
  const v = historyView(w, ME);

  it("lists only this approver's authority-step decisions, newest first", () => {
    expect(v.rows.length).toBeGreaterThan(0);
    expect(v.rows.every((r) => w.promotions.find((p) => p.id === r.promotionId)?.approvals.some((a) => a.step === "authority" && a.byId === ME && a.at === r.at))).toBe(true);
    expect(v.rows.map((r) => r.at)).toEqual([...v.rows.map((r) => r.at)].sort().reverse());
  });

  it("computes the decision stats", () => {
    expect([v.stats.decided, v.stats.approved, v.stats.sentBack, v.stats.rejected]).toEqual([6, 6, 0, 0]);
    expect(v.stats.decided).toBe(v.stats.approved + v.stats.sentBack + v.stats.rejected);
  });
});
