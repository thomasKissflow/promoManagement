// Seed slice S4 (design §8.1, scope list): four change requests and two deductions, valid by the engines, changing no
// existing record (so no Acts 1–9 story number moves).
import { describe, expect, it } from "vitest";
import type { TradeActivity, World } from "@/domain/types";
import { cancelEligibility, changeRequestStatus, reviseEligibility } from "@/domain/engines";
import { COLLECTION_KEYS } from "@/domain/types";
import { DEMO_DESIGN_NOW } from "./constants";
import { applySliceS4, S4_DEDUCTION_IDS } from "./sliceS4";
import { buildS3World as buildSeedWorld } from "./world";

const act = (w: World, id: string) => w.promotions.find((p) => p.id === id) as TradeActivity;

describe("seed slice S4", () => {
  const before = buildSeedWorld();
  const w = buildSeedWorld();
  const crs = applySliceS4(w);
  it("holds three M2 cancels (before the start, during, after the end) waiting for the step holder, and one draft revise", () => {
    expect(crs.map((r) => [r.id, r.changeType, r.targetActivityId, r.cancelPhase ?? r.revisionScope, r.applyMode, changeRequestStatus(r, act(w, r.targetActivityId), crs)])).toEqual([
      ["CHG-2026-0001", "cancel", "PRM-2026-0158", "before_start", "m2", "awaiting_apply"],
      ["CHG-2026-0002", "cancel", "PRM-2026-0150", "during", "m2", "awaiting_apply"],
      ["CHG-2026-0003", "cancel", "PRM-2026-0144", "after_end", "m2", "awaiting_apply"],
      ["CHG-2026-0004", "revise", "PRM-2026-0161", "dates_only", null, "draft"]
    ]);
  });
  it("each request is still eligible at the demo morning, so the side trips can apply it", () => {
    for (const r of crs) {
      const a = act(w, r.targetActivityId);
      const i = { activity: a, activityLines: w.promotionLines.filter((l) => l.promotionId === a.id), requesterId: r.requesterId, asOf: DEMO_DESIGN_NOW, data: w, claims: w.claims, changeRequests: crs, selfId: r.id };
      const ok = r.changeType === "cancel" ? cancelEligibility(i) : reviseEligibility({ ...i, request: r });
      expect(ok.eligible, `${r.id}: ${ok.summary}`).toBe(true);
    }
  });
  it("adds a partially claimed deduction at Close and an unclaimed one at the sales unit claim", () => {
    const rows = S4_DEDUCTION_IDS.map((id) => w.claims.find((c) => c.id === id)?.deduction);
    expect(rows.map((d) => [d?.stageCode, d?.classification, d?.statementAmount, d?.claimedAmount, d?.claim?.activityId ?? null, d?.claimRoute])).toEqual([
      ["DED.CLOSE", "partially_claimed", 18_600, 12_000, "PRM-2026-0151", "Sales unit"],
      ["DED.UNIT_CLAIM", "unclaimed", 9_800, 0, null, "Sales unit"]
    ]);
    expect(w.claimLines.filter((l) => S4_DEDUCTION_IDS.includes(l.claimId as (typeof S4_DEDUCTION_IDS)[number])).map((l) => l.match?.matchStatus)).toEqual(["unmatched", "unmatched", "unmatched"]);
  });
  it("changes no existing record: every collection is as before, with the two deductions and their lines appended", () => {
    for (const k of COLLECTION_KEYS) {
      const added = k === "claims" ? 2 : k === "claimLines" ? 3 : 0;
      expect((w[k] as unknown[]).slice(0, (w[k] as unknown[]).length - added), k).toEqual(before[k]);
    }
  });
  it("is idempotent", () => {
    const again = applySliceS4(w);
    expect([again.length, w.claims.length - before.claims.length]).toEqual([4, 2]);
  });
});
